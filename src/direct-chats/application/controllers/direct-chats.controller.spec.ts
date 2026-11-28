import { Test, TestingModule } from '@nestjs/testing';
import { DirectChatsController } from './direct-chats.controller';
import { DirectChatsService } from '../services/direct-chats.service';
import { FeatureFlagsService } from '../../../feature-flags/application/services/feature-flags.service';
import { FeatureFlag } from '../../../feature-flags/domain/enums/feature-flag.enum';
import { FeatureFlagGuard } from '../../../feature-flags/application/guards/feature-flag.guard';
import { DirectChat } from '../../interfaces/direct-chat.interface';
import { AuthGuard } from '../../../core/guards/auth.guard';
import { RolesGuard } from '../../../core/guards/roles.guard';

describe('DirectChatsController', () => {
  let controller: DirectChatsController;
  let directChatsService: jest.Mocked<DirectChatsService>;

  const mockDirectChatsService = {
    createChat: jest.fn(),
    getChatsForUser: jest.fn(),
    getPendingChatsForUser: jest.fn(),
    getChatById: jest.fn(),
    confirmChat: jest.fn(),
    deleteChat: jest.fn(),
  };

  const mockFeatureFlagsService = {
    getFlag: jest.fn(),
    isFeatureActive: jest.fn(),
    updateFlag: jest.fn(),
  };

  const mockChat = ({
    id: 'chat-1',
    creatorId: 'user-1',
    invitedUserId: 'user-2',
    creatorConfirmed: true,
    invitedConfirmed: false,
    status: 'pending',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const mockSettings = ({
    id: 'direct_chat_settings',
    isEnabled: true,
    updatedAt: new Date().toISOString(),
  });

  const mockRequest = {
    user: { uid: 'user-1' },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DirectChatsController],
      providers: [
        {
          provide: DirectChatsService,
          useValue: mockDirectChatsService,
        },
        {
          provide: FeatureFlagsService,
          useValue: mockFeatureFlagsService,
        },
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(FeatureFlagGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<DirectChatsController>(DirectChatsController);
    directChatsService = module.get(DirectChatsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getSettings', () => {
    it('should return current settings', async () => {
      mockFeatureFlagsService.getFlag.mockResolvedValue(mockSettings);

      const result = await controller.getSettings();

      expect(result).toBeDefined();
      expect(result.isEnabled).toBe(true);
      expect(mockFeatureFlagsService.getFlag).toHaveBeenCalledWith(FeatureFlag.DIRECT_CHAT);
    });
  });

  describe('updateSettings', () => {
    it('should update settings', async () => {
      const updatedSettings = {
        ...mockSettings,
        isEnabled: false,
        updatedBy: 'user-1',
      };
      mockFeatureFlagsService.updateFlag.mockResolvedValue(updatedSettings);

      const result = await controller.updateSettings(mockRequest, { isEnabled: false });

      expect(result.isEnabled).toBe(false);
      expect(mockFeatureFlagsService.updateFlag).toHaveBeenCalledWith(
        FeatureFlag.DIRECT_CHAT,
        false,
        'user-1',
      );
    });
  });

  describe('createChat', () => {
    it('should create a new direct chat', async () => {
      mockDirectChatsService.createChat.mockResolvedValue(mockChat);

      const result = await controller.createChat(mockRequest, { invitedUserId: 'user-2' });

      expect(result).toBeDefined();
      expect(result.id).toBe('chat-1');
      expect(mockDirectChatsService.createChat).toHaveBeenCalledWith('user-1', {
        invitedUserId: 'user-2',
      });
    });
  });

  describe('getChats', () => {
    it('should return all chats for the user', async () => {
      const mockChatsWithInfo = [
        {
          ...mockChat,
          otherParticipantName: 'User 2',
          otherParticipantProfilePictureUrl: 'https://example.com/pic.jpg',
        },
      ];
      mockDirectChatsService.getChatsForUser.mockResolvedValue(mockChatsWithInfo);

      const result = await controller.getChats(mockRequest);

      expect(result).toHaveLength(1);
      expect(mockDirectChatsService.getChatsForUser).toHaveBeenCalledWith('user-1');
    });
  });

  describe('getPendingChats', () => {
    it('should return pending chats for the user', async () => {
      const mockPendingChats = [
        {
          ...mockChat,
          otherParticipantName: 'User 1',
        },
      ];
      mockDirectChatsService.getPendingChatsForUser.mockResolvedValue(mockPendingChats);

      const result = await controller.getPendingChats(mockRequest);

      expect(result).toHaveLength(1);
      expect(mockDirectChatsService.getPendingChatsForUser).toHaveBeenCalledWith('user-1');
    });
  });

  describe('getChatById', () => {
    it('should return a specific chat', async () => {
      const mockChatWithInfo = {
        ...mockChat,
        otherParticipantName: 'User 2',
      };
      mockDirectChatsService.getChatById.mockResolvedValue(mockChatWithInfo);

      const result = await controller.getChatById(mockRequest, 'chat-1');

      expect(result).toBeDefined();
      expect(result.id).toBe('chat-1');
      expect(mockDirectChatsService.getChatById).toHaveBeenCalledWith('user-1', 'chat-1');
    });
  });

  describe('confirmChat', () => {
    it('should confirm a chat', async () => {
      const confirmedChat = ({
        ...mockChat,
        invitedConfirmed: true,
        status: 'active',
      });
      mockDirectChatsService.confirmChat.mockResolvedValue(confirmedChat);

      const result = await controller.confirmChat(mockRequest, 'chat-1');

      expect(result.invitedConfirmed).toBe(true);
      expect(result.status).toBe('active');
      expect(mockDirectChatsService.confirmChat).toHaveBeenCalledWith('user-1', 'chat-1');
    });
  });

  describe('deleteChat', () => {
    it('should delete a chat', async () => {
      mockDirectChatsService.deleteChat.mockResolvedValue(undefined);

      await controller.deleteChat(mockRequest, 'chat-1');

      expect(mockDirectChatsService.deleteChat).toHaveBeenCalledWith('user-1', 'chat-1');
    });
  });
});
