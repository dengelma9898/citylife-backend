import { CacheModule } from '@nestjs/cache-manager';
import { Controller, Get } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { CoreModule } from '../core.module';
import { DomainEventsModule } from '../events/domain-events.module';
import { CORS_HEADERS } from '../config/cors.constants';
import { HttpCache } from '../decorators/http-cache.decorator';
import { Public } from '../decorators/public.decorator';
import { FirebaseService } from '../../firebase/firebase.service';
import { FirebaseStorageService } from '../../firebase/firebase-storage.service';
import { DateTimeUtils } from '../../utils/date-time.utils';

@Public()
@Controller('test-http-cache')
class TestHttpCacheController {
  @Get('cached')
  @HttpCache()
  public getCached(): { items: string[] } {
    return { items: ['a', 'b'] };
  }

  @Get('uncached')
  public getUncached(): { items: string[] } {
    return { items: ['a', 'b'] };
  }
}

describe('CoreModule HTTP conditional caching integration', () => {
  let app: NestExpressApplication;

  const expectConditionalHeaders = (
    headers: Record<string, string | undefined>,
    expectedEtag: string,
    expectedVary = 'Authorization',
  ): void => {
    expect(headers.etag).toBe(expectedEtag);
    expect(headers['cache-control']).toBe('private, no-cache');
    expect(headers.vary).toBe(expectedVary);
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        CacheModule.register({ isGlobal: true }),
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60000, limit: 100 }]),
        DomainEventsModule,
        CoreModule,
      ],
      controllers: [TestHttpCacheController],
    })
      .overrideProvider(FirebaseService)
      .useValue({
        getFirestore: jest.fn(),
        getAuth: jest.fn(),
        getStorage: jest.fn(),
        getClientAuth: jest.fn(),
        getClientStorage: jest.fn(),
      })
      .overrideProvider(FirebaseStorageService)
      .useValue({
        uploadFile: jest.fn(),
        deleteFile: jest.fn(),
      })
      .compile();
    app = moduleFixture.createNestApplication<NestExpressApplication>();
    app.set('etag', false);
    app.enableCors({
      origin: (_origin, callback) => callback(null, true),
      allowedHeaders: [...CORS_HEADERS.allowedHeaders],
      exposedHeaders: [...CORS_HEADERS.exposedHeaders],
      credentials: true,
    });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('produces an identical weak ETag despite different ResponseInterceptor timestamps and returns 304 on If-None-Match', async () => {
    jest
      .spyOn(DateTimeUtils, 'getBerlinTime')
      .mockReturnValueOnce('2026-12-12T10:00:00.000+01:00')
      .mockReturnValueOnce('2026-12-12T10:00:05.000+01:00');
    const firstResponse = await request(app.getHttpServer())
      .get('/test-http-cache/cached')
      .expect(200);
    const secondResponse = await request(app.getHttpServer())
      .get('/test-http-cache/cached')
      .expect(200);
    expect(firstResponse.body).toEqual({
      data: { items: ['a', 'b'] },
      timestamp: '2026-12-12T10:00:00.000+01:00',
    });
    expect(secondResponse.body).toEqual({
      data: { items: ['a', 'b'] },
      timestamp: '2026-12-12T10:00:05.000+01:00',
    });
    expect(firstResponse.headers.etag).toMatch(/^W\/"[a-f0-9]{32}"$/);
    expectConditionalHeaders(
      firstResponse.headers,
      firstResponse.headers.etag,
      'Origin, Authorization',
    );
    expect(secondResponse.headers.etag).toBe(firstResponse.headers.etag);
    const conditionalResponse = await request(app.getHttpServer())
      .get('/test-http-cache/cached')
      .set('If-None-Match', firstResponse.headers.etag)
      .expect(304);
    expect(conditionalResponse.text).toBe('');
    expectConditionalHeaders(
      conditionalResponse.headers,
      firstResponse.headers.etag,
      'Origin, Authorization',
    );
  });

  it('preserves CORS Vary: Origin alongside Vary: Authorization and exposes ETag', async () => {
    const response = await request(app.getHttpServer())
      .get('/test-http-cache/cached')
      .set('Origin', 'http://localhost:5173')
      .expect(200);
    expect(response.headers['access-control-expose-headers']).toBe('ETag');
    expect(response.headers.vary).toBe('Origin, Authorization');
  });

  it('returns 304 with empty body on conditional HEAD requests', async () => {
    const initialResponse = await request(app.getHttpServer())
      .get('/test-http-cache/cached')
      .expect(200);
    const headResponse = await request(app.getHttpServer())
      .head('/test-http-cache/cached')
      .set('If-None-Match', initialResponse.headers.etag)
      .expect(304);
    expect(headResponse.text).toBeUndefined();
    expectConditionalHeaders(
      headResponse.headers,
      initialResponse.headers.etag,
      'Origin, Authorization',
    );
  });

  it('leaves non-decorated routes without ETag or Cache-Control headers', async () => {
    const response = await request(app.getHttpServer())
      .get('/test-http-cache/uncached')
      .expect(200);
    expect(response.body.data).toEqual({ items: ['a', 'b'] });
    expect(typeof response.body.timestamp).toBe('string');
    expect(response.headers.etag).toBeUndefined();
    expect(response.headers['cache-control']).toBeUndefined();
    expect(response.headers.vary).toBe('Origin');
  });
});
