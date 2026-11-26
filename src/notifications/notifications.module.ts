import { Module, forwardRef } from '@nestjs/common';
import { NotificationService } from './application/services/notification.service';
import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';
import { FCM_CLIENT } from './infrastructure/fcm/fcm-client.interface';
import { FirebaseFcmClient } from './infrastructure/fcm/firebase-fcm.client';

@Module({
  imports: [FirebaseModule, forwardRef(() => UsersModule)],
  providers: [
    NotificationService,
    {
      provide: FCM_CLIENT,
      useClass: FirebaseFcmClient,
    },
  ],
  exports: [NotificationService],
})
export class NotificationsModule {}
