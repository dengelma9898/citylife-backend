import { Module, forwardRef } from '@nestjs/common';
import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';
import { PassStatsService } from './pass-stats.service';
import { PassStatsController } from './pass-stats.controller';
import { PassStatsTestSeedService } from './pass-stats-test-seed.service';

@Module({
  imports: [FirebaseModule, forwardRef(() => UsersModule)],
  controllers: [PassStatsController],
  providers: [PassStatsService, PassStatsTestSeedService],
  exports: [PassStatsService],
})
export class PassStatsModule {}
