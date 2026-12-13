import { Test, TestingModule } from '@nestjs/testing';
import { BusinessesService } from './businesses.service';
import { BusinessCategoriesService } from '../../../business-categories/application/services/business-categories.service';
import { FirebaseService } from '../../../firebase/firebase.service';
import { InMemoryFirestore } from '../../../firebase/testing/in-memory-firestore';
import {
  Business,
  BusinessAddress,
  BusinessContact,
  BusinessCustomer,
} from '../../interfaces/business.interface';
import { BusinessStatus } from '../../domain/enums/business-status.enum';
import { KeywordsService } from '../../../keywords/keywords.service';
import { EventsService } from '../../../events/events.service';
import { NotificationService } from '../../../notifications/application/services/notification.service';
import { DomainEventBus } from '../../../core/events/domain-event-bus.service';
import { DomainEvent } from '../../../core/events/domain-event.enum';

describe('BusinessesService', () => {
  let service: BusinessesService;
  let mockDoc: {
    get: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let mockQuery: {
    where: jest.Mock;
    get: jest.Mock;
  };
  let mockCollection: {
    doc: jest.Mock;
    add: jest.Mock;
    get: jest.Mock;
    where: jest.Mock;
  };
  let mockFirestore: { collection: jest.Mock };
  let mockFirebaseService: { getFirestore: jest.Mock };

  const mockBusinessCategoriesService = {
    getById: jest.fn(),
  };

  const mockKeywordsService = {
    getById: jest.fn(),
  };

  const mockEventsService = {
    getById: jest.fn(),
  };

  const mockNotificationService = {
    broadcastToUsers: jest.fn().mockResolvedValue(undefined),
    broadcastToBusinessUsers: jest.fn().mockResolvedValue(undefined),
  };

  const mockDomainEventBus = {
    publish: jest.fn().mockResolvedValue(undefined),
  };

  const mockBusinessAddress: BusinessAddress = {
    street: 'Main Street',
    houseNumber: '123',
    postalCode: '90402',
    city: 'Nürnberg',
    latitude: 49.4521,
    longitude: 11.0767,
  };

  const mockBusinessContact: BusinessContact = {
    email: 'contact@business.com',
    phoneNumber: '+49123456789',
    website: 'https://business.com',
  };

  const createMockBusiness = (overrides: Partial<Business> = {}): Business => ({
    id: 'business1',
    name: 'Restaurant A',
    description: 'A great restaurant',
    contact: mockBusinessContact,
    address: mockBusinessAddress,
    categoryIds: ['category1'],
    keywordIds: ['keyword1'],
    benefit: '10% discount',
    hasAccount: true,
    status: BusinessStatus.ACTIVE,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    isDeleted: false,
    customers: [],
    ...overrides,
  });

  const toFirestoreDoc = (business: Partial<Business>, id?: string) => {
    const fullBusiness = createMockBusiness(business);
    const docId = id || fullBusiness.id;
    const { id: _id, ...data } = fullBusiness;
    return {
      id: docId,
      data: () => data,
    };
  };

  beforeEach(async () => {
    mockDoc = {
      get: jest.fn().mockResolvedValue({ exists: true, id: 'business1', data: () => ({}) }),
      update: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    mockQuery = {
      where: jest.fn().mockReturnThis(),
      get: jest.fn().mockResolvedValue({ docs: [] }),
    };
    mockCollection = {
      doc: jest.fn().mockReturnValue(mockDoc),
      add: jest.fn().mockResolvedValue({ id: 'new-business-id' }),
      get: jest.fn().mockResolvedValue({ docs: [] }),
      where: jest.fn().mockReturnValue(mockQuery),
    };
    mockFirestore = {
      collection: jest.fn().mockReturnValue(mockCollection),
    };
    mockFirebaseService = { getFirestore: jest.fn().mockReturnValue(mockFirestore) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BusinessesService,
        { provide: BusinessCategoriesService, useValue: mockBusinessCategoriesService },
        { provide: KeywordsService, useValue: mockKeywordsService },
        { provide: EventsService, useValue: mockEventsService },
        {
          provide: FirebaseService,
          useValue: mockFirebaseService,
        },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: DomainEventBus, useValue: mockDomainEventBus },
      ],
    }).compile();
    service = module.get<BusinessesService>(BusinessesService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getAll', () => {
    const mockBusinesses = [
      createMockBusiness({
        name: 'Restaurant A',
        openingHours: { monday: '09:00-22:00' },
      }),
      createMockBusiness({
        id: 'business2',
        name: 'Shop B',
        description: 'A nice shop',
        categoryIds: ['category2'],
        keywordIds: ['keyword2'],
        openingHours: { monday: '10:00-20:00' },
        benefit: 'Free shipping',
      }),
    ];

    it('should return all businesses', async () => {
      mockCollection.get.mockResolvedValue({
        docs: [
          toFirestoreDoc(mockBusinesses[0], 'business-1'),
          toFirestoreDoc(mockBusinesses[1], 'business-2'),
        ],
      });
      const result = await service.getAll();
      expect(result).toBeDefined();
      expect(result).toHaveLength(2);
      expect(result[0].name).toBe('Restaurant A');
      expect(result[1].name).toBe('Shop B');
      expect(mockCollection.get).toHaveBeenCalled();
    });
  });

  describe('getById', () => {
    const mockBusiness = createMockBusiness({
      openingHours: { monday: '09:00-22:00' },
    });

    it('should return a business by id', async () => {
      mockDoc.get.mockResolvedValue({
        exists: true,
        id: 'business1',
        data: () => toFirestoreDoc(mockBusiness, 'business1').data(),
      });
      const result = await service.getById('business1');
      expect(result).toBeDefined();
      expect(result?.id).toBe('business1');
      expect(result?.name).toBe('Restaurant A');
      expect(mockCollection.doc).toHaveBeenCalledWith('business1');
    });

    it('should return null if business not found', async () => {
      mockDoc.get.mockResolvedValue({ exists: false });
      const result = await service.getById('nonexistent');
      expect(result).toBeNull();
      expect(mockCollection.doc).toHaveBeenCalledWith('nonexistent');
    });
  });

  describe('getByIds', () => {
    it('should return empty array for empty ids', async () => {
      const result = await service.getByIds([]);
      expect(result).toEqual([]);
      expect(mockCollection.where).not.toHaveBeenCalled();
    });

    it('should batch load businesses by ids', async () => {
      const mockBusiness = createMockBusiness({
        openingHours: { monday: '09:00-22:00' },
      });
      mockQuery.get.mockResolvedValue({
        docs: [{ id: 'business1', data: () => toFirestoreDoc(mockBusiness, 'business1').data() }],
      });

      const result = await service.getByIds(['business1']);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('business1');
      expect(result[0].name).toBe('Restaurant A');
      expect(mockCollection.where).toHaveBeenCalledWith('__name__', 'in', ['business1']);
    });

    it('should deduplicate ids before querying', async () => {
      mockQuery.get.mockResolvedValue({ docs: [] });

      await service.getByIds(['business1', 'business1', 'business2']);

      expect(mockCollection.where).toHaveBeenCalledWith('__name__', 'in', ['business1', 'business2']);
    });
  });

  describe('create', () => {
    const createData = {
      name: 'New Restaurant',
      description: 'A new restaurant',
      contact: {
        email: 'contact@newrestaurant.com',
        phoneNumber: '+49123456789',
        website: 'https://newrestaurant.com',
      },
      address: {
        street: 'New Street',
        houseNumber: '456',
        postalCode: '90403',
        city: 'Nürnberg',
        latitude: 49.4522,
        longitude: 11.0768,
      },
      openingHours: {
        monday: '08:00-23:00',
      },
      categoryIds: ['category1'],
      keywordIds: ['keyword1'],
      benefit: '15% discount',
      hasAccount: true,
    };

    it('should create a new business', async () => {
      mockCollection.add.mockResolvedValue({ id: 'new-business-id' });
      const result = await service.create(createData);
      expect(result).toBeDefined();
      expect(result.id).toBe('new-business-id');
      expect(result.name).toBe(createData.name);
      expect(result.description).toBe(createData.description);
      expect(result.contact.email).toBe(createData.contact.email);
      expect(result.address.street).toBe(createData.address.street);
      expect(result.categoryIds).toEqual(createData.categoryIds);
      expect(result.benefit).toBe(createData.benefit);
      expect(result.hasAccount).toBe(createData.hasAccount);
      expect(mockCollection.add).toHaveBeenCalled();
    });

    it('should set status to PENDING by default', async () => {
      mockCollection.add.mockResolvedValue({ id: 'new-business-id' });
      const result = await service.create(createData);
      expect(result.status).toBe(BusinessStatus.PENDING);
    });

    it('should set status to ACTIVE when isAdmin is true', async () => {
      const adminCreateData = { ...createData, isAdmin: true };
      mockCollection.add.mockResolvedValue({ id: 'admin-business-id' });
      const result = await service.create(adminCreateData);
      expect(result.status).toBe(BusinessStatus.ACTIVE);
    });
  });

  describe('update', () => {
    const updateData = {
      name: 'Updated Restaurant',
      description: 'Updated description',
      openingHours: {
        monday: '10:00-22:00',
      },
    };

    const mockUpdatedBusiness = ({
      name: updateData.name,
      description: updateData.description,
      contact: mockBusinessContact,
      address: mockBusinessAddress,
      categoryIds: ['category1'],
      keywordIds: ['keyword1'],
      openingHours: updateData.openingHours,
      benefit: '10% discount',
      hasAccount: true,
      status: BusinessStatus.ACTIVE,
    });

    it('should update an existing business', async () => {
      mockDoc.get.mockResolvedValue({
        exists: true,
        id: 'business1',
        data: () => toFirestoreDoc(mockUpdatedBusiness, 'business1').data(),
      });
      const result = await service.update('business1', updateData);
      expect(result).toBeDefined();
      expect(result.id).toBe('business1');
      expect(result.name).toBe(updateData.name);
      expect(result.description).toBe(updateData.description);
      expect(result.openingHours).toEqual(updateData.openingHours);
      expect(mockDoc.update).toHaveBeenCalled();
    });

    it('should throw NotFoundException if business not found', async () => {
      mockDoc.get.mockResolvedValue({ exists: false });
      await expect(service.update('nonexistent', updateData)).rejects.toThrow('Business not found');
    });
  });

  describe('delete', () => {
    it('should delete a business', async () => {
      mockDoc.get.mockResolvedValue({ exists: true });
      await service.delete('business1');
      expect(mockCollection.doc).toHaveBeenCalledWith('business1');
      expect(mockDoc.delete).toHaveBeenCalled();
    });
  });

  describe('countByStatus', () => {
    it('should count businesses matching status and hasAccount via Firestore count aggregation', async () => {
      const db = new InMemoryFirestore();
      db.seed('businesses', {
        'biz-1': { status: BusinessStatus.PENDING, hasAccount: true },
        'biz-2': { status: BusinessStatus.PENDING, hasAccount: true },
        'biz-3': { status: BusinessStatus.PENDING, hasAccount: false },
        'biz-4': { status: BusinessStatus.ACTIVE, hasAccount: true },
      });
      mockFirebaseService.getFirestore.mockReturnValue(db.asFirestore());
      const result = await service.countByStatus({
        hasAccount: true,
        status: BusinessStatus.PENDING,
      });
      expect(result).toBe(2);
    });

    it('should return 0 when no businesses match status and hasAccount', async () => {
      const db = new InMemoryFirestore();
      mockFirebaseService.getFirestore.mockReturnValue(db.asFirestore());
      const result = await service.countByStatus({
        hasAccount: true,
        status: BusinessStatus.PENDING,
      });
      expect(result).toBe(0);
    });

    it('should propagate Firestore errors from countByStatus', async () => {
      const db = new InMemoryFirestore();
      db.failNext(new Error('countByStatus failed'));
      mockFirebaseService.getFirestore.mockReturnValue(db.asFirestore());
      await expect(
        service.countByStatus({ hasAccount: true, status: BusinessStatus.PENDING }),
      ).rejects.toThrow('countByStatus failed');
    });
  });

  describe('getStats', () => {
    it('should return aggregate business counts by status and account flag', async () => {
      const db = new InMemoryFirestore();
      db.seed('businesses', {
        'biz-1': { status: BusinessStatus.ACTIVE, hasAccount: true },
        'biz-2': { status: BusinessStatus.ACTIVE, hasAccount: false },
        'biz-3': { status: BusinessStatus.PENDING, hasAccount: true },
        'biz-4': { status: BusinessStatus.INACTIVE, hasAccount: false },
      });
      mockFirebaseService.getFirestore.mockReturnValue(db.asFirestore());
      const result = await service.getStats();
      expect(result).toEqual({
        total: 4,
        active: 2,
        pending: 1,
        inactive: 1,
        withAccount: 2,
      });
    });

    it('should return all zeroes when collection is empty', async () => {
      const db = new InMemoryFirestore();
      mockFirebaseService.getFirestore.mockReturnValue(db.asFirestore());
      const result = await service.getStats();
      expect(result).toEqual({
        total: 0,
        active: 0,
        pending: 0,
        inactive: 0,
        withAccount: 0,
      });
    });

    it('should propagate Firestore errors from getStats', async () => {
      const db = new InMemoryFirestore();
      db.failNext(new Error('business stats failed'));
      mockFirebaseService.getFirestore.mockReturnValue(db.asFirestore());
      await expect(service.getStats()).rejects.toThrow('business stats failed');
    });
  });

  describe('updateStatus', () => {
    const mockBusiness = ({
      name: 'Test Business',
      description: 'A test business',
      contact: mockBusinessContact,
      address: mockBusinessAddress,
      categoryIds: ['category1'],
      keywordIds: ['keyword1'],
      openingHours: {
        monday: '09:00-22:00',
      },
      benefit: '10% discount',
      hasAccount: true,
      status: BusinessStatus.PENDING,
    });

    const mockUpdatedBusiness = ({
      ...mockBusiness,
      status: BusinessStatus.ACTIVE,
    });

    it('should update business status', async () => {
      const businessWithId = ({
        ...mockBusiness,
        id: 'business1',
      });
      mockDoc.get.mockResolvedValue({
        exists: true,
        id: 'business1',
        data: () => toFirestoreDoc(businessWithId, 'business1').data(),
      });
      const result = await service.updateStatus('business1', BusinessStatus.ACTIVE);
      expect(result).toBeDefined();
      expect(result.status).toBe(BusinessStatus.ACTIVE);
      expect(mockCollection.doc).toHaveBeenCalledWith('business1');
      expect(mockDoc.update).toHaveBeenCalled();
    });

    it('should broadcast newBusinesses and businessActivated notifications when status changes from PENDING to ACTIVE', async () => {
      const mockBusinessWithId = {
        ...mockBusiness,
        id: 'business1',
      };
      mockDoc.get.mockResolvedValue({
        exists: true,
        id: 'business1',
        data: () => toFirestoreDoc(mockBusinessWithId, 'business1').data(),
      });
      await service.updateStatus('business1', BusinessStatus.ACTIVE);
      expect(mockNotificationService.broadcastToUsers).toHaveBeenCalledWith('newBusinesses', {
        title: 'Neuer Partner verfügbar',
        body: 'Test Business ist jetzt verfügbar',
        data: {
          type: 'NEW_BUSINESS',
          businessId: 'business1',
          businessName: 'Test Business',
        },
      });
      expect(mockNotificationService.broadcastToBusinessUsers).toHaveBeenCalledWith(
        'businessActivated',
        {
          title: 'Dein Business ist jetzt aktiv',
          body: 'Test Business wurde freigeschaltet und ist jetzt sichtbar',
          data: {
            type: 'BUSINESS_ACTIVATED',
            businessId: 'business1',
            businessName: 'Test Business',
            previousStatus: 'PENDING',
            newStatus: 'ACTIVE',
          },
        },
        expect.any(Function),
      );
      const filterFn = mockNotificationService.broadcastToBusinessUsers.mock.calls[0][2];
      expect(filterFn({ businessIds: ['business1'] })).toBe(true);
      expect(filterFn({ businessIds: ['business2'] })).toBe(false);
    });

    it('should not send notification for other status changes', async () => {
      const mockActiveBusiness = {
        ...mockBusiness,
        status: BusinessStatus.ACTIVE,
      };
      const activeWithId = {
        ...mockActiveBusiness,
        id: 'business1',
      };
      mockDoc.get.mockResolvedValue({
        exists: true,
        id: 'business1',
        data: () => toFirestoreDoc(activeWithId, 'business1').data(),
      });
      await service.updateStatus('business1', BusinessStatus.INACTIVE);
      expect(mockNotificationService.broadcastToUsers).not.toHaveBeenCalled();
      expect(mockNotificationService.broadcastToBusinessUsers).not.toHaveBeenCalled();
    });
  });

  describe('addCustomerScan', () => {
    it('should persist business scan and publish pass.scanned domain event', async () => {
      const existingBusiness = {
        name: 'Scan Business',
        contact: mockBusinessContact,
        address: mockBusinessAddress,
        categoryIds: ['cat-1'],
        keywordIds: [],
        description: 'desc',
        status: BusinessStatus.ACTIVE,
        benefit: '10% Rabatt',
        hasAccount: true,
      };
      const businessWithId = {
        ...existingBusiness,
        id: 'business-scan-1',
      };
      mockDoc.get.mockResolvedValue({
        exists: true,
        id: 'business-scan-1',
        data: () => toFirestoreDoc(businessWithId, 'business-scan-1').data(),
      });
      const result = await service.addCustomerScan('business-scan-1', {
        customerId: 'NSP-user-1',
        userId: 'user-1',
        price: 50,
        numberOfPeople: 2,
      });
      expect(result.id).toBe('business-scan-1');
      expect(result.customers).toHaveLength(1);
      expect(mockDomainEventBus.publish).toHaveBeenCalledWith(
        DomainEvent.PASS_SCANNED,
        expect.objectContaining({
          businessId: 'business-scan-1',
          businessName: 'Scan Business',
          customerId: 'NSP-user-1',
          userId: 'user-1',
          benefit: '10% Rabatt',
          price: 50,
          numberOfPeople: 2,
          scannedAt: expect.any(String),
        }),
      );
    });

    it('should throw NotFoundException and not publish pass.scanned when business is missing', async () => {
      mockDoc.get.mockResolvedValue({ exists: false });
      await expect(
        service.addCustomerScan('missing-business', {
          customerId: 'NSP-user-2',
          userId: 'user-2',
        }),
      ).rejects.toThrow('Business not found');
      expect(mockDomainEventBus.publish).not.toHaveBeenCalled();
    });
  });
});
