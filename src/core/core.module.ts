import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { HttpExceptionFilter } from './filters/http-exception.filter';
import { HttpCacheInterceptor } from './interceptors/http-cache.interceptor';
import { ResponseInterceptor } from './interceptors/response.interceptor';
import { AuthGuard } from './guards/auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [FirebaseModule, UsersModule],
  providers: [
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseInterceptor,
    },
    // HttpCacheInterceptor muss nach ResponseInterceptor registriert werden (LIFO-Response-Stream),
    // damit ETag über die rohen Controller-Nutzdaten ohne timestamp berechnet wird und 304 keinen Body sendet
    {
      provide: APP_INTERCEPTOR,
      useClass: HttpCacheInterceptor,
    },
    // ThrottlerGuard muss vor AuthGuard registriert werden,
    // um Rate-Limiting vor Authentifizierung zu prüfen
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    RolesGuard, // Als normaler Provider registrieren, damit es exportiert werden kann
  ],
  exports: [RolesGuard],
})
export class CoreModule {}
