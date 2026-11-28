import { Test } from '@nestjs/testing';
import { AppModule } from './app.module';
import { FirebaseService } from './firebase/firebase.service';
import { FirebaseStorageService } from './firebase/firebase-storage.service';

describe('AppModule DI smoke test', () => {
  it('should compile the full NestJS module graph without circular or missing dependency errors', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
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

    expect(moduleRef).toBeDefined();
    await moduleRef.close();
  });
});
