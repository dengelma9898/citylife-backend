import { Module } from '@nestjs/common';
import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { CuratedSpotsController } from './application/controllers/curated-spots.controller';
import { SpotKeywordsController } from './application/controllers/spot-keywords.controller';
import { CuratedSpotsService } from './application/services/curated-spots.service';
import { SpotKeywordsService } from './application/services/spot-keywords.service';
import { CuratedSpotUserRatingsService } from './application/services/curated-spot-user-ratings.service';

@Module({
  imports: [FirebaseModule, UsersModule, NotificationsModule, FeatureFlagsModule],
  controllers: [CuratedSpotsController, SpotKeywordsController],
  providers: [CuratedSpotsService, SpotKeywordsService, CuratedSpotUserRatingsService],
  exports: [CuratedSpotsService, SpotKeywordsService],
})
export class CuratedSpotsModule {}
