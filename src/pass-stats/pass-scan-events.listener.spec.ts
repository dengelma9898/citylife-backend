import { Test } from '@nestjs/testing';
import { DomainEvent } from '../core/events/domain-event.enum';
import { DomainEventBus } from '../core/events/domain-event-bus.service';
import { DomainEventsModule } from '../core/events/domain-events.module';
import { PassScannedEvent } from '../core/events/domain-events.interface';
import { PassScanEventsListener } from './pass-scan-events.listener';
import { PassStatsService } from './pass-stats.service';

describe('PassScanEventsListener', () => {
  const sampleEvent: PassScannedEvent = {
    businessId: 'biz-1',
    businessName: 'Café Test',
    customerId: 'NSP-user-1',
    userId: 'user-1',
    scannedAt: '2026-12-13T12:00:00+01:00',
    benefit: 'Kaffee gratis',
    price: 4.5,
    numberOfPeople: 1,
  };

  it('delegates pass.scanned events to PassStatsService via DomainEventsModule', async () => {
    const mockPassStatsService = {
      recordScanFromEvent: jest.fn().mockResolvedValue(undefined),
    };
    const moduleRef = await Test.createTestingModule({
      imports: [DomainEventsModule],
      providers: [
        PassScanEventsListener,
        { provide: PassStatsService, useValue: mockPassStatsService },
      ],
    }).compile();
    await moduleRef.init();
    const bus = moduleRef.get(DomainEventBus);
    await bus.publish(DomainEvent.PASS_SCANNED, sampleEvent);
    expect(mockPassStatsService.recordScanFromEvent).toHaveBeenCalledTimes(1);
    expect(mockPassStatsService.recordScanFromEvent).toHaveBeenCalledWith(sampleEvent);
    await moduleRef.close();
  });

  it('isolates errors from PassStatsService so publish never rejects', async () => {
    const mockPassStatsService = {
      recordScanFromEvent: jest.fn().mockRejectedValue(new Error('firestore down')),
    };
    const moduleRef = await Test.createTestingModule({
      imports: [DomainEventsModule],
      providers: [
        PassScanEventsListener,
        { provide: PassStatsService, useValue: mockPassStatsService },
      ],
    }).compile();
    await moduleRef.init();
    const bus = moduleRef.get(DomainEventBus);
    await expect(bus.publish(DomainEvent.PASS_SCANNED, sampleEvent)).resolves.toBeUndefined();
    expect(mockPassStatsService.recordScanFromEvent).toHaveBeenCalledTimes(1);
    await moduleRef.close();
  });
});
