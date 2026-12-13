import { Test, TestingModule } from '@nestjs/testing';
import { DateTime } from 'luxon';
import { PassStatsService } from './pass-stats.service';
import { FirebaseService } from '../firebase/firebase.service';
import { InMemoryFirestore } from '../firebase/testing/in-memory-firestore';
import { createFirebaseServiceMock } from '../firebase/testing/create-firebase-service-mock';
import { UsersService } from '../users/users.service';
import { PassScannedEvent } from '../core/events/domain-events.interface';

describe('PassStatsService', () => {
  let service: PassStatsService;
  let db: InMemoryFirestore;
  const mockUsersService = {
    getUserProfileByCustomerId: jest.fn(),
  };
  const baseDocData = {
    userId: 'user-1',
    customerId: 'NSP-user-1',
    businessId: 'biz-1',
    businessName: 'Café Test',
    scannedAt: '2026-05-10T12:00:00+02:00',
    benefit: '10% Rabatt',
    price: 100,
    numberOfPeople: 2,
  };
  const baseScanEvent: PassScannedEvent = {
    businessId: 'biz-1',
    businessName: 'Café',
    customerId: 'NSP-user-1',
    userId: 'firebase-uid-1',
    scannedAt: '2026-05-10T12:00:00+02:00',
    benefit: 'Kaffee gratis',
    price: 80,
  };

  beforeEach(async () => {
    db = new InMemoryFirestore();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PassStatsService,
        { provide: FirebaseService, useValue: createFirebaseServiceMock(db) },
        { provide: UsersService, useValue: mockUsersService },
      ],
    }).compile();
    service = module.get(PassStatsService);
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('getStats', () => {
    it('should return benefit use count, recent scans, and Berlin month bounds', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-05-15T10:00:00.000Z'));
      db.seed('users/user-1/pass-scans', {
        'scan-1': { ...baseDocData, scannedAt: '2026-05-12T12:00:00+02:00' },
        'scan-2': {
          ...baseDocData,
          scannedAt: '2026-05-11T12:00:00+02:00',
          price: 50,
          benefit: '2 für 1',
        },
        'scan-3': {
          ...baseDocData,
          scannedAt: '2026-05-10T12:00:00+02:00',
          price: null,
          numberOfPeople: 'x',
        },
      });
      const result = await service.getStats('user-1', 'month');
      const start = DateTime.fromISO(result.periodStart).setZone('Europe/Berlin');
      const end = DateTime.fromISO(result.periodEnd).setZone('Europe/Berlin');
      expect(result.period).toBe('month');
      expect(start.month).toBe(5);
      expect(start.day).toBe(1);
      expect(end.month).toBe(5);
      expect(end.day).toBe(31);
      expect(result.benefitUseCount).toBe(3);
      expect(result.recentScans).toHaveLength(3);
      expect(result.recentScans[0].benefit).toBe('10% Rabatt');
      expect(result.recentScans[2].price).toBeNull();
      expect(result.recentScans[2].numberOfPeople).toBeNull();
      expect(result).not.toHaveProperty('estimatedSavingsTotal');
    });

    it('should return Berlin year bounds and cap recentScans at 10', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-05-15T10:00:00.000Z'));
      const docs: Record<string, Record<string, unknown>> = {};
      for (let index = 0; index < 12; index += 1) {
        const day = String(index + 1).padStart(2, '0');
        docs[`scan-${index}`] = { ...baseDocData, scannedAt: `2026-05-${day}T12:00:00+02:00` };
      }
      db.seed('users/user-1/pass-scans', docs);
      const result = await service.getStats('user-1', 'year');
      const start = DateTime.fromISO(result.periodStart).setZone('Europe/Berlin');
      const end = DateTime.fromISO(result.periodEnd).setZone('Europe/Berlin');
      expect(result.period).toBe('year');
      expect(start.year).toBe(2026);
      expect(start.month).toBe(1);
      expect(end.year).toBe(2026);
      expect(end.month).toBe(12);
      expect(result.benefitUseCount).toBe(12);
      expect(result.recentScans).toHaveLength(10);
      expect(result.recentScans[0].scannedAt).toBe('2026-05-12T12:00:00+02:00');
      expect(result.recentScans[9].scannedAt).toBe('2026-05-03T12:00:00+02:00');
    });

    it('should return zero count and empty recentScans when no scans fall inside the period', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-05-15T10:00:00.000Z'));
      db.seed('users/user-1/pass-scans', {
        'old-scan': { ...baseDocData, scannedAt: '2026-04-30T23:59:59+02:00' },
      });
      const result = await service.getStats('user-1', 'month');
      expect(result.benefitUseCount).toBe(0);
      expect(result.recentScans).toEqual([]);
    });

    it('should propagate Firestore errors from getStats', async () => {
      db.failNext(new Error('pass stats failed'));
      await expect(service.getStats('user-1', 'month')).rejects.toThrow('pass stats failed');
    });
  });

  describe('recordScanFromEvent', () => {
    it('should store price and benefit with deterministic scan id when userId is provided', async () => {
      await service.recordScanFromEvent(baseScanEvent);
      const expectedId = PassStatsService.buildScanId(
        'biz-1',
        'NSP-user-1',
        '2026-05-10T12:00:00+02:00',
      );
      expect(expectedId).toHaveLength(32);
      expect(mockUsersService.getUserProfileByCustomerId).not.toHaveBeenCalled();
      const stored = db.getDoc(`users/firebase-uid-1/pass-scans/${expectedId}`);
      expect(stored).toEqual(
        expect.objectContaining({
          id: expectedId,
          userId: 'firebase-uid-1',
          price: 80,
          benefit: 'Kaffee gratis',
          businessId: 'biz-1',
        }),
      );
      expect(stored).not.toHaveProperty('estimatedSavings');
    });

    it('should resolve userId by customerId when userId is missing', async () => {
      mockUsersService.getUserProfileByCustomerId.mockResolvedValue({
        id: 'resolved-uid',
        profile: {} as never,
      });
      await service.recordScanFromEvent({
        ...baseScanEvent,
        userId: '',
        price: null,
      });
      const expectedId = PassStatsService.buildScanId(
        'biz-1',
        'NSP-user-1',
        '2026-05-10T12:00:00+02:00',
      );
      const stored = db.getDoc(`users/resolved-uid/pass-scans/${expectedId}`);
      expect(stored).toEqual(expect.objectContaining({ price: null, benefit: 'Kaffee gratis' }));
    });

    it('should skip write when user cannot be resolved', async () => {
      mockUsersService.getUserProfileByCustomerId.mockResolvedValue(null);
      await service.recordScanFromEvent({
        ...baseScanEvent,
        customerId: 'NSP-unknown',
        userId: '',
      });
      expect(Object.keys(db.getCollection('users/firebase-uid-1/pass-scans'))).toHaveLength(0);
    });

    it('should skip write when scan already exists (idempotency)', async () => {
      const expectedId = PassStatsService.buildScanId(
        'biz-1',
        'NSP-user-1',
        '2026-05-10T12:00:00+02:00',
      );
      db.seedDoc(`users/firebase-uid-1/pass-scans/${expectedId}`, {
        ...baseDocData,
        id: expectedId,
        benefit: 'Original Benefit',
      });
      await service.recordScanFromEvent(baseScanEvent);
      const stored = db.getDoc(`users/firebase-uid-1/pass-scans/${expectedId}`);
      expect(stored?.benefit).toBe('Original Benefit');
    });

    it('should generate different scan ids for different scan times', () => {
      const id1 = PassStatsService.buildScanId('biz-1', 'NSP-user1', '2026-05-01T12:00:00+02:00');
      const id2 = PassStatsService.buildScanId('biz-1', 'NSP-user1', '2026-05-01T13:00:00+02:00');
      expect(id1).not.toBe(id2);
    });
  });
});
