import { Test, TestingModule } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { FeatureFlagsService } from './feature-flags.service';
import { FirebaseService } from '../../../firebase/firebase.service';
import { FeatureFlag } from '../../domain/enums/feature-flag.enum';
import { DateTimeUtils } from '../../../utils/date-time.utils';
import { DomainEventBus } from '../../../core/events/domain-event-bus.service';
import { DomainEvent } from '../../../core/events/domain-event.enum';

describe('FeatureFlagsService', () => {
  let service: FeatureFlagsService;
  let mockCache: Record<string, jest.Mock>;
  let mockFirestore: Record<string, jest.Mock>;
  let store: Map<string, Record<string, unknown>>;
  let setCalls: Array<{ key: string; data: Record<string, unknown> }>;
  const mockDomainEventBus = {
    publish: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    store = new Map();
    setCalls = [];
    mockFirestore = {
      collection: jest.fn((collectionName: string) => ({
        doc: jest.fn((documentId: string) => {
          const key = `${collectionName}/${documentId}`;
          return {
            get: jest.fn(async () => {
              const data = store.get(key);
              return {
                exists: data !== undefined,
                id: documentId,
                data: () => data,
              };
            }),
            set: jest.fn(async (data: Record<string, unknown>) => {
              setCalls.push({ key, data });
              store.set(key, data);
            }),
          };
        }),
      })),
    };
    mockCache = { get: jest.fn(), set: jest.fn(), del: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FeatureFlagsService,
        { provide: FirebaseService, useValue: { getFirestore: () => mockFirestore } },
        { provide: CACHE_MANAGER, useValue: mockCache },
        { provide: DomainEventBus, useValue: mockDomainEventBus },
      ],
    }).compile();
    service = module.get<FeatureFlagsService>(FeatureFlagsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe('getFlag defaults (pure reads without Firestore writes)', () => {
    beforeEach(() => {
      mockCache.get.mockResolvedValue(undefined);
    });

    it.each([
      [FeatureFlag.COMMUNITY, 'settings_community_settings', 'community_settings', true],
      [FeatureFlag.KIDS_SPOTS, 'settings_kids_spots_settings', 'kids_spots_settings', false],
      [
        FeatureFlag.CHRISTMAS_MARKETS,
        'settings_christmas_markets_settings',
        'christmas_markets_settings',
        false,
      ],
      [
        FeatureFlag.BUSINESS_EVENTS,
        'settings_business_events_settings',
        'business_events_settings',
        true,
      ],
      [
        FeatureFlag.CURATED_SPOTS_USER_RATINGS,
        'settings_curated_spots_user_ratings_settings',
        'curated_spots_user_ratings_settings',
        false,
      ],
      [FeatureFlag.DIRECT_CHAT, 'settings_direct_chat_settings', 'direct_chat_settings', true],
      [FeatureFlag.EASTER_EGG_HUNT, 'easterEggHunt_feature-status', 'feature-status', false],
      [FeatureFlag.TAXI_STANDS, 'taxiStands_feature-status', 'feature-status', false],
      [FeatureFlag.ADVENT_CALENDAR, 'adventCalendar_feature-status', 'feature-status', false],
    ])(
      'should return default for %s without writing to Firestore',
      async (flag, _label, expectedId, expectedEnabled) => {
        const result = await service.getFlag(flag);
        expect(result).toMatchObject({ id: expectedId, isEnabled: expectedEnabled });
        expect(setCalls).toHaveLength(0);
      },
    );

    it('should read an existing document from settings collection', async () => {
      store.set('settings/kids_spots_settings', {
        isEnabled: true,
        updatedAt: '2026-01-01T00:00:00.000Z',
        updatedBy: 'admin-1',
      });
      const result = await service.getFlag(FeatureFlag.KIDS_SPOTS);
      expect(result).toEqual({
        id: 'kids_spots_settings',
        isEnabled: true,
        updatedAt: '2026-01-01T00:00:00.000Z',
        updatedBy: 'admin-1',
      });
      expect(setCalls).toHaveLength(0);
    });

    it('should read an existing feature-status document with isFeatureActive and startDate', async () => {
      store.set('easterEggHunt/feature-status', {
        isFeatureActive: true,
        startDate: '2026-03-28',
        updatedAt: '2026-03-01T10:00:00.000Z',
      });
      const result = await service.getFlag(FeatureFlag.EASTER_EGG_HUNT);
      expect(result).toEqual({
        id: 'feature-status',
        isEnabled: true,
        startDate: '2026-03-28',
        updatedAt: '2026-03-01T10:00:00.000Z',
      });
    });

    it('should fall back to the default when enabled field is malformed', async () => {
      store.set('settings/community_settings', { isEnabled: 'yes' });
      const result = await service.getFlag(FeatureFlag.COMMUNITY);
      expect(result.isEnabled).toBe(true);
    });

    it('should convert Firestore timestamps', async () => {
      store.set('settings/community_settings', {
        isEnabled: false,
        updatedAt: { toDate: () => new Date('2026-02-02T10:00:00.000Z') },
      });
      const result = await service.getFlag(FeatureFlag.COMMUNITY);
      expect(result.updatedAt).toBe('2026-02-02T10:00:00.000Z');
    });
  });

  describe('getAllFlags', () => {
    it('should return all 9 flags keyed for clients', async () => {
      mockCache.get.mockResolvedValue(undefined);
      store.set('settings/community_settings', { isEnabled: true });
      store.set('easterEggHunt/feature-status', { isFeatureActive: true, startDate: '2026-04-01' });

      const result = await service.getAllFlags();
      expect(result.community).toMatchObject({ id: 'community_settings', isEnabled: true });
      expect(result.kidsSpots).toMatchObject({ id: 'kids_spots_settings', isEnabled: false });
      expect(result.christmasMarkets).toMatchObject({
        id: 'christmas_markets_settings',
        isEnabled: false,
      });
      expect(result.businessEvents).toMatchObject({
        id: 'business_events_settings',
        isEnabled: true,
      });
      expect(result.curatedSpotsUserRatings).toMatchObject({
        id: 'curated_spots_user_ratings_settings',
        isEnabled: false,
      });
      expect(result.directChat).toMatchObject({ id: 'direct_chat_settings', isEnabled: true });
      expect(result.easterEggHunt).toMatchObject({
        id: 'feature-status',
        isEnabled: true,
        startDate: '2026-04-01',
      });
      expect(result.taxiStands).toMatchObject({ id: 'feature-status', isEnabled: false });
      expect(result.adventCalendar).toMatchObject({ id: 'feature-status', isEnabled: false });
    });
  });

  describe('isFeatureActive (startDate scheduling in Europe/Berlin)', () => {
    beforeEach(() => {
      mockCache.get.mockResolvedValue(undefined);
    });

    it('should return false when flag is disabled even if startDate is in the past', async () => {
      jest.spyOn(DateTimeUtils, 'getBerlinDate').mockReturnValue('2026-04-10');
      store.set('easterEggHunt/feature-status', {
        isFeatureActive: false,
        startDate: '2026-04-01',
      });
      await expect(service.isFeatureActive(FeatureFlag.EASTER_EGG_HUNT)).resolves.toBe(false);
    });

    it('should return false when enabled but Berlin date is before startDate', async () => {
      jest.spyOn(DateTimeUtils, 'getBerlinDate').mockReturnValue('2026-03-31');
      store.set('easterEggHunt/feature-status', {
        isFeatureActive: true,
        startDate: '2026-04-01',
      });
      await expect(service.isFeatureActive(FeatureFlag.EASTER_EGG_HUNT)).resolves.toBe(false);
    });

    it('should return true when enabled and Berlin date equals or exceeds startDate', async () => {
      jest.spyOn(DateTimeUtils, 'getBerlinDate').mockReturnValue('2026-04-01');
      store.set('easterEggHunt/feature-status', {
        isFeatureActive: true,
        startDate: '2026-04-01',
      });
      await expect(service.isFeatureActive(FeatureFlag.EASTER_EGG_HUNT)).resolves.toBe(true);
    });

    it('should return true when enabled and no startDate is set', async () => {
      store.set('settings/direct_chat_settings', { isEnabled: true });
      await expect(service.isFeatureActive(FeatureFlag.DIRECT_CHAT)).resolves.toBe(true);
    });
  });

  describe('cache', () => {
    it('should serve from cache on hit without Firestore access', async () => {
      mockCache.get.mockResolvedValue({
        id: 'kids_spots_settings',
        isEnabled: true,
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
      const result = await service.getFlag(FeatureFlag.KIDS_SPOTS);
      expect(result.isEnabled).toBe(true);
      expect(mockFirestore.collection).not.toHaveBeenCalled();
      expect(mockCache.set).not.toHaveBeenCalled();
    });

    it('should fill the cache on miss with a 15 minute TTL', async () => {
      mockCache.get.mockResolvedValue(undefined);
      store.set('settings/community_settings', { isEnabled: false });
      await service.getFlag(FeatureFlag.COMMUNITY);
      expect(mockCache.set).toHaveBeenCalledWith(
        'feature-flags:community',
        expect.objectContaining({ id: 'community_settings' }),
        900000,
      );
    });

    it('should invalidate only the updated flag cache on update', async () => {
      store.set('settings/community_settings', { isEnabled: true });
      await service.updateFlag(FeatureFlag.COMMUNITY, false, 'admin-1');
      expect(mockCache.del).toHaveBeenCalledTimes(1);
      expect(mockCache.del).toHaveBeenCalledWith('feature-flags:community');
    });
  });

  describe('updateFlag', () => {
    it('should persist the new value with updatedBy and timestamp', async () => {
      store.set('settings/kids_spots_settings', {
        isEnabled: false,
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
      const result = await service.updateFlag(FeatureFlag.KIDS_SPOTS, true, 'admin-1');
      expect(result.isEnabled).toBe(true);
      expect(result.updatedBy).toBe('admin-1');
      expect(result.updatedAt).not.toBe('2026-01-01T00:00:00.000Z');
      expect(store.get('settings/kids_spots_settings')).toMatchObject({ isEnabled: true });
      expect(mockDomainEventBus.publish).toHaveBeenCalledWith(DomainEvent.FEATURE_FLAG_CHANGED, {
        flag: FeatureFlag.KIDS_SPOTS,
        isEnabled: true,
        updatedBy: 'admin-1',
      });
    });

    it('should persist using isFeatureActive for legacy feature-status flags and preserve/update/clear startDate', async () => {
      store.set('taxiStands/feature-status', {
        isFeatureActive: false,
        startDate: '2026-03-01',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });

      // Omitting startDate preserves existing startDate
      const preserved = await service.updateFlag(FeatureFlag.TAXI_STANDS, true, 'admin-1');
      expect(preserved.startDate).toBe('2026-03-01');
      expect(store.get('taxiStands/feature-status')).toMatchObject({
        isFeatureActive: true,
        startDate: '2026-03-01',
      });

      // Passing a new startDate updates it
      const updated = await service.updateFlag(
        FeatureFlag.TAXI_STANDS,
        true,
        'admin-1',
        '2026-05-01',
      );
      expect(updated.startDate).toBe('2026-05-01');

      // Passing null clears startDate
      const cleared = await service.updateFlag(FeatureFlag.TAXI_STANDS, true, 'admin-1', null);
      expect(cleared.startDate).toBeUndefined();
      expect(store.get('taxiStands/feature-status')).not.toHaveProperty('startDate');
    });

    it('should keep the previous updatedBy when none is given', async () => {
      store.set('settings/kids_spots_settings', {
        isEnabled: false,
        updatedBy: 'admin-old',
      });
      const result = await service.updateFlag(FeatureFlag.KIDS_SPOTS, true);
      expect(result.updatedBy).toBe('admin-old');
    });

    it('should create the document with the new value when missing', async () => {
      const result = await service.updateFlag(FeatureFlag.KIDS_SPOTS, true, 'admin-1');
      expect(result).toMatchObject({ id: 'kids_spots_settings', isEnabled: true });
      expect(setCalls).toHaveLength(1);
    });

    it('should propagate Firestore errors', async () => {
      mockFirestore.collection.mockImplementation(() => {
        throw new Error('firestore down');
      });
      await expect(service.updateFlag(FeatureFlag.COMMUNITY, false)).rejects.toThrow(
        'firestore down',
      );
      expect(mockDomainEventBus.publish).not.toHaveBeenCalled();
    });
  });
});
