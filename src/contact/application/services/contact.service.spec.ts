import { Test, TestingModule } from '@nestjs/testing';
import { ContactService } from './contact.service';
import { UsersService } from '../../../users/users.service';
import { ContactRequest, ContactRequestType } from '../../interfaces/contact-request.interface';
import { ContactMessage } from '../../interfaces/contact-message.interface';
import { UnauthorizedException } from '@nestjs/common';
import { FirebaseService } from '../../../firebase/firebase.service';
import { InMemoryFirestore } from '../../../firebase/testing/in-memory-firestore';
import { UserType } from '../../../users/enums/user-type.enum';
import { NotificationService } from '../../../notifications/application/services/notification.service';

describe('ContactService', () => {
  let service: ContactService;
  let mockDoc: {
    get: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let mockCollection: {
    doc: jest.Mock;
    add: jest.Mock;
    get: jest.Mock;
    where: jest.Mock;
  };
  let mockFirestore: { collection: jest.Mock };
  let mockFirebaseService: { getFirestore: jest.Mock };

  const mockUsersService = {
    getById: jest.fn(),
    update: jest.fn(),
    updateBusinessUser: jest.fn(),
    getUserProfile: jest.fn(),
    getBusinessUser: jest.fn(),
  };

  const mockNotificationService = {
    notifyUser: jest.fn().mockResolvedValue(undefined),
    notifyBusinessUser: jest.fn().mockResolvedValue(undefined),
  };

  const contactRequestToFirestoreData = (request: ContactRequest): Record<string, unknown> => {
    const { id, ...data } = request;
    return data;
  };

  type ContactRequestMockInput = Omit<Partial<ContactRequest>, 'messages'> & {
    messages?: Array<Partial<ContactMessage>>;
  };

  const createMockContactRequest = (overrides: ContactRequestMockInput = {}): ContactRequest => {
    const { messages: overrideMessages, userId, ...rest } = overrides;
    return {
      id: 'fixed-id-123',
      type: ContactRequestType.GENERAL,
      userId: 'userId' in overrides ? userId : 'user123',
      messages: (overrideMessages ?? []).map(message => ({
        userId: 'user123',
        message: 'Test message',
        isAdminResponse: false,
        createdAt: new Date().toISOString(),
        ...message,
      })),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      responded: false,
      isProcessed: false,
      ...rest,
    };
  };

  const configureFindById = (request: ContactRequestMockInput | null): void => {
    const fullRequest = request ? createMockContactRequest(request) : null;
    mockDoc.get.mockResolvedValue({
      exists: fullRequest !== null,
      id: fullRequest?.id ?? 'unknown',
      data: () => (fullRequest ? contactRequestToFirestoreData(fullRequest) : undefined),
    });
  };

  beforeEach(async () => {
    mockDoc = {
      get: jest.fn(),
      update: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    mockCollection = {
      doc: jest.fn().mockReturnValue(mockDoc),
      add: jest.fn().mockResolvedValue({ id: 'fixed-id-123' }),
      get: jest.fn().mockResolvedValue({ docs: [] }),
      where: jest.fn().mockReturnThis(),
    };
    mockFirestore = {
      collection: jest.fn().mockReturnValue(mockCollection),
    };
    mockFirebaseService = {
      getFirestore: jest.fn().mockReturnValue(mockFirestore),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContactService,
        { provide: UsersService, useValue: mockUsersService },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: FirebaseService, useValue: mockFirebaseService },
      ],
    }).compile();
    service = module.get<ContactService>(ContactService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createContactRequest', () => {
    const mockData = {
      userId: 'user123',
      message: 'Test message',
    };

    const mockUser = {
      id: 'user123',
      contactRequestIds: [],
      userType: UserType.USER,
    };

    it('should create a new contact request and update user', async () => {
      mockUsersService.getById.mockResolvedValue(mockUser);
      const result = await service.createContactRequest(mockData, ContactRequestType.GENERAL);
      expect(result).toBeDefined();
      expect(result.type).toBe(ContactRequestType.GENERAL);
      expect(result.userId).toBe(mockData.userId);
      expect(mockCollection.add).toHaveBeenCalled();
      expect(mockUsersService.update).toHaveBeenCalledWith(mockData.userId, {
        contactRequestIds: ['fixed-id-123'],
      });
    });
  });

  describe('getById', () => {
    const mockUserId = 'user123';
    const mockRequestId = 'fixed-id-123';
    const mockContactRequest = ({
      id: mockRequestId,
      type: ContactRequestType.GENERAL,
      userId: mockUserId,
      messages: [
        ({
          message: 'Test message',
          userId: mockUserId,
          isAdminResponse: false,
        }),
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      responded: false,
      isProcessed: false,
    });

    it('should return contact request for super admin', async () => {
      configureFindById(mockContactRequest);
      mockUsersService.getById.mockResolvedValue({
        id: 'admin123',
        userType: UserType.SUPER_ADMIN,
      });
      const result = await service.getById(mockRequestId, 'admin123');
      expect(result).toBeDefined();
      expect(result?.id).toBe(mockContactRequest.id);
    });

    it('should return contact request for owner', async () => {
      configureFindById(mockContactRequest);
      mockUsersService.getById.mockResolvedValue({
        id: mockUserId,
        contactRequestIds: [mockRequestId],
      });
      const result = await service.getById(mockRequestId, mockUserId);
      expect(result).toBeDefined();
      expect(result?.id).toBe(mockContactRequest.id);
    });

    it('should return null for unauthorized user', async () => {
      configureFindById(mockContactRequest);
      mockUsersService.getById.mockResolvedValue({
        id: 'other123',
        contactRequestIds: [],
      });
      const result = await service.getById(mockRequestId, 'other123');
      expect(result).toBeNull();
    });
  });

  describe('addMessage', () => {
    const mockUserId = 'user123';
    const mockRequestId = 'request123';
    const mockMessage = 'New message';
    const mockContactRequest = ({
      type: ContactRequestType.GENERAL,
      userId: mockUserId,
      messages: [
        ({
          message: 'Old message',
          userId: mockUserId,
          isAdminResponse: false,
        }),
      ],
    });

    it('should add message for authorized user', async () => {
      configureFindById(mockContactRequest);
      mockUsersService.getById.mockResolvedValue({
        id: mockUserId,
        contactRequestIds: [mockRequestId],
      });
      const result = await service.addMessage(mockRequestId, mockUserId, { message: mockMessage });
      expect(result).toBeDefined();
      expect(result.messages.length).toBe(2);
      expect(result.messages[1].message).toBe(mockMessage);
      expect(mockDoc.update).toHaveBeenCalled();
    });

    it('should throw UnauthorizedException for unauthorized user', async () => {
      configureFindById(null);
      await expect(
        service.addMessage(mockRequestId, mockUserId, { message: mockMessage }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('addAdminResponse', () => {
    const mockRequestId = 'request123';
    const mockAdminId = 'admin123';
    const mockUserId = 'user123';
    const mockContactRequest = ({
      type: ContactRequestType.GENERAL,
      userId: mockUserId,
      messages: [
        ({
          message: 'User message',
          userId: mockUserId,
          isAdminResponse: false,
        }),
      ],
    });

    const mockUserProfile = {
      notificationPreferences: {
        contactRequestResponses: true,
      },
    };

    it('should add admin response and notify user via NotificationService', async () => {
      configureFindById(mockContactRequest);
      const result = await service.addAdminResponse(mockRequestId, {
        userId: mockAdminId,
        message: 'Admin response',
      });
      expect(result).toBeDefined();
      expect(result.responded).toBe(true);
      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        mockUserId,
        'contactRequestResponses',
        {
          title: 'Antwort auf deine Anfrage',
          body: 'Du hast eine Antwort auf deine Allgemeine Anfrage erhalten',
          data: {
            type: 'CONTACT_REQUEST_RESPONSE',
            contactRequestId: result.id,
            requestType: ContactRequestType.GENERAL.toString(),
          },
        },
      );
    });

    it('should not send notification if contact request was already responded', async () => {
      const jsonData = mockContactRequest;
      const alreadyRespondedRequest = {
        ...jsonData,
        messages: mockContactRequest.messages,
        responded: true,
      };
      configureFindById(alreadyRespondedRequest);
      const result = await service.addAdminResponse(mockRequestId, {
        userId: mockAdminId,
        message: 'Second admin response',
      });
      expect(result).toBeDefined();
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });

    it('should not send notification if contact request has no userId', async () => {
      const requestWithoutUserId = {
        type: ContactRequestType.GENERAL,
        userId: undefined,
        messages: [
          {
            message: 'User message',
            userId: undefined,
            isAdminResponse: false,
          },
        ],
      };
      configureFindById(requestWithoutUserId);
      const result = await service.addAdminResponse(mockRequestId, {
        userId: mockAdminId,
        message: 'Admin response',
      });
      expect(result).toBeDefined();
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });
  });

  describe('addMessage with admin response', () => {
    const mockRequestId = 'request123';
    const mockAdminId = 'admin123';
    const mockUserId = 'user123';
    const mockContactRequest = {
      type: ContactRequestType.FEEDBACK,
      userId: mockUserId,
      messages: [
        {
          message: 'User message',
          userId: mockUserId,
          isAdminResponse: false,
        },
      ],
    };

    const mockAdminUser = {
      id: mockAdminId,
      userType: UserType.SUPER_ADMIN,
      contactRequestIds: [mockRequestId],
    };

    it('should add admin message and notify user when admin responds', async () => {
      configureFindById(mockContactRequest);
      mockUsersService.getById.mockResolvedValue(mockAdminUser);
      const result = await service.addMessage(mockRequestId, mockAdminId, {
        message: 'Admin response',
      });
      expect(result).toBeDefined();
      expect(result.responded).toBe(true);
      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        mockUserId,
        'contactRequestResponses',
        {
          title: 'Antwort auf deine Anfrage',
          body: 'Du hast eine Antwort auf deine Feedback Anfrage erhalten',
          data: {
            type: 'CONTACT_REQUEST_RESPONSE',
            contactRequestId: result.id,
            requestType: ContactRequestType.FEEDBACK.toString(),
          },
        },
      );
    });

    it('should add user message but not send notification when user responds', async () => {
      const mockRegularUser = {
        id: mockUserId,
        userType: UserType.USER,
        contactRequestIds: [mockRequestId],
      };
      configureFindById(mockContactRequest);
      mockUsersService.getById.mockResolvedValue(mockRegularUser);
      const result = await service.addMessage(mockRequestId, mockUserId, {
        message: 'User follow-up',
      });
      expect(result).toBeDefined();
      expect(result.responded).toBe(false);
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });
  });

  describe('Business Contact Request Response Notifications', () => {
    const mockRequestId = 'request123';
    const mockAdminId = 'admin123';
    const mockBusinessUserId = 'business-user-123';
    const mockBusinessId = 'business123';

    const mockBusinessClaimRequest = {
      type: ContactRequestType.BUSINESS_CLAIM,
      userId: mockBusinessUserId,
      businessId: mockBusinessId,
      messages: [
        {
          message: 'Business claim request',
          userId: mockBusinessUserId,
          isAdminResponse: false,
        },
      ],
    };

    const mockBusinessRequest = {
      type: ContactRequestType.BUSINESS_REQUEST,
      userId: mockBusinessUserId,
      businessId: mockBusinessId,
      messages: [
        {
          message: 'Business request',
          userId: mockBusinessUserId,
          isAdminResponse: false,
        },
      ],
    };

    const mockBusinessUser = {
      id: mockBusinessUserId,
      email: 'business@example.com',
      businessIds: [mockBusinessId],
      createdAt: '2024-01-01',
      updatedAt: '2024-01-01',
      isDeleted: false,
      needsReview: false,
    };

    it('should notify business user for BUSINESS_CLAIM', async () => {
      configureFindById(mockBusinessClaimRequest);
      mockUsersService.getBusinessUser.mockResolvedValue(mockBusinessUser);
      const result = await service.addAdminResponse(mockRequestId, {
        userId: mockAdminId,
        message: 'Admin response',
      });
      expect(result).toBeDefined();
      expect(result.responded).toBe(true);
      expect(mockUsersService.getBusinessUser).toHaveBeenCalledWith(mockBusinessUserId);
      expect(mockNotificationService.notifyBusinessUser).toHaveBeenCalledWith(
        mockBusinessUserId,
        'businessContactRequestResponses',
        {
          title: 'Antwort auf deine Business-Anfrage',
          body: 'Du hast eine Antwort auf deine Geschäftsinhaber-Anfrage Anfrage erhalten',
          data: {
            type: 'BUSINESS_CONTACT_REQUEST_RESPONSE',
            contactRequestId: result.id,
            requestType: ContactRequestType.BUSINESS_CLAIM.toString(),
            businessId: mockBusinessId,
          },
        },
      );
    });

    it('should notify business user for BUSINESS_REQUEST', async () => {
      configureFindById(mockBusinessRequest);
      mockUsersService.getBusinessUser.mockResolvedValue(mockBusinessUser);
      const result = await service.addAdminResponse(mockRequestId, {
        userId: mockAdminId,
        message: 'Admin response',
      });
      expect(result).toBeDefined();
      expect(result.responded).toBe(true);
      expect(mockNotificationService.notifyBusinessUser).toHaveBeenCalledWith(
        mockBusinessUserId,
        'businessContactRequestResponses',
        {
          title: 'Antwort auf deine Business-Anfrage',
          body: 'Du hast eine Antwort auf deine Geschäftsanfrage Anfrage erhalten',
          data: {
            type: 'BUSINESS_CONTACT_REQUEST_RESPONSE',
            contactRequestId: result.id,
            requestType: ContactRequestType.BUSINESS_REQUEST.toString(),
            businessId: mockBusinessId,
          },
        },
      );
    });

    it('should notify regular user for GENERAL/FEEDBACK requests without checking businessUser', async () => {
      const mockNormalUserId = 'normal-user-123';
      const mockGeneralRequest = {
        type: ContactRequestType.GENERAL,
        userId: mockNormalUserId,
        messages: [
          {
            message: 'General request',
            userId: mockNormalUserId,
            isAdminResponse: false,
          },
        ],
      };
      configureFindById(mockGeneralRequest);
      const result = await service.addAdminResponse(mockRequestId, {
        userId: mockAdminId,
        message: 'Admin response',
      });
      expect(result).toBeDefined();
      expect(mockNotificationService.notifyBusinessUser).not.toHaveBeenCalled();
      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        mockNormalUserId,
        'contactRequestResponses',
        {
          title: 'Antwort auf deine Anfrage',
          body: 'Du hast eine Antwort auf deine Allgemeine Anfrage erhalten',
          data: {
            type: 'CONTACT_REQUEST_RESPONSE',
            contactRequestId: result.id,
            requestType: ContactRequestType.GENERAL.toString(),
          },
        },
      );
    });
  });

  describe('getOpenRequestsCount', () => {
    it('should count unanswered requests including legacy documents without responded field', async () => {
      const db = new InMemoryFirestore();
      db.seed('contact_requests', {
        'req-open-explicit': { responded: false, isProcessed: false },
        'req-open-legacy': { isProcessed: false },
        'req-open-processed': { responded: false, isProcessed: true },
        'req-answered': { responded: true, isProcessed: false },
      });
      mockFirebaseService.getFirestore.mockReturnValue(db.asFirestore());
      const result = await service.getOpenRequestsCount();
      expect(result).toBe(3);
    });

    it('should return 0 when all requests are answered or collection is empty', async () => {
      const db = new InMemoryFirestore();
      mockFirebaseService.getFirestore.mockReturnValue(db.asFirestore());
      expect(await service.getOpenRequestsCount()).toBe(0);
      db.seed('contact_requests', {
        'req-1': { responded: true },
      });
      expect(await service.getOpenRequestsCount()).toBe(0);
    });

    it('should propagate Firestore errors from getOpenRequestsCount', async () => {
      const db = new InMemoryFirestore();
      db.failNext(new Error('contact count failed'));
      mockFirebaseService.getFirestore.mockReturnValue(db.asFirestore());
      await expect(service.getOpenRequestsCount()).rejects.toThrow('contact count failed');
    });
  });
});
