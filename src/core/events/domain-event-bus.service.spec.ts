import { Injectable, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from './domain-event.enum';
import { DomainEventBus } from './domain-event-bus.service';
import { DomainEventsModule } from './domain-events.module';
import { DowntimeChangedEvent, PassScannedEvent } from './domain-events.interface';

@Injectable()
class RecordingListener {
  public readonly receivedDowntime: DowntimeChangedEvent[] = [];
  public readonly receivedScans: PassScannedEvent[] = [];

  @OnEvent(DomainEvent.DOWNTIME_CHANGED)
  public async onDowntimeChanged(event: DowntimeChangedEvent): Promise<void> {
    this.receivedDowntime.push(event);
  }

  @OnEvent(DomainEvent.PASS_SCANNED)
  public async onPassScanned(event: PassScannedEvent): Promise<void> {
    this.receivedScans.push(event);
  }
}

describe('DomainEventBus', () => {
  describe('unit error isolation and delivery', () => {
    let eventEmitter: EventEmitter2;
    let bus: DomainEventBus;

    beforeEach(() => {
      eventEmitter = new EventEmitter2({ wildcard: false });
      bus = new DomainEventBus(eventEmitter);
    });

    it('resolves cleanly when no listeners are registered', async () => {
      await expect(
        bus.publish(DomainEvent.DOWNTIME_CHANGED, { isDowntime: true }),
      ).resolves.toBeUndefined();
    });

    it('awaits all async listeners before resolving', async () => {
      const order: string[] = [];
      eventEmitter.on(DomainEvent.DOWNTIME_CHANGED, async () => {
        await new Promise(resolve => setTimeout(resolve, 10));
        order.push('listener-finished');
      });
      await bus.publish(DomainEvent.DOWNTIME_CHANGED, { isDowntime: true });
      order.push('after-publish');
      expect(order).toEqual(['listener-finished', 'after-publish']);
    });

    it('isolates synchronous throws, logs event and listener details, and invokes sibling listeners', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const siblingSpy = jest.fn();
      eventEmitter.on(DomainEvent.DOWNTIME_CHANGED, function syncThrowingListener() {
        throw new Error('sync boom');
      });
      eventEmitter.on(DomainEvent.DOWNTIME_CHANGED, siblingSpy);
      await expect(
        bus.publish(DomainEvent.DOWNTIME_CHANGED, { isDowntime: true }),
      ).resolves.toBeUndefined();
      expect(siblingSpy).toHaveBeenCalledTimes(1);
      expect(siblingSpy).toHaveBeenCalledWith({ isDowntime: true });
      expect(errorSpy).toHaveBeenCalledWith(
        'Domain event listener "syncThrowingListener" failed for "downtime.changed": sync boom',
        expect.stringContaining('sync boom'),
      );
      errorSpy.mockRestore();
    });

    it('isolates async rejections, logs event and listener details, and invokes sibling listeners', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const siblingSpy = jest.fn().mockResolvedValue(undefined);
      eventEmitter.on(DomainEvent.DOWNTIME_CHANGED, async function asyncRejectingListener() {
        throw new Error('async boom');
      });
      eventEmitter.on(DomainEvent.DOWNTIME_CHANGED, siblingSpy);
      await expect(
        bus.publish(DomainEvent.DOWNTIME_CHANGED, { isDowntime: false }),
      ).resolves.toBeUndefined();
      expect(siblingSpy).toHaveBeenCalledTimes(1);
      expect(siblingSpy).toHaveBeenCalledWith({ isDowntime: false });
      expect(errorSpy).toHaveBeenCalledWith(
        'Domain event listener "asyncRejectingListener" failed for "downtime.changed": async boom',
        expect.stringContaining('async boom'),
      );
      errorSpy.mockRestore();
    });
  });

  describe('NestJS @OnEvent integration', () => {
    it('discovers and invokes @OnEvent listeners via DomainEventsModule', async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [DomainEventsModule],
        providers: [RecordingListener],
      }).compile();
      await moduleRef.init();
      const bus = moduleRef.get(DomainEventBus);
      const listener = moduleRef.get(RecordingListener);
      const scanPayload: PassScannedEvent = {
        businessId: 'biz-1',
        businessName: 'Cafe Mitte',
        customerId: 'cust-1',
        userId: 'user-1',
        scannedAt: '2026-12-13T12:00:00+01:00',
        benefit: '10% Rabatt',
        price: 12.5,
        numberOfPeople: 2,
      };
      await bus.publish(DomainEvent.DOWNTIME_CHANGED, { isDowntime: true });
      await bus.publish(DomainEvent.PASS_SCANNED, scanPayload);
      expect(listener.receivedDowntime).toEqual([{ isDowntime: true }]);
      expect(listener.receivedScans).toEqual([scanPayload]);
      await moduleRef.close();
    });
  });
});
