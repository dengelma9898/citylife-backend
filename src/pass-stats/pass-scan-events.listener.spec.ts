import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DomainEvent } from '../core/events/domain-event.enum';
import { DomainEventBus } from '../core/events/domain-event-bus.service';
import { DomainEventsModule } from '../core/events/domain-events.module';
import { PassScannedEvent } from '../core/events/domain-events.interface';
import { PassScanEventsListener } from './pass-scan-events.listener';
import { PassStatsService } from './pass-stats.service';

describe('PassScanEventsListener', () => {
  let moduleRef: TestingModule;
  let bus: DomainEventBus;
  const mockPassStatsService = {
    recordScanFromEvent: jest.fn(),
  };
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

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPassStatsService.recordScanFromEvent.mockResolvedValue(undefined);
    moduleRef = await Test.createTestingModule({
      imports: [DomainEventsModule],
      providers: [
        PassScanEventsListener,
        { provide: PassStatsService, useValue: mockPassStatsService },
      ],
    }).compile();
    await moduleRef.init();
    bus = moduleRef.get(DomainEventBus);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  it('delegates pass.scanned events to PassStatsService via DomainEventsModule', async () => {
    await bus.publish(DomainEvent.PASS_SCANNED, sampleEvent);
    expect(mockPassStatsService.recordScanFromEvent).toHaveBeenCalledTimes(1);
    expect(mockPassStatsService.recordScanFromEvent).toHaveBeenCalledWith(sampleEvent);
  });

  it('isolates errors via DomainEventBus and logs event name and error details', async () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    mockPassStatsService.recordScanFromEvent.mockRejectedValueOnce(new Error('firestore down'));
    await expect(bus.publish(DomainEvent.PASS_SCANNED, sampleEvent)).resolves.toBeUndefined();
    expect(mockPassStatsService.recordScanFromEvent).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('failed for "pass.scanned": firestore down'),
      expect.stringContaining('firestore down'),
    );
    errorSpy.mockRestore();
  });
});
