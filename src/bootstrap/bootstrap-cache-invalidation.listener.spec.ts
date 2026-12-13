import { Test } from '@nestjs/testing';
import { DomainEvent } from '../core/events/domain-event.enum';
import { DomainEventBus } from '../core/events/domain-event-bus.service';
import { DomainEventsModule } from '../core/events/domain-events.module';
import { FeatureFlag } from '../feature-flags/domain/enums/feature-flag.enum';
import { BootstrapCacheInvalidationListener } from './bootstrap-cache-invalidation.listener';
import { BootstrapService } from './bootstrap.service';

describe('BootstrapCacheInvalidationListener', () => {
  it('invalidates bootstrap public cache on all 6 reference-data events and ignores pass.scanned', async () => {
    const mockBootstrapService = {
      invalidatePublicCache: jest.fn().mockResolvedValue(undefined),
    };
    const moduleRef = await Test.createTestingModule({
      imports: [DomainEventsModule],
      providers: [
        BootstrapCacheInvalidationListener,
        { provide: BootstrapService, useValue: mockBootstrapService },
      ],
    }).compile();
    await moduleRef.init();
    const bus = moduleRef.get(DomainEventBus);
    await bus.publish(DomainEvent.EVENT_CATEGORY_CHANGED, {
      action: 'updated',
      categoryId: 'ec-1',
    });
    await bus.publish(DomainEvent.BUSINESS_CATEGORY_CHANGED, {
      action: 'created',
      categoryId: 'bc-1',
    });
    await bus.publish(DomainEvent.KEYWORD_CHANGED, {
      action: 'deleted',
      keywordId: 'kw-1',
    });
    await bus.publish(DomainEvent.DOWNTIME_CHANGED, { isDowntime: true });
    await bus.publish(DomainEvent.APP_VERSION_CHANGED, {
      action: 'minimum-version-updated',
      version: '2.0.0',
    });
    await bus.publish(DomainEvent.FEATURE_FLAG_CHANGED, {
      flag: FeatureFlag.KIDS_SPOTS,
      isEnabled: true,
      updatedBy: 'admin-1',
    });
    expect(mockBootstrapService.invalidatePublicCache).toHaveBeenCalledTimes(6);
    await bus.publish(DomainEvent.PASS_SCANNED, {
      businessId: 'biz-1',
      businessName: 'Cafe',
      customerId: 'cust-1',
      scannedAt: '2026-12-13T12:00:00+01:00',
      benefit: '10%',
    });
    expect(mockBootstrapService.invalidatePublicCache).toHaveBeenCalledTimes(6);
    await moduleRef.close();
  });
});
