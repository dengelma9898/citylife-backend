import { Test, TestingModule } from '@nestjs/testing';
import { DowntimeService } from './downtime.service';
import { FirebaseService } from '../firebase/firebase.service';
import { InMemoryFirestore } from '../firebase/testing/in-memory-firestore';
import { createFirebaseServiceMock } from '../firebase/testing/create-firebase-service-mock';
import { DomainEventBus } from '../core/events/domain-event-bus.service';
import { DomainEvent } from '../core/events/domain-event.enum';

describe('DowntimeService', () => {
  let service: DowntimeService;
  let db: InMemoryFirestore;
  const mockDomainEventBus = {
    publish: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    db = new InMemoryFirestore();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DowntimeService,
        { provide: FirebaseService, useValue: createFirebaseServiceMock(db) },
        { provide: DomainEventBus, useValue: mockDomainEventBus },
      ],
    }).compile();
    service = module.get(DowntimeService);
    jest.clearAllMocks();
  });

  it('returns false when no downtime status document exists', async () => {
    await expect(service.getIsDowntime()).resolves.toBe(false);
  });

  it('persists downtime status and publishes downtime.changed event', async () => {
    const result = await service.setIsDowntime(true);
    expect(result).toEqual({ isDowntime: true });
    expect(db.getDoc('downtime/status')).toEqual(expect.objectContaining({ isDowntime: true }));
    await expect(service.getIsDowntime()).resolves.toBe(true);
    expect(mockDomainEventBus.publish).toHaveBeenCalledWith(DomainEvent.DOWNTIME_CHANGED, {
      isDowntime: true,
    });
  });

  it('does not publish downtime.changed when Firestore write fails', async () => {
    db.failNext(new Error('firestore error'));
    await expect(service.setIsDowntime(true)).rejects.toThrow('firestore error');
    expect(mockDomainEventBus.publish).not.toHaveBeenCalled();
  });
});
