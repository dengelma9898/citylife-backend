import { Module, forwardRef } from '@nestjs/common';
import { EasterEggHuntController } from './application/controllers/easter-egg-hunt.controller';
import { EasterEggHuntService } from './application/services/easter-egg-hunt.service';
import { EasterEggService } from './application/services/easter-egg.service';
import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';

@Module({
  imports: [FirebaseModule, UsersModule, forwardRef(() => NotificationsModule), FeatureFlagsModule],
  controllers: [EasterEggHuntController],
  providers: [EasterEggHuntService, EasterEggService],
  exports: [EasterEggHuntService],
})
export class EasterEggHuntModule {}
