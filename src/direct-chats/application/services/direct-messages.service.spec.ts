import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { DirectMessagesService } from './direct-messages.service';
import { DirectMessage } from '../../interfaces/direct-message.interface';
import { DirectChatsService } from './direct-chats.service';
import { NotificationService } from '../../../notifications/application/services/notification.service';
import { FirebaseService } from '../../../firebase/firebase.service';
import { InMemoryFirestore } from '../../../firebase/testing/in-memory-firestore';
import { createFirebaseServiceMock } from '../../../firebase/testing/create-firebase-service-mock';

describe('DirectMessagesService', () => {
  let service: DirectMessagesService;
  let firestore: InMemoryFirestore;

  const mockDirectChatsService = {
    validateChatAccess: jest.fn(),
    updateLastMessage: jest.fn(),
  };

  const mockNotificationService = {
    notifyUser: jest.fn().mockResolvedValue(undefined),
  };

  const mockActiveChat = {
    id: 'chat-1',
    creatorId: 'user-1',
    invitedUserId: 'user-2',
    creatorConfirmed: true,
    invitedConfirmed: true,
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const mockPendingChat = {
    id: 'chat-2',
    creatorId: 'user-1',
    invitedUserId: 'user-2',
    creatorConfirmed: true,
    invitedConfirmed: false,
    status: 'pending',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const mockMessage: DirectMessage = {
    id: 'message-1',
    chatId: 'chat-1',
    senderId: 'user-1',
    senderName: 'Test User',
    content: 'Hello!',
    isEditable: false,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
  };

  const seedMessage = (message: DirectMessage): void => {
    const { id, ...data } = message;
    firestore.seedDoc(`direct_chats/${message.chatId}/messages/${id}`, data);
  };

  beforeEach(async () => {
    firestore = new InMemoryFirestore();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DirectMessagesService,
        { provide: FirebaseService, useValue: createFirebaseServiceMock(firestore) },
        { provide: DirectChatsService, useValue: mockDirectChatsService },
        { provide: NotificationService, useValue: mockNotificationService },
      ],
    }).compile();
    service = await module.resolve(DirectMessagesService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createMessage', () => {
    it('should create a new message in active chat and persist it in the subcollection', async () => {
      mockDirectChatsService.validateChatAccess.mockResolvedValue(mockActiveChat);
      mockDirectChatsService.updateLastMessage.mockResolvedValue(undefined);

      const result = await service.createMessage('user-1', 'Test User', 'chat-1', {
        content: 'Hello!',
      });

      expect(result.senderId).toBe('user-1');
      expect(result.senderName).toBe('Test User');
      expect(result.content).toBe('Hello!');
      expect(firestore.getDoc(`direct_chats/chat-1/messages/${result.id}`)).toMatchObject({
        senderId: 'user-1',
        content: 'Hello!',
      });
      expect(mockDirectChatsService.updateLastMessage).toHaveBeenCalled();
    });

    it('should throw BadRequestException when chat is pending', async () => {
      mockDirectChatsService.validateChatAccess.mockResolvedValue(mockPendingChat);

      await expect(
        service.createMessage('user-1', 'Test User', 'chat-2', { content: 'Hello!' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getMessages', () => {
    it('should return messages ordered by createdAt with isEditable flag and converted Timestamps', async () => {
      mockDirectChatsService.validateChatAccess.mockResolvedValue(mockActiveChat);
      firestore.seedDoc('direct_chats/chat-1/messages/message-2', {
        chatId: 'chat-1',
        senderId: 'user-2',
        senderName: 'Other User',
        content: 'Second',
        isEditable: false,
        createdAt: new Date('2026-01-01T12:00:00.000Z'),
        updatedAt: new Date('2026-01-01T12:00:00.000Z'),
      });
      firestore.seedDoc('direct_chats/chat-1/messages/message-1', {
        chatId: 'chat-1',
        senderId: 'user-1',
        senderName: 'Test User',
        content: 'First',
        isEditable: false,
        createdAt: new Date('2026-01-01T10:00:00.000Z'),
        updatedAt: new Date('2026-01-01T10:00:00.000Z'),
      });

      const result = await service.getMessages('user-1', 'chat-1');

      expect(result.map((message) => message.id)).toEqual(['message-1', 'message-2']);
      expect(result[0].isEditable).toBe(true);
      expect(result[0].createdAt).toBe('2026-01-01T10:00:00.000Z');
      expect(result[1].isEditable).toBe(false);
    });
  });

  describe('updateMessage', () => {
    it('should update own message and persist changes', async () => {
      mockDirectChatsService.validateChatAccess.mockResolvedValue(mockActiveChat);
      seedMessage(mockMessage);

      const result = await service.updateMessage('user-1', 'chat-1', 'message-1', {
        content: 'Updated content',
      });

      expect(result.content).toBe('Updated content');
      expect(result.editedAt).toBeDefined();
      expect(firestore.getDoc('direct_chats/chat-1/messages/message-1')).toMatchObject({
        content: 'Updated content',
        editedAt: expect.any(String),
      });
    });

    it('should throw NotFoundException when message not found', async () => {
      mockDirectChatsService.validateChatAccess.mockResolvedValue(mockActiveChat);

      await expect(
        service.updateMessage('user-1', 'chat-1', 'nonexistent', { content: 'Updated' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when trying to edit others message', async () => {
      mockDirectChatsService.validateChatAccess.mockResolvedValue(mockActiveChat);
      seedMessage(mockMessage);

      await expect(
        service.updateMessage('user-2', 'chat-1', 'message-1', { content: 'Updated' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('deleteMessage', () => {
    it('should delete own message from the subcollection', async () => {
      mockDirectChatsService.validateChatAccess.mockResolvedValue(mockActiveChat);
      seedMessage(mockMessage);

      await service.deleteMessage('user-1', 'chat-1', 'message-1');

      expect(firestore.getDoc('direct_chats/chat-1/messages/message-1')).toBeUndefined();
    });

    it('should throw ForbiddenException when trying to delete others message', async () => {
      mockDirectChatsService.validateChatAccess.mockResolvedValue(mockActiveChat);
      seedMessage(mockMessage);

      await expect(service.deleteMessage('user-2', 'chat-1', 'message-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('deleteAllMessagesByChatId', () => {
    it('should batch-delete all messages in the chat subcollection', async () => {
      seedMessage(mockMessage);
      seedMessage({ ...mockMessage, id: 'message-2', content: 'Second' });

      await service.deleteAllMessagesByChatId('chat-1');

      expect(firestore.getCollection('direct_chats/chat-1/messages')).toEqual({});
    });
  });

  describe('updateReaction', () => {
    it('should add a reaction to a message', async () => {
      mockDirectChatsService.validateChatAccess.mockResolvedValue(mockActiveChat);
      seedMessage(mockMessage);

      const result = await service.updateReaction('user-2', 'chat-1', 'message-1', {
        type: '👍',
      });

      expect(result.reactions).toContainEqual({ userId: 'user-2', type: '👍' });
      expect(firestore.getDoc('direct_chats/chat-1/messages/message-1')?.reactions).toEqual([
        { userId: 'user-2', type: '👍' },
      ]);
    });

    it('should remove existing reaction when same reaction is sent', async () => {
      mockDirectChatsService.validateChatAccess.mockResolvedValue(mockActiveChat);
      seedMessage({ ...mockMessage, reactions: [{ userId: 'user-2', type: '👍' }] });

      const result = await service.updateReaction('user-2', 'chat-1', 'message-1', {
        type: '👍',
      });

      expect(result.reactions).toHaveLength(0);
    });

    it('should replace existing reaction with new one', async () => {
      mockDirectChatsService.validateChatAccess.mockResolvedValue(mockActiveChat);
      seedMessage({ ...mockMessage, reactions: [{ userId: 'user-2', type: '👍' }] });

      const result = await service.updateReaction('user-2', 'chat-1', 'message-1', {
        type: '❤️',
      });

      expect(result.reactions).toEqual([{ userId: 'user-2', type: '❤️' }]);
    });
  });
});
