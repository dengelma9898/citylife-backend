import { Module } from '@nestjs/common';
import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';
import { PassStatsService } from './pass-stats.service';
import { PassStatsController } from './pass-stats.controller';
import { PassStatsTestSeedService } from './pass-stats-test-seed.service';
import { PassScanEventsListener } from './pass-scan-events.listener';

@Module({
  imports: [FirebaseModule, UsersModule],
  controllers: [PassStatsController],
  providers: [PassStatsService, PassStatsTestSeedService, PassScanEventsListener],
  exports: [PassStatsService],
})
export class PassStatsModule {}
