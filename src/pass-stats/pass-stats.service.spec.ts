import { Test, TestingModule } from '@nestjs/testing';
import { DateTime } from 'luxon';
import { PassStatsService } from './pass-stats.service';
import { FirebaseService } from '../firebase/firebase.service';
import { UsersService } from '../users/users.service';
import { BusinessCustomer } from '../businesses/interfaces/business.interface';

describe('PassStatsService', () => {
  let service: PassStatsService;
  const mockDocGet = jest.fn();
  const mockDocSet = jest.fn();
  const mockQueryGet = jest.fn();
  const mockOrderBy = jest.fn(() => ({ get: mockQueryGet }));
  const mockWhereEnd = jest.fn(() => ({ orderBy: mockOrderBy }));
  const mockWhereStart = jest.fn(() => ({ where: mockWhereEnd }));
  const mockPassScansDoc = jest.fn(() => ({ get: mockDocGet, set: mockDocSet }));
  const mockPassScansCollection = jest.fn(() => ({
    doc: mockPassScansDoc,
    where: mockWhereStart,
  }));
  const mockUsersDoc = jest.fn(() => ({ collection: mockPassScansCollection }));
  const mockUsersCollection = jest.fn(() => ({ doc: mockUsersDoc }));
  const mockFirebaseService = {
    getFirestore: jest.fn(() => ({ collection: mockUsersCollection })),
  };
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

  const customer: BusinessCustomer = {
    customerId: 'NSP-user-1',
    scannedAt: '2026-05-10T12:00:00+02:00',
    price: 80,
    benefit: 'Kaffee gratis',
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PassStatsService,
        { provide: FirebaseService, useValue: mockFirebaseService },
        { provide: UsersService, useValue: mockUsersService },
      ],
    }).compile();
    service = module.get(PassStatsService);
    jest.clearAllMocks();
    mockDocGet.mockResolvedValue({ exists: false });
    mockDocSet.mockResolvedValue(undefined);
    mockQueryGet.mockResolvedValue({ docs: [] });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('getStats', () => {
    it('should return benefit use count, recent scans, and Berlin month bounds', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-05-15T10:00:00.000Z'));
      mockQueryGet.mockResolvedValue({
        docs: [
          { id: 'scan-1', data: () => baseDocData },
          { id: 'scan-2', data: () => ({ ...baseDocData, price: 50, benefit: '2 für 1' }) },
          { id: 'scan-3', data: () => ({ ...baseDocData, price: undefined, numberOfPeople: 'x' }) },
        ],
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
      const docs = Array.from({ length: 12 }, (_, index) => ({
        id: `scan-${index}`,
        data: () => baseDocData,
      }));
      mockQueryGet.mockResolvedValue({ docs });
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
    });
  });

  describe('recordScanFromBusinessScan', () => {
    it('should store price and benefit with deterministic scan id when userId is provided', async () => {
      await service.recordScanFromBusinessScan({
        businessId: 'biz-1',
        businessName: 'Café',
        scanData: { customerId: 'NSP-user-1', userId: 'firebase-uid-1' },
        customer,
      });
      const expectedId = PassStatsService.buildScanId(
        'biz-1',
        'NSP-user-1',
        '2026-05-10T12:00:00+02:00',
      );
      expect(expectedId).toHaveLength(32);
      expect(mockUsersService.getUserProfileByCustomerId).not.toHaveBeenCalled();
      expect(mockUsersDoc).toHaveBeenCalledWith('firebase-uid-1');
      expect(mockPassScansDoc).toHaveBeenCalledWith(expectedId);
      expect(mockDocSet).toHaveBeenCalledWith(
        expect.objectContaining({
          id: expectedId,
          userId: 'firebase-uid-1',
          price: 80,
          benefit: 'Kaffee gratis',
          businessId: 'biz-1',
        }),
      );
      expect(mockDocSet.mock.calls[0][0]).not.toHaveProperty('estimatedSavings');
    });

    it('should resolve userId by customerId when userId is missing', async () => {
      mockUsersService.getUserProfileByCustomerId.mockResolvedValue({
        id: 'resolved-uid',
        profile: {} as never,
      });
      await service.recordScanFromBusinessScan({
        businessId: 'biz-1',
        businessName: 'Café',
        scanData: { customerId: 'NSP-user-1', userId: '' },
        customer: { ...customer, price: null },
      });
      expect(mockUsersDoc).toHaveBeenCalledWith('resolved-uid');
      expect(mockDocSet).toHaveBeenCalledWith(
        expect.objectContaining({ price: null, benefit: 'Kaffee gratis' }),
      );
    });

    it('should skip write when user cannot be resolved', async () => {
      mockUsersService.getUserProfileByCustomerId.mockResolvedValue(null);
      await service.recordScanFromBusinessScan({
        businessId: 'biz-1',
        businessName: 'Café',
        scanData: { customerId: 'NSP-unknown', userId: '' },
        customer,
      });
      expect(mockDocSet).not.toHaveBeenCalled();
    });

    it('should skip write when scan already exists (idempotency)', async () => {
      mockDocGet.mockResolvedValue({ exists: true });
      await service.recordScanFromBusinessScan({
        businessId: 'biz-1',
        businessName: 'Café',
        scanData: { customerId: 'NSP-user-1', userId: 'firebase-uid-1' },
        customer,
      });
      expect(mockDocSet).not.toHaveBeenCalled();
    });

    it('should generate different scan ids for different scan times', () => {
      const id1 = PassStatsService.buildScanId('biz-1', 'NSP-user1', '2026-05-01T12:00:00+02:00');
      const id2 = PassStatsService.buildScanId('biz-1', 'NSP-user1', '2026-05-01T13:00:00+02:00');
      expect(id1).not.toBe(id2);
    });
  });
});
