import { Test, TestingModule } from '@nestjs/testing';
import { DateTime } from 'luxon';
import { PassStatsTestSeedService } from './pass-stats-test-seed.service';
import { FirebaseService } from '../firebase/firebase.service';
import { UsersService } from '../users/users.service';
import { PassScanRecord } from './pass-stats.interface';

describe('PassStatsTestSeedService', () => {
  let service: PassStatsTestSeedService;
  const storedDocs = new Map<string, Record<string, unknown>>();
  const mockDoc = jest.fn((docId: string) => ({
    get: jest.fn(async () => ({ exists: storedDocs.has(docId) })),
    set: jest.fn(async (data: Record<string, unknown>) => {
      storedDocs.set(docId, data);
    }),
  }));
  const mockFirebaseService = {
    getFirestore: jest.fn(() => ({
      collection: jest.fn(() => ({
        doc: jest.fn(() => ({
          collection: jest.fn(() => ({ doc: mockDoc })),
        })),
      })),
    })),
  };
  const mockUsersService = {
    getById: jest.fn(),
  };
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PassStatsTestSeedService,
        { provide: FirebaseService, useValue: mockFirebaseService },
        { provide: UsersService, useValue: mockUsersService },
      ],
    }).compile();
    service = module.get(PassStatsTestSeedService);
    storedDocs.clear();
    jest.clearAllMocks();
    mockUsersService.getById.mockResolvedValue({
      customerId: `NSP-${PassStatsTestSeedService.TEST_USER_ID}`,
    });
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('should skip seeding when marker already exists', async () => {
    storedDocs.set('_dev-pass-stats-seed', { seededAt: '2026-01-01T00:00:00.000Z' });
    await service.seedIfNeeded();
    expect(storedDocs.size).toBe(1);
    expect(mockUsersService.getById).not.toHaveBeenCalled();
  });

  it('should skip seeding when test user does not exist', async () => {
    mockUsersService.getById.mockResolvedValue(null);
    await service.seedIfNeeded();
    expect(storedDocs.size).toBe(0);
  });

  it('should seed scans across multiple months and years and set marker once', async () => {
    await service.seedIfNeeded();
    expect(storedDocs.has('_dev-pass-stats-seed')).toBe(true);
    const records = Array.from(storedDocs.entries())
      .filter(([id]) => id !== '_dev-pass-stats-seed')
      .map(([, data]) => data as unknown as PassScanRecord);
    expect(records.length).toBeGreaterThan(30);
    const months = new Set(
      records.map(record =>
        DateTime.fromISO(record.scannedAt).setZone('Europe/Berlin').toFormat('yyyy-MM'),
      ),
    );
    const years = new Set(
      records.map(record => DateTime.fromISO(record.scannedAt).setZone('Europe/Berlin').year),
    );
    const currentMonth = DateTime.now().setZone('Europe/Berlin').toFormat('yyyy-MM');
    const currentMonthScans = records.filter(
      record =>
        DateTime.fromISO(record.scannedAt).setZone('Europe/Berlin').toFormat('yyyy-MM') ===
        currentMonth,
    );
    expect(months.size).toBeGreaterThan(12);
    expect(years.size).toBeGreaterThanOrEqual(2);
    expect(currentMonthScans.length).toBeGreaterThanOrEqual(4);
    expect(records.every(record => Boolean(record.benefit && record.businessName))).toBe(true);
    expect(records.some(record => record.price !== null && record.price !== undefined)).toBe(true);
    expect(records.some(record => record.price === null)).toBe(true);
  });

  it('should not run onModuleInit outside dev', async () => {
    process.env.NODE_ENV = 'prd';
    const seedSpy = jest.spyOn(service, 'seedIfNeeded');
    await service.onModuleInit();
    expect(seedSpy).not.toHaveBeenCalled();
  });
});
