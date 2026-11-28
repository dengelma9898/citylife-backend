import { ExecutionContext, ServiceUnavailableException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FeatureFlag } from '../../domain/enums/feature-flag.enum';
import { FeatureFlagsService } from '../services/feature-flags.service';
import { FeatureFlagGuard } from './feature-flag.guard';
import { REQUIRE_FEATURE_FLAG_KEY } from '../../decorators/require-feature-flag.decorator';

describe('FeatureFlagGuard', () => {
  let guard: FeatureFlagGuard;
  let reflector: Reflector;
  let mockFeatureFlagsService: { isFeatureActive: jest.Mock };

  const createContext = (handlerFlag?: FeatureFlag, classFlag?: FeatureFlag): ExecutionContext => {
    const handler = () => {};
    const targetClass = class {};
    if (handlerFlag !== undefined) {
      Reflect.defineMetadata(REQUIRE_FEATURE_FLAG_KEY, handlerFlag, handler);
    }
    if (classFlag !== undefined) {
      Reflect.defineMetadata(REQUIRE_FEATURE_FLAG_KEY, classFlag, targetClass);
    }
    return {
      getHandler: () => handler,
      getClass: () => targetClass,
    } as unknown as ExecutionContext;
  };

  beforeEach(() => {
    reflector = new Reflector();
    mockFeatureFlagsService = { isFeatureActive: jest.fn() };
    guard = new FeatureFlagGuard(reflector, mockFeatureFlagsService as unknown as FeatureFlagsService);
  });

  it('should allow access when no @RequireFeatureFlag metadata is present', async () => {
    await expect(guard.canActivate(createContext())).resolves.toBe(true);
    expect(mockFeatureFlagsService.isFeatureActive).not.toHaveBeenCalled();
  });

  it('should allow access when the required feature flag is active', async () => {
    mockFeatureFlagsService.isFeatureActive.mockResolvedValue(true);
    await expect(guard.canActivate(createContext(FeatureFlag.DIRECT_CHAT))).resolves.toBe(true);
    expect(mockFeatureFlagsService.isFeatureActive).toHaveBeenCalledWith(FeatureFlag.DIRECT_CHAT);
  });

  it('should throw 503 ServiceUnavailableException when the required feature flag is inactive', async () => {
    mockFeatureFlagsService.isFeatureActive.mockResolvedValue(false);
    await expect(guard.canActivate(createContext(undefined, FeatureFlag.EASTER_EGG_HUNT))).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
