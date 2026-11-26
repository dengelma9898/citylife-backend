import { Test, TestingModule } from '@nestjs/testing';
import { Message } from 'firebase-admin/messaging';
import { UsersService } from '../../../users/users.service';
import {
  DEFAULT_BUSINESS_NOTIFICATION_PREFERENCES,
  DEFAULT_USER_NOTIFICATION_PREFERENCES,
  NotificationService,
} from './notification.service';
import {
  FcmToken,
  NotificationPreferences,
  UserProfile,
} from '../../../users/interfaces/user-profile.interface';
import { BusinessUser } from '../../../users/interfaces/business-user.interface';
import { UserType } from '../../../users/enums/user-type.enum';
import { NotificationPayload } from '../../domain/interfaces/notification-payload.interface';
import { FCM_CLIENT, FcmClient } from '../../infrastructure/fcm/fcm-client.interface';

class InMemoryFcmClient implements FcmClient {
  public readonly sentMessages: Message[] = [];
  public handler: (message: Message) => Promise<string> = async () => 'msg-id';

  async send(message: Message): Promise<string> {
    this.sentMessages.push(message);
    return this.handler(message);
  }
}

describe('NotificationService', () => {
  let service: NotificationService;
  let fcmClient: InMemoryFcmClient;
  let usersService: jest.Mocked<
    Pick<
      UsersService,
      | 'getUserProfile'
      | 'getBusinessUser'
      | 'getAllUserProfilesWithIds'
      | 'getAllBusinessUsers'
      | 'removeFcmToken'
    >
  >;

  const payload: NotificationPayload = {
    title: 'Test Titel',
    body: 'Test Body',
    data: { type: 'TEST' },
  };

  const createToken = (id: string, token = `token-${id}`): FcmToken => ({
    token,
    deviceId: id,
    platform: 'android',
    createdAt: '2026-01-01T00:00:00.000Z',
    lastUsedAt: '2026-01-01T00:00:00.000Z',
  });

  const createUserProfile = (overrides: Partial<UserProfile> = {}): UserProfile => ({
    email: 'user@example.com',
    userType: UserType.USER,
    managementId: 'mgmt-1',
    businessHistory: [],
    fcmTokens: [createToken('dev-1')],
    ...overrides,
  });

  const createBusinessUser = (overrides: Partial<BusinessUser> = {}): BusinessUser => ({
    id: 'biz-user-1',
    email: 'biz@example.com',
    businessIds: ['biz-1'],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    isDeleted: false,
    needsReview: false,
    fcmTokens: [createToken('biz-dev-1')],
    ...overrides,
  });

  beforeEach(async () => {
    fcmClient = new InMemoryFcmClient();
    usersService = {
      getUserProfile: jest.fn(),
      getBusinessUser: jest.fn(),
      getAllUserProfilesWithIds: jest.fn(),
      getAllBusinessUsers: jest.fn(),
      removeFcmToken: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationService,
        { provide: UsersService, useValue: usersService },
        { provide: FCM_CLIENT, useValue: fcmClient },
      ],
    }).compile();

    service = module.get<NotificationService>(NotificationService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('canonical preference defaults', () => {
    it('preserves opt-out defaults for newEvents, eventUpdates, and contactRequestResponses', () => {
      expect(DEFAULT_USER_NOTIFICATION_PREFERENCES.newEvents).toBe(true);
      expect(DEFAULT_USER_NOTIFICATION_PREFERENCES.eventUpdates).toBe(true);
      expect(DEFAULT_USER_NOTIFICATION_PREFERENCES.contactRequestResponses).toBe(true);
    });

    it('preserves opt-in defaults for all other user and business preferences', () => {
      const optInUserKeys: Array<keyof NotificationPreferences> = [
        'directMessages',
        'newBusinesses',
        'directChatRequests',
        'newJobOffers',
        'newNews',
        'newSurveys',
        'newKidsSpots',
        'easterEggHuntWinner',
      ];
      for (const key of optInUserKeys) {
        expect(DEFAULT_USER_NOTIFICATION_PREFERENCES[key]).toBe(false);
      }
      expect(DEFAULT_BUSINESS_NOTIFICATION_PREFERENCES.businessActivated).toBe(false);
      expect(DEFAULT_BUSINESS_NOTIFICATION_PREFERENCES.businessContactRequestResponses).toBe(false);
    });
  });

  describe('notifyUser', () => {
    it('skips when user profile is not found', async () => {
      usersService.getUserProfile.mockResolvedValue(null);

      await service.notifyUser('user-1', 'contactRequestResponses', payload);

      expect(fcmClient.sentMessages).toHaveLength(0);
    });

    it('uses canonical default (true) when preference is undefined for opt-out key', async () => {
      usersService.getUserProfile.mockResolvedValue(
        createUserProfile({ notificationPreferences: undefined }),
      );

      await service.notifyUser('user-1', 'contactRequestResponses', payload);

      expect(fcmClient.sentMessages).toHaveLength(1);
      expect(fcmClient.sentMessages[0]).toEqual(
        expect.objectContaining({
          token: 'token-dev-1',
          notification: { title: 'Test Titel', body: 'Test Body' },
          data: { type: 'TEST' },
        }),
      );
    });

    it('uses canonical default (false) when preference is undefined for opt-in key', async () => {
      usersService.getUserProfile.mockResolvedValue(
        createUserProfile({ notificationPreferences: undefined }),
      );

      await service.notifyUser('user-1', 'directMessages', payload);

      expect(fcmClient.sentMessages).toHaveLength(0);
    });

    it('respects explicit false even for opt-out preference', async () => {
      usersService.getUserProfile.mockResolvedValue(
        createUserProfile({ notificationPreferences: { contactRequestResponses: false } }),
      );

      await service.notifyUser('user-1', 'contactRequestResponses', payload);

      expect(fcmClient.sentMessages).toHaveLength(0);
    });

    it('skips sending when user has no FCM tokens', async () => {
      usersService.getUserProfile.mockResolvedValue(
        createUserProfile({
          fcmTokens: [],
          notificationPreferences: { directMessages: true },
        }),
      );

      await service.notifyUser('user-1', 'directMessages', payload);

      expect(fcmClient.sentMessages).toHaveLength(0);
      expect(usersService.removeFcmToken).not.toHaveBeenCalled();
    });

    it('sends to all tokens of a user', async () => {
      usersService.getUserProfile.mockResolvedValue(
        createUserProfile({
          fcmTokens: [createToken('dev-1'), createToken('dev-2'), createToken('dev-3')],
          notificationPreferences: { directMessages: true },
        }),
      );

      await service.notifyUser('user-1', 'directMessages', payload);

      expect(fcmClient.sentMessages).toHaveLength(3);
      expect(usersService.removeFcmToken).not.toHaveBeenCalled();
    });

    it('removes tokens that fail with invalid-registration-token', async () => {
      usersService.getUserProfile.mockResolvedValue(
        createUserProfile({
          fcmTokens: [createToken('dev-1'), createToken('dev-2')],
          notificationPreferences: { directMessages: true },
        }),
      );
      fcmClient.handler = async (message: Message) => {
        if ('token' in message && message.token === 'token-dev-2') {
          const error = new Error('Invalid token') as Error & { code?: string };
          error.code = 'messaging/invalid-registration-token';
          throw error;
        }
        return 'ok';
      };

      await service.notifyUser('user-1', 'directMessages', payload);

      expect(usersService.removeFcmToken).toHaveBeenCalledWith('user-1', 'dev-2');
      expect(usersService.removeFcmToken).not.toHaveBeenCalledWith('user-1', 'dev-1');
    });

    it('removes tokens that fail with registration-token-not-registered', async () => {
      usersService.getUserProfile.mockResolvedValue(
        createUserProfile({
          fcmTokens: [createToken('dev-2', 'stale-token')],
          notificationPreferences: { directMessages: true },
        }),
      );
      fcmClient.handler = async () => {
        const error = new Error('Not registered') as Error & { code?: string };
        error.code = 'messaging/registration-token-not-registered';
        throw error;
      };

      await service.notifyUser('user-1', 'directMessages', payload);

      expect(usersService.removeFcmToken).toHaveBeenCalledWith('user-1', 'dev-2');
    });

    it('does not remove tokens for unrelated FCM errors', async () => {
      usersService.getUserProfile.mockResolvedValue(
        createUserProfile({
          notificationPreferences: { directMessages: true },
        }),
      );
      fcmClient.handler = async () => {
        const error = new Error('Quota exceeded') as Error & { code?: string };
        error.code = 'messaging/quota-exceeded';
        throw error;
      };

      await service.notifyUser('user-1', 'directMessages', payload);

      expect(usersService.removeFcmToken).not.toHaveBeenCalled();
    });

    it('continues removing other invalid tokens when one removal fails', async () => {
      usersService.getUserProfile.mockResolvedValue(
        createUserProfile({
          fcmTokens: [createToken('dev-1'), createToken('dev-2')],
          notificationPreferences: { directMessages: true },
        }),
      );
      fcmClient.handler = async () => {
        const error = new Error('Invalid token') as Error & { code?: string };
        error.code = 'messaging/invalid-registration-token';
        throw error;
      };
      usersService.removeFcmToken.mockImplementation(async (_userId: string, deviceId: string) => {
        if (deviceId === 'dev-1') {
          throw new Error('db failure');
        }
      });

      await service.notifyUser('user-1', 'directMessages', payload);

      expect(usersService.removeFcmToken).toHaveBeenCalledWith('user-1', 'dev-1');
      expect(usersService.removeFcmToken).toHaveBeenCalledWith('user-1', 'dev-2');
    });

    it('never throws when getUserProfile rejects', async () => {
      usersService.getUserProfile.mockRejectedValue(new Error('db error'));

      await expect(
        service.notifyUser('user-1', 'directMessages', payload),
      ).resolves.toBeUndefined();
      expect(fcmClient.sentMessages).toHaveLength(0);
    });

    it('caps concurrent FCM sends per user at 25', async () => {
      const tokens = Array.from({ length: 60 }, (_, i) => createToken(`dev-${i}`));
      usersService.getUserProfile.mockResolvedValue(
        createUserProfile({
          fcmTokens: tokens,
          notificationPreferences: { directMessages: true },
        }),
      );

      let activeCount = 0;
      let maxActive = 0;
      fcmClient.handler = async () => {
        activeCount++;
        maxActive = Math.max(maxActive, activeCount);
        await new Promise(resolve => setTimeout(resolve, 2));
        activeCount--;
        return 'ok';
      };

      await service.notifyUser('user-1', 'directMessages', payload);

      expect(fcmClient.sentMessages).toHaveLength(60);
      expect(maxActive).toBeLessThanOrEqual(25);
    });
  });

  describe('notifyBusinessUser', () => {
    it('skips when business user is not found or preference is disabled', async () => {
      usersService.getBusinessUser.mockResolvedValueOnce(null);
      await service.notifyBusinessUser('biz-1', 'businessContactRequestResponses', payload);

      usersService.getBusinessUser.mockResolvedValueOnce(
        createBusinessUser({ notificationPreferences: undefined }),
      );
      await service.notifyBusinessUser('biz-1', 'businessContactRequestResponses', payload);

      expect(fcmClient.sentMessages).toHaveLength(0);
    });

    it('delivers to embedded tokens when preference is enabled', async () => {
      usersService.getBusinessUser.mockResolvedValue(
        createBusinessUser({
          notificationPreferences: { businessContactRequestResponses: true },
        }),
      );

      await service.notifyBusinessUser('biz-user-1', 'businessContactRequestResponses', payload);

      expect(fcmClient.sentMessages).toHaveLength(1);
      expect(fcmClient.sentMessages[0]).toEqual(
        expect.objectContaining({ token: 'token-biz-dev-1' }),
      );
    });

    it('never throws when getBusinessUser rejects', async () => {
      usersService.getBusinessUser.mockRejectedValue(new Error('db error'));

      await expect(
        service.notifyBusinessUser('biz-1', 'businessContactRequestResponses', payload),
      ).resolves.toBeUndefined();
    });
  });

  describe('broadcastToUsers', () => {
    it('filters by preference and delivers in a single pass without re-fetching profiles', async () => {
      usersService.getAllUserProfilesWithIds.mockResolvedValue([
        {
          id: 'u1',
          profile: createUserProfile({
            fcmTokens: [createToken('d1')],
            notificationPreferences: { newKidsSpots: true },
          }),
        },
        {
          id: 'u2',
          profile: createUserProfile({
            fcmTokens: [createToken('d2')],
            notificationPreferences: { newKidsSpots: false },
          }),
        },
        {
          id: 'u3',
          profile: createUserProfile({
            fcmTokens: [createToken('d3')],
            notificationPreferences: undefined,
          }),
        },
      ]);

      await service.broadcastToUsers('newKidsSpots', payload);

      expect(fcmClient.sentMessages).toHaveLength(1);
      expect(fcmClient.sentMessages[0]).toEqual(expect.objectContaining({ token: 'token-d1' }));
      expect(usersService.getUserProfile).not.toHaveBeenCalled();
    });

    it('applies optional audience filter predicate alongside preference check', async () => {
      usersService.getAllUserProfilesWithIds.mockResolvedValue([
        {
          id: 'u1',
          profile: createUserProfile({
            fcmTokens: [createToken('d1')],
            favoriteEventIds: ['evt-1'],
          }),
        },
        {
          id: 'u2',
          profile: createUserProfile({
            fcmTokens: [createToken('d2')],
            favoriteEventIds: ['evt-2'],
          }),
        },
        {
          id: 'u3',
          profile: createUserProfile({
            fcmTokens: [createToken('d3')],
            favoriteEventIds: ['evt-1'],
            notificationPreferences: { eventUpdates: false },
          }),
        },
      ]);

      await service.broadcastToUsers('eventUpdates', payload, ({ profile }) =>
        (profile.favoriteEventIds || []).includes('evt-1'),
      );

      expect(fcmClient.sentMessages).toHaveLength(1);
      expect(fcmClient.sentMessages[0]).toEqual(expect.objectContaining({ token: 'token-d1' }));
    });

    it('caps concurrent recipient fan-out at 15', async () => {
      const users = Array.from({ length: 40 }, (_, index) => ({
        id: `user-${index}`,
        profile: createUserProfile({
          fcmTokens: [createToken(`dev-${index}`)],
          notificationPreferences: { newEvents: true },
        }),
      }));
      usersService.getAllUserProfilesWithIds.mockResolvedValue(users);

      let activeCount = 0;
      let maxActive = 0;
      fcmClient.handler = async () => {
        activeCount++;
        maxActive = Math.max(maxActive, activeCount);
        await new Promise(resolve => setTimeout(resolve, 2));
        activeCount--;
        return 'ok';
      };

      await service.broadcastToUsers('newEvents', payload);

      expect(fcmClient.sentMessages).toHaveLength(40);
      expect(maxActive).toBeLessThanOrEqual(15);
    });

    it('never throws when getAllUserProfilesWithIds fails or returns invalid data', async () => {
      usersService.getAllUserProfilesWithIds.mockResolvedValue(null as unknown as []);
      await expect(service.broadcastToUsers('newEvents', payload)).resolves.toBeUndefined();

      usersService.getAllUserProfilesWithIds.mockRejectedValue(new Error('db error'));
      await expect(service.broadcastToUsers('newEvents', payload)).resolves.toBeUndefined();
      expect(fcmClient.sentMessages).toHaveLength(0);
    });
  });

  describe('broadcastToBusinessUsers', () => {
    it('filters by predicate and business preference without re-fetching', async () => {
      usersService.getAllBusinessUsers.mockResolvedValue([
        createBusinessUser({
          id: 'b1',
          businessIds: ['biz-1'],
          fcmTokens: [createToken('bd1')],
          notificationPreferences: { businessActivated: true },
        }),
        createBusinessUser({
          id: 'b2',
          businessIds: ['biz-2'],
          fcmTokens: [createToken('bd2')],
          notificationPreferences: { businessActivated: true },
        }),
        createBusinessUser({
          id: 'b3',
          businessIds: ['biz-1'],
          fcmTokens: [createToken('bd3')],
          notificationPreferences: { businessActivated: false },
        }),
      ]);

      await service.broadcastToBusinessUsers('businessActivated', payload, user =>
        Boolean(user.businessIds && user.businessIds.includes('biz-1')),
      );

      expect(fcmClient.sentMessages).toHaveLength(1);
      expect(fcmClient.sentMessages[0]).toEqual(expect.objectContaining({ token: 'token-bd1' }));
      expect(usersService.getBusinessUser).not.toHaveBeenCalled();
    });

    it('never throws when getAllBusinessUsers fails', async () => {
      usersService.getAllBusinessUsers.mockRejectedValue(new Error('db error'));

      await expect(
        service.broadcastToBusinessUsers('businessActivated', payload),
      ).resolves.toBeUndefined();
      expect(fcmClient.sentMessages).toHaveLength(0);
    });
  });
});
