import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FeatureFlag } from '../../domain/enums/feature-flag.enum';
import { REQUIRE_FEATURE_FLAG_KEY } from '../../decorators/require-feature-flag.decorator';
import { FeatureFlagsService } from '../services/feature-flags.service';

/**
 * Enforces `@RequireFeatureFlag(...)` on controllers or handlers, throwing `503 ServiceUnavailableException`
 * when the flag (including any `startDate` schedule) is not currently active.
 */
@Injectable()
export class FeatureFlagGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly featureFlagsService: FeatureFlagsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const flag = this.reflector.getAllAndOverride<FeatureFlag | undefined>(
      REQUIRE_FEATURE_FLAG_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!flag) {
      return true;
    }
    const isActive = await this.featureFlagsService.isFeatureActive(flag);
    if (!isActive) {
      throw new ServiceUnavailableException(`Feature "${flag}" is currently disabled`);
    }
    return true;
  }
}
