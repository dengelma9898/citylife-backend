import { Test, TestingModule } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { EventsService } from './events.service';
import { FirebaseService } from '../firebase/firebase.service';
import { InMemoryFirestore } from '../firebase/testing/in-memory-firestore';
import { EventCategoriesService } from '../event-categories/services/event-categories.service';
import { Event } from './interfaces/event.interface';
import { CreateEventDto } from './dto/create-event.dto';
import { NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { NotificationService } from '../notifications/application/services/notification.service';
import { EventStatus } from './enums/event-status.enum';

const LIST_CACHE_KEY = 'events:list:all';

describe('EventsService', () => {
  let service: EventsService;
  let firebaseService: FirebaseService;
  let eventCategoriesService: EventCategoriesService;
  let notificationService: jest.Mocked<Pick<NotificationService, 'broadcastToUsers'>>;

  const createFirestoreMock = (mockData: any = {}) => {
    const mockDoc = {
      id: 'mock-id',
      exists: true,
      data: () => mockData,
      get: jest.fn().mockResolvedValue({
        exists: true,
        data: () => mockData,
      }),
      set: jest.fn().mockResolvedValue(undefined),
      update: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue(undefined),
    };

    const mockCollection = {
      doc: jest.fn().mockReturnValue(mockDoc),
      add: jest.fn().mockResolvedValue({ id: 'mock-id' }),
      where: jest.fn().mockReturnThis(),
      get: jest.fn().mockResolvedValue({
        docs: [{ id: 'mock-id', data: () => mockData }],
      }),
    };

    return {
      collection: jest.fn().mockReturnValue(mockCollection),
    };
  };

  const mockFirebaseService = {
    getFirestore: jest.fn().mockReturnValue(createFirestoreMock()),
  };

  const mockEventCategoriesService = {
    findOne: jest.fn(),
  };

  const mockNotificationService = {
    broadcastToUsers: jest.fn().mockResolvedValue(undefined),
  };

  const mockCacheManager = {
    del: jest.fn().mockResolvedValue(undefined),
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
  };

  const mockEvent: Event = {
    id: 'event1',
    title: 'Test Event',
    description: 'Test Description',
    startDate: '2024-01-01T00:00:00.000Z',
    endDate: '2024-01-02T00:00:00.000Z',
    location: {
      address: 'Test Location',
      latitude: 0,
      longitude: 0,
    },
    categoryId: 'category1',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsService,
        {
          provide: FirebaseService,
          useValue: mockFirebaseService,
        },
        {
          provide: EventCategoriesService,
          useValue: mockEventCategoriesService,
        },
        {
          provide: NotificationService,
          useValue: mockNotificationService,
        },
        {
          provide: CACHE_MANAGER,
          useValue: mockCacheManager,
        },
      ],
    }).compile();

    service = module.get<EventsService>(EventsService);
    firebaseService = module.get<FirebaseService>(FirebaseService);
    eventCategoriesService = module.get<EventCategoriesService>(EventCategoriesService);
    notificationService = module.get(NotificationService);

    jest.clearAllMocks();
    mockCacheManager.get.mockResolvedValue(null);
    mockCacheManager.set.mockResolvedValue(undefined);
    mockCacheManager.del.mockResolvedValue(undefined);
  });

  describe('getByIds', () => {
    it('should return events by ids', async () => {
      const mockFirestore = createFirestoreMock(mockEvent);
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);

      const result = await service.getByIds(['event1']);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('event1');
    });

    it('should return empty array if no ids provided', async () => {
      const result = await service.getByIds([]);

      expect(result).toHaveLength(0);
    });

    it('should filter out non-existent events', async () => {
      const mockFirestore = createFirestoreMock();
      mockFirestore.collection().doc().get.mockResolvedValue({ exists: false });
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);

      const result = await service.getByIds(['nonexistent']);

      expect(result).toHaveLength(0);
    });
  });

  describe('list queries, export and caching', () => {
    const activeEvent: Event = {
      id: 'active-1',
      title: 'Active Event',
      description: 'Desc',
      location: { address: 'A', latitude: 0, longitude: 0 },
      categoryId: 'cat-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      status: EventStatus.ACTIVE,
      dailyTimeSlots: [{ date: '2026-12-01' }],
    };

    const pendingEvent: Event = {
      ...activeEvent,
      id: 'pending-1',
      title: 'Pending Event',
      status: EventStatus.PENDING,
      updatedAt: '2026-01-03T00:00:00.000Z',
    };

    const setupListFirestore = () => {
      const collectionGet = jest.fn().mockResolvedValue({
        docs: [
          { id: activeEvent.id, data: () => activeEvent },
          { id: pendingEvent.id, data: () => pendingEvent },
        ],
      });
      const mockFirestore = {
        collection: jest.fn().mockReturnValue({ get: collectionGet }),
      };
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);
      return collectionGet;
    };

    it('should return paginated public events for non-admin', async () => {
      setupListFirestore();
      const result = await service.queryEvents({ page: 1, limit: 10 }, false);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].id).toBe('active-1');
      expect(result.meta.total).toBe(1);
    });

    it('should include pending events for admin by default', async () => {
      setupListFirestore();
      const result = await service.queryEvents({ page: 1, limit: 10 }, true);
      expect(result.data).toHaveLength(2);
      expect(result.meta.total).toBe(2);
    });

    it('should reject pending approval filter for non-admin', async () => {
      setupListFirestore();
      await expect(service.queryEvents({ approval: 'pending' }, false)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should return facets for admin when requested', async () => {
      setupListFirestore();
      const result = await service.queryEvents({ page: 1, limit: 10, facets: true }, true);
      expect(result.facets?.pendingCount).toBe(1);
      expect(result.facets?.monthOptions.length).toBeGreaterThan(0);
    });

    it('should count filtered events', async () => {
      setupListFirestore();
      const result = await service.countEvents({ approval: 'pending' }, true);
      expect(result.count).toBe(1);
    });

    it('should export filtered events as CSV', async () => {
      setupListFirestore();
      const csv = await service.exportEventsCsv({ approval: 'active' });
      expect(csv).toContain('Active Event');
      expect(csv).not.toContain('Pending Event');
    });

    it('should use cache across list reads (queryEvents, getAll, getPendingEvents, exportEventsCsv)', async () => {
      const collectionGet = setupListFirestore();
      await service.queryEvents({ page: 1, limit: 10 }, true);
      expect(mockCacheManager.set).toHaveBeenCalledWith(
        LIST_CACHE_KEY,
        [activeEvent, pendingEvent],
        expect.any(Number),
      );
      mockCacheManager.get.mockResolvedValue([activeEvent, pendingEvent]);
      const publicEvents = await service.getAll();
      const pendingEvents = await service.getPendingEvents();
      const csv = await service.exportEventsCsv({ approval: 'active' });
      expect(publicEvents.map(event => event.id)).toEqual(['active-1']);
      expect(pendingEvents.map(event => event.id)).toEqual(['pending-1']);
      expect(csv).toContain('Active Event');
      expect(collectionGet).toHaveBeenCalledTimes(1);
    });

    it('should invalidate list cache on create', async () => {
      const mockFirestore = createFirestoreMock();
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);
      await service.create(
        {
          title: 'Test',
          description: 'Desc',
          address: 'Addr',
          latitude: 0,
          longitude: 0,
          categoryId: 'cat',
          dailyTimeSlots: [],
        },
        EventStatus.PENDING,
      );
      expect(mockCacheManager.del).toHaveBeenCalledWith(LIST_CACHE_KEY);
    });

    it('should invalidate list cache on delete', async () => {
      const mockFirestore = createFirestoreMock(activeEvent);
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);
      await service.delete('active-1');
      expect(mockCacheManager.del).toHaveBeenCalledWith(LIST_CACHE_KEY);
    });

    it('should invalidate list cache on updateFavoriteCount', async () => {
      const transaction = {
        get: jest.fn().mockResolvedValue({
          exists: true,
          data: () => ({ favoriteCount: 2 }),
        }),
        update: jest.fn(),
      };
      const mockFirestore = {
        collection: jest.fn().mockReturnValue({
          doc: jest.fn().mockReturnValue({}),
        }),
        runTransaction: jest.fn().mockImplementation(async callback => callback(transaction)),
      };
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);
      await service.updateFavoriteCount('active-1', true);
      expect(transaction.update).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ favoriteCount: 3 }),
      );
      expect(mockCacheManager.del).toHaveBeenCalledWith(LIST_CACHE_KEY);
    });
  });

  describe('NEW_EVENT Notification', () => {
    const mockCreateEventDto: CreateEventDto = {
      title: 'Test Event',
      description: 'Test Description',
      address: 'Test Location',
      latitude: 0,
      longitude: 0,
      categoryId: 'category1',
      dailyTimeSlots: [],
    };

    it('should broadcast newEvents notification on ACTIVE create', async () => {
      const mockFirestore = createFirestoreMock();
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);

      await service.create(mockCreateEventDto, EventStatus.ACTIVE);

      expect(mockNotificationService.broadcastToUsers).toHaveBeenCalledWith('newEvents', {
        title: 'Neues Event verfügbar',
        body: expect.stringContaining('Test Event'),
        data: {
          type: 'NEW_EVENT',
          eventId: 'mock-id',
          eventTitle: 'Test Event',
          categoryId: 'category1',
        },
      });
    });
  });

  describe('monthYear field', () => {
    const currentYear = new Date().getFullYear();
    const monthYear = `11.${currentYear}`;
    const dateStr = `${currentYear}-11-15`;

    it('should create event with monthYear field', async () => {
      const mockFirestore = createFirestoreMock();
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);

      const createEventDto: CreateEventDto = {
        title: 'November Event',
        description: 'Event im November',
        address: 'Test Location',
        latitude: 49.45,
        longitude: 11.08,
        categoryId: 'konzert',
        dailyTimeSlots: [],
        monthYear,
      };

      const result = await service.create(createEventDto, EventStatus.ACTIVE);

      expect(result).toBeDefined();
      expect(result.monthYear).toBe(monthYear);
      expect(mockFirestore.collection().add).toHaveBeenCalledWith(
        expect.objectContaining({
          monthYear,
        }),
      );
    });

    it('should create event without monthYear field (backwards compatibility)', async () => {
      const mockFirestore = createFirestoreMock();
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);

      const createEventDto: CreateEventDto = {
        title: 'Test Event',
        description: 'Test Description',
        address: 'Test Location',
        latitude: 49.45,
        longitude: 11.08,
        categoryId: 'konzert',
        dailyTimeSlots: [{ date: dateStr, from: '18:00', to: '22:00' }],
      };

      const result = await service.create(createEventDto, EventStatus.ACTIVE);

      expect(result).toBeDefined();
      expect(result.monthYear).toBeUndefined();
    });

    it('should create event with both monthYear and dailyTimeSlots', async () => {
      const mockFirestore = createFirestoreMock();
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);

      const createEventDto: CreateEventDto = {
        title: 'Mixed Event',
        description: 'Event mit Monat und genauen Daten',
        address: 'Test Location',
        latitude: 49.45,
        longitude: 11.08,
        categoryId: 'konzert',
        dailyTimeSlots: [{ date: dateStr, from: '18:00', to: '22:00' }],
        monthYear,
      };

      const result = await service.create(createEventDto, EventStatus.ACTIVE);

      expect(result).toBeDefined();
      expect(result.monthYear).toBe(monthYear);
      expect(result.dailyTimeSlots).toHaveLength(1);
    });
  });

  describe('FAV_EVENT_UPDATE Notification', () => {
    const mockOldEvent: Event = {
      id: 'event1',
      title: 'Old Event Title',
      description: 'Old Description',
      location: {
        address: 'Old Location',
        latitude: 0,
        longitude: 0,
      },
      categoryId: 'category1',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
      dailyTimeSlots: [],
    };

    const mockNewEvent: Event = {
      id: 'event1',
      title: 'New Event Title',
      description: 'New Description',
      location: {
        address: 'New Location',
        latitude: 1,
        longitude: 1,
      },
      categoryId: 'category1',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-02T00:00:00.000Z',
      dailyTimeSlots: [],
    };

    it('should broadcast eventUpdates only for users who favorited the event', async () => {
      const mockFirestore = createFirestoreMock(mockOldEvent);
      mockFirestore.collection().doc().get.mockResolvedValueOnce({
        exists: true,
        data: () => mockOldEvent,
      });
      mockFirestore.collection().doc().get.mockResolvedValueOnce({
        exists: true,
        data: () => mockNewEvent,
      });
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);

      await service.update('event1', { title: 'New Event Title' });

      expect(mockNotificationService.broadcastToUsers).toHaveBeenCalledTimes(1);
      expect(mockNotificationService.broadcastToUsers).toHaveBeenCalledWith(
        'eventUpdates',
        {
          title: 'Event wurde aktualisiert',
          body: 'New Event Title wurde aktualisiert',
          data: {
            type: 'FAV_EVENT_UPDATE',
            eventId: 'event1',
            eventTitle: 'New Event Title',
            updateType: expect.any(String),
          },
        },
        expect.any(Function),
      );
      const filterFn = mockNotificationService.broadcastToUsers.mock.calls[0][2];
      expect(filterFn({ id: 'u1', profile: { favoriteEventIds: ['event1'] } })).toBe(true);
      expect(filterFn({ id: 'u2', profile: { favoriteEventIds: ['other-event'] } })).toBe(false);
    });

    it('should determine update type correctly', async () => {
      const mockFirestore = createFirestoreMock(mockOldEvent);
      mockFirestore.collection().doc().get.mockResolvedValueOnce({
        exists: true,
        data: () => mockOldEvent,
      });
      const updatedEventWithNewTime = {
        ...mockNewEvent,
        dailyTimeSlots: [{ date: '2024-01-03', from: '10:00', to: '12:00' }],
      };
      mockFirestore.collection().doc().get.mockResolvedValueOnce({
        exists: true,
        data: () => updatedEventWithNewTime,
      });
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);

      await service.update('event1', { dailyTimeSlots: [{ date: '2024-01-03', from: '10:00', to: '12:00' }] });

      expect(mockNotificationService.broadcastToUsers).toHaveBeenCalledWith(
        'eventUpdates',
        expect.objectContaining({
          data: expect.objectContaining({
            updateType: 'TIME',
          }),
        }),
        expect.any(Function),
      );
    });
  });

  describe('event status and visibility', () => {
    const pendingCreateDto: CreateEventDto = {
      title: 'Test Event',
      description: 'Test Description',
      address: 'Test Location',
      latitude: 0,
      longitude: 0,
      categoryId: 'category1',
      dailyTimeSlots: [],
    };

    it('should not send NEW_EVENT when creating PENDING', async () => {
      const mockFirestore = createFirestoreMock();
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);
      await service.create(pendingCreateDto, EventStatus.PENDING);
      expect(mockNotificationService.broadcastToUsers).not.toHaveBeenCalled();
    });

    it('should hide PENDING in getById by default', async () => {
      const pendingPayload = {
        title: 'P',
        description: 'd',
        categoryId: 'cat',
        location: { address: 'a', latitude: 1, longitude: 2 },
        dailyTimeSlots: [],
        status: EventStatus.PENDING,
        createdAt: '2024-01-01',
        updatedAt: '2024-01-01',
        imageUrls: [],
        titleImageUrl: '',
      };
      const mockFirestore = createFirestoreMock(pendingPayload);
      mockFirestore.collection().doc().get.mockResolvedValue({
        exists: true,
        data: () => pendingPayload,
      });
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);
      const result = await service.getById('e1');
      expect(result).toBeNull();
    });

    it('should return PENDING in getById when includePendingInResult is true', async () => {
      const pendingPayload = {
        title: 'P',
        description: 'd',
        categoryId: 'cat',
        location: { address: 'a', latitude: 1, longitude: 2 },
        dailyTimeSlots: [],
        status: EventStatus.PENDING,
        createdAt: '2024-01-01',
        updatedAt: '2024-01-01',
      };
      const mockFirestore = createFirestoreMock(pendingPayload);
      mockFirestore.collection().doc().get.mockResolvedValue({
        exists: true,
        data: () => pendingPayload,
      });
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);
      const result = await service.getById('e1', { includePendingInResult: true });
      expect(result?.status).toBe(EventStatus.PENDING);
    });

    it('should not send FAV_EVENT_UPDATE when old event is PENDING', async () => {
      const pendingOld = {
        id: 'event1',
        title: 'Old Event Title',
        description: 'Old Description',
        location: { address: 'Old Location', latitude: 0, longitude: 0 },
        categoryId: 'category1',
        createdAt: '2024-01-01',
        updatedAt: '2024-01-01',
        dailyTimeSlots: [],
        status: EventStatus.PENDING,
      };
      const mockFirestore = createFirestoreMock(pendingOld);
      mockFirestore.collection().doc().get.mockResolvedValueOnce({
        exists: true,
        data: () => pendingOld,
      });
      mockFirestore.collection().doc().get.mockResolvedValueOnce({
        exists: true,
        data: () => ({ ...pendingOld, title: 'New Event Title' }),
      });
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);
      await service.update('event1', { title: 'New Event Title' });
      expect(mockNotificationService.broadcastToUsers).not.toHaveBeenCalled();
    });
  });

  describe('bulkUpdateCategory', () => {
    const targetCategoryId = 'category2';

    beforeEach(() => {
      mockEventCategoriesService.findOne.mockResolvedValue({
        id: targetCategoryId,
        name: 'Konzerte',
      });
    });

    it('should update multiple events successfully', async () => {
      const event1 = { ...mockEvent, id: 'event1', categoryId: 'category1' };
      const event2 = { ...mockEvent, id: 'event2', categoryId: 'category1' };
      const updated1 = { ...event1, categoryId: targetCategoryId };
      const updated2 = { ...event2, categoryId: targetCategoryId };
      const getByIdSpy = jest
        .spyOn(service, 'getById')
        .mockResolvedValueOnce(event1)
        .mockResolvedValueOnce(event2);
      const updateSpy = jest
        .spyOn(service, 'update')
        .mockResolvedValueOnce(updated1)
        .mockResolvedValueOnce(updated2);
      const result = await service.bulkUpdateCategory(
        ['event1', 'event2'],
        targetCategoryId,
      );
      expect(result.total).toBe(2);
      expect(result.successful).toBe(2);
      expect(result.failed).toBe(0);
      expect(updateSpy).toHaveBeenCalledTimes(2);
      getByIdSpy.mockRestore();
      updateSpy.mockRestore();
    });

    it('should throw BadRequestException for invalid categoryId', async () => {
      mockEventCategoriesService.findOne.mockResolvedValue(null);
      await expect(
        service.bulkUpdateCategory(['event1'], 'invalid-category'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should return partial success when event not found', async () => {
      const getByIdSpy = jest
        .spyOn(service, 'getById')
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ ...mockEvent, id: 'event2', categoryId: 'category1' });
      const updateSpy = jest
        .spyOn(service, 'update')
        .mockResolvedValueOnce({ ...mockEvent, id: 'event2', categoryId: targetCategoryId });
      const result = await service.bulkUpdateCategory(
        ['missing', 'event2'],
        targetCategoryId,
      );
      expect(result.total).toBe(2);
      expect(result.successful).toBe(1);
      expect(result.failed).toBe(1);
      expect(result.results[0]).toEqual({
        eventId: 'missing',
        success: false,
        message: 'Event not found',
      });
      getByIdSpy.mockRestore();
      updateSpy.mockRestore();
    });

    it('should skip update when category already matches', async () => {
      const existing = { ...mockEvent, id: 'event1', categoryId: targetCategoryId };
      const getByIdSpy = jest.spyOn(service, 'getById').mockResolvedValueOnce(existing);
      const updateSpy = jest.spyOn(service, 'update');
      const result = await service.bulkUpdateCategory(['event1'], targetCategoryId);
      expect(result.successful).toBe(1);
      expect(updateSpy).not.toHaveBeenCalled();
      expect(result.results[0].event).toEqual(existing);
      getByIdSpy.mockRestore();
      updateSpy.mockRestore();
    });

    it('should deduplicate event ids', async () => {
      const existing = { ...mockEvent, id: 'event1', categoryId: 'category1' };
      const updated = { ...existing, categoryId: targetCategoryId };
      const getByIdSpy = jest.spyOn(service, 'getById').mockResolvedValue(existing);
      const updateSpy = jest.spyOn(service, 'update').mockResolvedValue(updated);
      const result = await service.bulkUpdateCategory(
        ['event1', 'event1'],
        targetCategoryId,
      );
      expect(result.total).toBe(1);
      expect(getByIdSpy).toHaveBeenCalledTimes(1);
      getByIdSpy.mockRestore();
      updateSpy.mockRestore();
    });

    it('should send FAV_EVENT_UPDATE for public events on category change', async () => {
      const oldEvent = {
        ...mockEvent,
        id: 'event1',
        categoryId: 'category1',
        status: EventStatus.ACTIVE,
      };
      const newEvent = { ...oldEvent, categoryId: targetCategoryId };
      const mockFirestore = createFirestoreMock(oldEvent);
      mockFirestore.collection().doc().get.mockResolvedValueOnce({
        exists: true,
        data: () => oldEvent,
      });
      mockFirestore.collection().doc().get.mockResolvedValueOnce({
        exists: true,
        data: () => newEvent,
      });
      mockFirebaseService.getFirestore.mockReturnValue(mockFirestore);
      jest.spyOn(service, 'getById').mockResolvedValueOnce(oldEvent);
      const result = await service.bulkUpdateCategory(['event1'], targetCategoryId);
      expect(result.successful).toBe(1);
      expect(mockNotificationService.broadcastToUsers).toHaveBeenCalledWith(
        'eventUpdates',
        expect.objectContaining({
          data: expect.objectContaining({
            type: 'FAV_EVENT_UPDATE',
            updateType: 'OTHER',
          }),
        }),
        expect.any(Function),
      );
      jest.restoreAllMocks();
    });
  });

  describe('getStats', () => {
    it('should aggregate total, active (including legacy without status), pending, and favorites', async () => {
      const db = new InMemoryFirestore();
      db.seed('events', {
        'event-active': { status: EventStatus.ACTIVE, favoriteCount: 10 },
        'event-legacy': { favoriteCount: 4 },
        'event-pending': { status: EventStatus.PENDING, favoriteCount: 0 },
        'event-no-fav': { status: EventStatus.ACTIVE },
      });
      jest.spyOn(firebaseService, 'getFirestore').mockReturnValue(db.asFirestore());
      const result = await service.getStats();
      expect(result).toEqual({
        total: 4,
        active: 3,
        pending: 1,
        totalFavorites: 14,
        averageFavorites: 14 / 3,
      });
    });

    it('should return zeroes and null average when collection is empty', async () => {
      const db = new InMemoryFirestore();
      jest.spyOn(firebaseService, 'getFirestore').mockReturnValue(db.asFirestore());
      const result = await service.getStats();
      expect(result).toEqual({
        total: 0,
        active: 0,
        pending: 0,
        totalFavorites: 0,
        averageFavorites: null,
      });
    });

    it('should propagate Firestore errors from getStats', async () => {
      const db = new InMemoryFirestore();
      db.failNext(new Error('events stats failed'));
      jest.spyOn(firebaseService, 'getFirestore').mockReturnValue(db.asFirestore());
      await expect(service.getStats()).rejects.toThrow('events stats failed');
    });
  });
});
