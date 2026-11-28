import { Module } from '@nestjs/common';
import { TaxiStandsController } from './application/controllers/taxi-stands.controller';
import { TaxiStandsFeatureService } from './application/services/taxi-stands-feature.service';
import { TaxiStandService } from './application/services/taxi-stand.service';
import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';

@Module({
  imports: [FirebaseModule, UsersModule, FeatureFlagsModule],
  controllers: [TaxiStandsController],
  providers: [TaxiStandsFeatureService, TaxiStandService],
  exports: [TaxiStandsFeatureService],
})
export class TaxiStandsModule {}
