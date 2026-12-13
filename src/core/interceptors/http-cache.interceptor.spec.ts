import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of, throwError, toArray } from 'rxjs';
import { HttpCache } from '../decorators/http-cache.decorator';
import { HttpCacheInterceptor } from './http-cache.interceptor';

const HELLO_WORLD_PAYLOAD = { hello: 'world' };
const HELLO_WORLD_ETAG = 'W/"93a23971a914e5eacbf0a8d25154cda3"';

interface MockResponse {
  statusCode: number;
  headersSent: boolean;
  setHeader: jest.Mock;
  vary: jest.Mock;
  status: jest.Mock;
  end: jest.Mock;
}

class MethodDecoratedController {
  @HttpCache()
  public getCached(): void {
    return undefined;
  }

  public getUncached(): void {
    return undefined;
  }
}

@HttpCache()
class ClassDecoratedController {
  public getInherited(): void {
    return undefined;
  }
}

describe('HttpCacheInterceptor', () => {
  let reflector: Reflector;
  let interceptor: HttpCacheInterceptor;

  const createMockResponse = (statusCode = 200, headersSent = false): MockResponse => {
    const response: MockResponse = {
      statusCode,
      headersSent,
      setHeader: jest.fn(),
      vary: jest.fn(),
      status: jest.fn(),
      end: jest.fn(),
    };
    response.status.mockReturnValue(response);
    response.vary.mockReturnValue(response);
    return response;
  };

  const createExecutionContext = (options: {
    method?: string;
    headers?: Record<string, string | string[] | undefined>;
    response?: MockResponse;
    handler?: () => void;
    controllerClass?: new () => unknown;
  }): ExecutionContext => {
    const response = options.response ?? createMockResponse();
    const handler = options.handler ?? MethodDecoratedController.prototype.getCached;
    const controllerClass = options.controllerClass ?? MethodDecoratedController;
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          method: options.method ?? 'GET',
          headers: options.headers ?? {},
        }),
        getResponse: () => response,
      }),
      getHandler: () => handler,
      getClass: () => controllerClass,
    } as unknown as ExecutionContext;
  };

  const expectCacheHeaders = (response: MockResponse, expectedEtag = HELLO_WORLD_ETAG): void => {
    expect(response.setHeader).toHaveBeenCalledWith('ETag', expectedEtag);
    expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-cache');
    expect(response.vary).toHaveBeenCalledWith('Authorization');
  };

  const expectResponseUntouched = (response: MockResponse): void => {
    expect(response.setHeader).not.toHaveBeenCalled();
    expect(response.vary).not.toHaveBeenCalled();
    expect(response.status).not.toHaveBeenCalled();
    expect(response.end).not.toHaveBeenCalled();
  };

  beforeEach(() => {
    reflector = new Reflector();
    interceptor = new HttpCacheInterceptor(reflector);
  });

  it('passes non-decorated routes through untouched without cache headers', async () => {
    const response = createMockResponse(200);
    const context = createExecutionContext({
      response,
      handler: MethodDecoratedController.prototype.getUncached,
    });
    const next: CallHandler = { handle: () => of({ items: [1, 2] }) };
    const result = await lastValueFrom(interceptor.intercept(context, next));
    expect(result).toEqual({ items: [1, 2] });
    expectResponseUntouched(response);
  });

  it('sets deterministic weak ETag, Cache-Control, and Vary headers on decorated GET 200 responses', async () => {
    const response = createMockResponse(200);
    const context = createExecutionContext({ response });
    const result = await lastValueFrom(
      interceptor.intercept(context, { handle: () => of(HELLO_WORLD_PAYLOAD) }),
    );
    expect(result).toEqual(HELLO_WORLD_PAYLOAD);
    expectCacheHeaders(response);
  });

  it('produces identical weak ETags for identical payloads and distinct ETags for changed payloads', async () => {
    const firstResponse = createMockResponse(200);
    const secondResponse = createMockResponse(200);
    const changedResponse = createMockResponse(200);
    await lastValueFrom(
      interceptor.intercept(createExecutionContext({ response: firstResponse }), {
        handle: () => of({ hello: 'world' }),
      }),
    );
    await lastValueFrom(
      interceptor.intercept(createExecutionContext({ response: secondResponse }), {
        handle: () => of({ hello: 'world' }),
      }),
    );
    await lastValueFrom(
      interceptor.intercept(createExecutionContext({ response: changedResponse }), {
        handle: () => of({ hello: 'nuremberg' }),
      }),
    );
    const firstEtag = firstResponse.setHeader.mock.calls.find(
      (call: unknown[]) => call[0] === 'ETag',
    )?.[1];
    const secondEtag = secondResponse.setHeader.mock.calls.find(
      (call: unknown[]) => call[0] === 'ETag',
    )?.[1];
    const changedEtag = changedResponse.setHeader.mock.calls.find(
      (call: unknown[]) => call[0] === 'ETag',
    )?.[1];
    expect(firstEtag).toBe(HELLO_WORLD_ETAG);
    expect(secondEtag).toBe(firstEtag);
    expect(changedEtag).toMatch(/^W\/"[a-f0-9]{32}"$/);
    expect(changedEtag).not.toBe(firstEtag);
  });

  it('short-circuits with 304 and empty body when If-None-Match matches the weak ETag', async () => {
    const response = createMockResponse(200);
    const context = createExecutionContext({
      response,
      headers: { 'if-none-match': HELLO_WORLD_ETAG },
    });
    const emissions = await lastValueFrom(
      interceptor.intercept(context, { handle: () => of(HELLO_WORLD_PAYLOAD) }).pipe(toArray()),
    );
    expect(emissions).toEqual([]);
    expectCacheHeaders(response);
    expect(response.status).toHaveBeenCalledWith(304);
    expect(response.end).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['strong equivalent', '"93a23971a914e5eacbf0a8d25154cda3"'],
    ['comma-separated multi-tag list', `"other", ${HELLO_WORLD_ETAG}, "another"`],
    ['multi-tag list with quoted comma', `"a,b", ${HELLO_WORLD_ETAG}`],
    ['leading comma empty element', `, ${HELLO_WORLD_ETAG}`],
    ['consecutive commas empty element', `"other", , ${HELLO_WORLD_ETAG}`],
    ['trailing comma empty element', `${HELLO_WORLD_ETAG}, `],
    ['multiple empty list elements', `, , "other", , ${HELLO_WORLD_ETAG}, , `],
    ['wildcard', '*'],
    ['wildcard with whitespace', ' * '],
    ['header array', ['"other"', HELLO_WORLD_ETAG]],
    ['header array with empty entries', ['', HELLO_WORLD_ETAG, '']],
  ])(
    'returns 304 when If-None-Match matches via %s',
    async (_label: string, ifNoneMatch: string | string[]) => {
      const response = createMockResponse(200);
      const context = createExecutionContext({
        response,
        headers: { 'if-none-match': ifNoneMatch },
      });
      const emissions = await lastValueFrom(
        interceptor.intercept(context, { handle: () => of(HELLO_WORLD_PAYLOAD) }).pipe(toArray()),
      );
      expect(emissions).toEqual([]);
      expect(response.status).toHaveBeenCalledWith(304);
      expect(response.end).toHaveBeenCalledTimes(1);
      expectCacheHeaders(response);
    },
  );

  it.each([
    ['different ETag list', 'W/"00000000000000000000000000000000", "other"'],
    ['only empty list elements', ' , , '],
    ['header array with only empty entries', ['', '']],
    ['invalid lowercase weak prefix', 'w/"93a23971a914e5eacbf0a8d25154cda3"'],
    ['lowercase weak prefix after empty element', ', w/"93a23971a914e5eacbf0a8d25154cda3"'],
    ['malformed token prefix', 'garbage"93a23971a914e5eacbf0a8d25154cda3"'],
    ['missing comma between tags', `"other" ${HELLO_WORLD_ETAG}`],
    ['malformed token alongside valid tag', `${HELLO_WORLD_ETAG}, invalid`],
  ])(
    'returns 200 payload and cache headers when If-None-Match does not match (%s)',
    async (_label: string, ifNoneMatch: string | string[]) => {
      const response = createMockResponse(200);
      const context = createExecutionContext({
        response,
        headers: { 'if-none-match': ifNoneMatch },
      });
      const result = await lastValueFrom(
        interceptor.intercept(context, { handle: () => of(HELLO_WORLD_PAYLOAD) }),
      );
      expect(result).toEqual(HELLO_WORLD_PAYLOAD);
      expect(response.status).not.toHaveBeenCalled();
      expect(response.end).not.toHaveBeenCalled();
      expectCacheHeaders(response);
    },
  );

  it('supports HEAD requests with weak ETag headers and 304 short-circuit', async () => {
    const response = createMockResponse(200);
    const context = createExecutionContext({
      method: 'HEAD',
      response,
      headers: { 'if-none-match': HELLO_WORLD_ETAG },
    });
    const emissions = await lastValueFrom(
      interceptor.intercept(context, { handle: () => of(HELLO_WORLD_PAYLOAD) }).pipe(toArray()),
    );
    expect(emissions).toEqual([]);
    expectCacheHeaders(response);
    expect(response.status).toHaveBeenCalledWith(304);
    expect(response.end).toHaveBeenCalledTimes(1);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
    'passes decorated %s requests through untouched',
    async (method: string) => {
      const response = createMockResponse(200);
      const context = createExecutionContext({
        method,
        response,
        headers: { 'if-none-match': '*' },
      });
      const result = await lastValueFrom(
        interceptor.intercept(context, { handle: () => of(HELLO_WORLD_PAYLOAD) }),
      );
      expect(result).toEqual(HELLO_WORLD_PAYLOAD);
      expectResponseUntouched(response);
    },
  );

  it.each([201, 204, 404])(
    'passes decorated GET responses with non-200 status %i through untouched',
    async (statusCode: number) => {
      const response = createMockResponse(statusCode);
      const context = createExecutionContext({
        response,
        headers: { 'if-none-match': '*' },
      });
      const result = await lastValueFrom(
        interceptor.intercept(context, { handle: () => of(HELLO_WORLD_PAYLOAD) }),
      );
      expect(result).toEqual(HELLO_WORLD_PAYLOAD);
      expectResponseUntouched(response);
    },
  );

  it('passes undefined payloads through untouched without setting cache headers', async () => {
    const response = createMockResponse(200);
    const context = createExecutionContext({
      response,
      headers: { 'if-none-match': '*' },
    });
    const result = await lastValueFrom(
      interceptor.intercept(context, { handle: () => of(undefined) }),
    );
    expect(result).toBeUndefined();
    expectResponseUntouched(response);
  });

  it('passes non-JSON-serializable payloads through untouched without setting cache headers', async () => {
    const response = createMockResponse(200);
    const context = createExecutionContext({
      response,
      headers: { 'if-none-match': '*' },
    });
    const unserializablePayload = (): void => undefined;
    const result = await lastValueFrom(
      interceptor.intercept(context, { handle: () => of(unserializablePayload) }),
    );
    expect(result).toBe(unserializablePayload);
    expectResponseUntouched(response);
  });

  it('passes responses through untouched when headers have already been sent', async () => {
    const response = createMockResponse(200, true);
    const context = createExecutionContext({
      response,
      headers: { 'if-none-match': '*' },
    });
    const result = await lastValueFrom(
      interceptor.intercept(context, { handle: () => of(HELLO_WORLD_PAYLOAD) }),
    );
    expect(result).toEqual(HELLO_WORLD_PAYLOAD);
    expectResponseUntouched(response);
  });

  it('applies caching when @HttpCache() is placed at the controller class level', async () => {
    const response = createMockResponse(200);
    const context = createExecutionContext({
      response,
      handler: ClassDecoratedController.prototype.getInherited,
      controllerClass: ClassDecoratedController,
    });
    const result = await lastValueFrom(
      interceptor.intercept(context, { handle: () => of(HELLO_WORLD_PAYLOAD) }),
    );
    expect(result).toEqual(HELLO_WORLD_PAYLOAD);
    expectCacheHeaders(response);
  });

  it('propagates handler errors without setting ETag, Cache-Control, or Vary headers', async () => {
    const response = createMockResponse(200);
    const context = createExecutionContext({
      response,
      headers: { 'if-none-match': '*' },
    });
    const handlerError = new Error('downstream failure');
    await expect(
      lastValueFrom(
        interceptor.intercept(context, { handle: () => throwError(() => handlerError) }),
      ),
    ).rejects.toThrow(handlerError);
    expectResponseUntouched(response);
  });
});
