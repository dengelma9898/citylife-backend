import { Module, forwardRef } from '@nestjs/common';
import { BusinessesController } from './application/controllers/businesses.controller';
import { BusinessesService } from './application/services/businesses.service';
import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';
import { BusinessCategoriesModule } from '../business-categories/business-categories.module';
import { KeywordsModule } from '../keywords/keywords.module';
import { EventsModule } from '../events/events.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PassStatsModule } from '../pass-stats/pass-stats.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';

@Module({
  imports: [
    FirebaseModule,
    forwardRef(() => UsersModule),
    forwardRef(() => PassStatsModule),
    BusinessCategoriesModule,
    KeywordsModule,
    forwardRef(() => EventsModule),
    NotificationsModule,
    FeatureFlagsModule,
  ],
  controllers: [BusinessesController],
  providers: [BusinessesService],
  exports: [BusinessesService],
})
export class BusinessesModule {}
