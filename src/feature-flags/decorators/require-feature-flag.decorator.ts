import { CustomDecorator, SetMetadata } from '@nestjs/common';
import { FeatureFlag } from '../domain/enums/feature-flag.enum';

export const REQUIRE_FEATURE_FLAG_KEY = 'requireFeatureFlag';

/** Marks a controller or route handler as requiring an active Feature Flag (enforced by `FeatureFlagGuard`). */
export const RequireFeatureFlag = (flag: FeatureFlag): CustomDecorator<string> =>
  SetMetadata(REQUIRE_FEATURE_FLAG_KEY, flag);
