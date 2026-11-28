import { Module, forwardRef } from '@nestjs/common';
import { DirectChatsController } from './application/controllers/direct-chats.controller';
import { DirectMessagesController } from './application/controllers/direct-messages.controller';
import { DirectChatsService } from './application/services/direct-chats.service';
import { DirectMessagesService } from './application/services/direct-messages.service';
import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';

@Module({
  imports: [FirebaseModule, forwardRef(() => UsersModule), NotificationsModule, FeatureFlagsModule],
  controllers: [DirectChatsController, DirectMessagesController],
  providers: [DirectChatsService, DirectMessagesService],
  exports: [DirectChatsService, DirectMessagesService],
})
export class DirectChatsModule {}
