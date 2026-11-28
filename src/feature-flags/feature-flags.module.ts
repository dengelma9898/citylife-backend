import { Module, forwardRef } from '@nestjs/common';
import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';
import { FeatureFlagsController } from './application/controllers/feature-flags.controller';
import { FeatureFlagsService } from './application/services/feature-flags.service';
import { FeatureFlagGuard } from './application/guards/feature-flag.guard';

@Module({
  imports: [FirebaseModule, forwardRef(() => UsersModule)],
  controllers: [FeatureFlagsController],
  providers: [FeatureFlagsService, FeatureFlagGuard],
  exports: [FeatureFlagsService, FeatureFlagGuard],
})
export class FeatureFlagsModule {}
