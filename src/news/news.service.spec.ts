import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { NewsService } from './news.service';
import { UsersService } from '../users/users.service';
import { FirebaseService } from '../firebase/firebase.service';
import { FirebaseStorageService } from '../firebase/firebase-storage.service';
import { NotificationService } from '../notifications/application/services/notification.service';
import { TextNewsItem, ImageNewsItem, PollNewsItem } from './interfaces/news-item.interface';
import { CreateTextNewsDto } from './dto/create-text-news.dto';
import { CreateImageNewsDto } from './dto/create-image-news.dto';
import { CreatePollNewsDto } from './dto/create-poll-news.dto';
import { CreateReactionDto } from './dto/create-reaction.dto';
import { VotePollDto } from './dto/vote-poll.dto';
import { InMemoryFirestore } from '../firebase/testing/in-memory-firestore';
import { createFirebaseServiceMock } from '../firebase/testing/create-firebase-service-mock';

describe('NewsService', () => {
  let service: NewsService;
  let firestore: InMemoryFirestore;

  const mockUsersService = {
    getUserProfilesByIds: jest.fn().mockResolvedValue(new Map()),
  };

  const mockFirebaseStorageService = {
    deleteFile: jest.fn().mockResolvedValue(undefined),
  };

  const mockNotificationService = {
    broadcastToUsers: jest.fn().mockResolvedValue(undefined),
  };

  const mockTextNewsItem: TextNewsItem = {
    id: 'news1',
    type: 'text',
    content: 'Test News Content',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    createdBy: 'user1',
    authorName: 'Test User',
    authorImageUrl: 'https://example.com/avatar.jpg',
    reactions: [],
    views: 0,
  };

  const mockImageNewsItem: ImageNewsItem = {
    id: 'news2',
    type: 'image',
    content: 'Test Image News',
    imageUrls: ['https://example.com/image1.jpg'],
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    createdBy: 'user1',
    authorName: 'Test User',
    authorImageUrl: 'https://example.com/avatar.jpg',
    reactions: [],
    views: 0,
  };

  const mockPollNewsItem: PollNewsItem = {
    id: 'news3',
    type: 'poll',
    question: 'Test Question?',
    options: [
      { id: 'opt1', text: 'Option 1', voters: [] },
      { id: 'opt2', text: 'Option 2', voters: [] },
    ],
    allowMultipleAnswers: false,
    votes: 0,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    createdBy: 'user1',
    authorName: 'Test User',
    authorImageUrl: 'https://example.com/avatar.jpg',
    reactions: [],
    views: 0,
  };

  const seedNewsItem = (item: TextNewsItem | ImageNewsItem | PollNewsItem): void => {
    const { id, ...data } = item;
    firestore.seedDoc(`news/${id}`, data as unknown as Record<string, unknown>);
  };

  beforeEach(async () => {
    firestore = new InMemoryFirestore();
    mockUsersService.getUserProfilesByIds.mockResolvedValue(new Map());
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NewsService,
        { provide: UsersService, useValue: mockUsersService },
        { provide: FirebaseService, useValue: createFirebaseServiceMock(firestore) },
        { provide: FirebaseStorageService, useValue: mockFirebaseStorageService },
        { provide: NotificationService, useValue: mockNotificationService },
      ],
    }).compile();
    service = await module.resolve(NewsService);
    jest.clearAllMocks();
  });

  describe('getAll', () => {
    it('should return all news items with author info', async () => {
      seedNewsItem(mockTextNewsItem);
      mockUsersService.getUserProfilesByIds.mockResolvedValue(
        new Map([
          ['user1', { name: 'Test User', profilePictureUrl: 'https://example.com/avatar.jpg' }],
        ]),
      );

      const result = await service.getAll();

      expect(result).toHaveLength(1);
      expect(result[0].authorName).toBe('Test User');
    });
  });

  describe('getById', () => {
    it('should return a news item by id with author info', async () => {
      seedNewsItem(mockTextNewsItem);
      mockUsersService.getUserProfilesByIds.mockResolvedValue(
        new Map([
          ['user1', { name: 'Test User', profilePictureUrl: 'https://example.com/avatar.jpg' }],
        ]),
      );

      const result = await service.getById('news1');

      expect(result?.id).toBe('news1');
      expect(result?.authorName).toBe('Test User');
    });

    it('should return null if news item not found', async () => {
      const result = await service.getById('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('createTextNews', () => {
    it('should create a new text news item and broadcast newNews notification', async () => {
      const createDto: CreateTextNewsDto = {
        content: 'New Text News',
        authorId: 'user1',
      };

      const result = await service.createTextNews(createDto);

      expect(result.id).toBe('doc-1');
      expect(result.type).toBe('text');
      expect(result.content).toBe(createDto.content);
      expect(firestore.getDoc('news/doc-1')).toMatchObject({
        type: 'text',
        content: 'New Text News',
      });
      expect(mockNotificationService.broadcastToUsers).toHaveBeenCalledWith('newNews', {
        title: 'Neue Nachricht verfügbar',
        body: 'New Text News',
        data: {
          type: 'NEW_NEWS',
          newsId: 'doc-1',
          newsTitle: 'New Text News',
        },
      });
    });
  });

  describe('createImageNews', () => {
    it('should create a new image news item and broadcast newNews notification', async () => {
      const createDto: CreateImageNewsDto = {
        content: 'New Image News',
        imageUrls: ['https://example.com/image1.jpg'],
        authorId: 'user1',
      };

      const result = await service.createImageNews(createDto);

      expect(result.id).toBe('doc-1');
      expect(result.type).toBe('image');
      expect(result.imageUrls).toEqual(createDto.imageUrls);
      expect(firestore.getDoc('news/doc-1')).toMatchObject({
        type: 'image',
        imageUrls: createDto.imageUrls,
      });
      expect(mockNotificationService.broadcastToUsers).toHaveBeenCalledWith('newNews', {
        title: 'Neue Nachricht verfügbar',
        body: 'New Image News',
        data: {
          type: 'NEW_NEWS',
          newsId: 'doc-1',
          newsTitle: 'New Image News',
        },
      });
    });
  });

  describe('createPollNews', () => {
    it('should create a new poll news item and broadcast newNews notification', async () => {
      const createDto: CreatePollNewsDto = {
        content: 'New Poll Question?',
        authorId: 'user1',
        pollInfo: {
          options: [
            { id: 'opt1', text: 'Option 1' },
            { id: 'opt2', text: 'Option 2' },
          ],
          allowMultipleChoices: false,
          endDate: '2024-12-31T23:59:59.999Z',
        },
      };

      const result = await service.createPollNews(createDto);

      expect(result.id).toBe('doc-1');
      expect(result.type).toBe('poll');
      expect(result.question).toBe(createDto.content);
      expect(result.options).toHaveLength(2);
      expect(firestore.getDoc('news/doc-1')).toMatchObject({
        type: 'poll',
        question: 'New Poll Question?',
      });
      expect(mockNotificationService.broadcastToUsers).toHaveBeenCalledWith('newNews', {
        title: 'Neue Nachricht verfügbar',
        body: 'New Poll Question?',
        data: {
          type: 'NEW_NEWS',
          newsId: 'doc-1',
          newsTitle: 'New Poll Question?',
        },
      });
    });
  });

  describe('update', () => {
    it('should update a news item and persist changes', async () => {
      seedNewsItem(mockTextNewsItem);

      const result = await service.update('news1', { content: 'Updated Content' });

      expect((result as TextNewsItem).content).toBe('Updated Content');
      expect(firestore.getDoc('news/news1')).toMatchObject({ content: 'Updated Content' });
    });

    it('should throw NotFoundException if news item not found', async () => {
      await expect(service.update('nonexistent', {})).rejects.toThrow(NotFoundException);
    });
  });

  describe('delete', () => {
    it('should delete a news item from Firestore', async () => {
      seedNewsItem(mockTextNewsItem);

      await service.delete('news1');

      expect(firestore.getDoc('news/news1')).toBeUndefined();
    });

    it('should throw NotFoundException if news item not found', async () => {
      await expect(service.delete('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('postReaction', () => {
    it('should add a new reaction inside a transaction and persist it', async () => {
      seedNewsItem(mockTextNewsItem);
      const reactionDto: CreateReactionDto = {
        userId: 'user1',
        reactionType: 'like',
      };

      const result = await service.postReaction('news1', reactionDto);

      expect(result.reactions).toEqual([{ userId: 'user1', type: 'like' }]);
      expect(firestore.getDoc('news/news1')?.reactions).toEqual([
        { userId: 'user1', type: 'like' },
      ]);
    });

    it('should throw NotFoundException if news item not found', async () => {
      const reactionDto: CreateReactionDto = {
        userId: 'user1',
        reactionType: 'like',
      };

      await expect(service.postReaction('nonexistent', reactionDto)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('votePoll', () => {
    it('should add a vote to a poll inside a transaction and persist counts', async () => {
      seedNewsItem(mockPollNewsItem);
      const voteDto: VotePollDto = {
        userId: 'user1',
        optionId: 'opt1',
      };

      const result = await service.votePoll('news3', voteDto);

      expect(result.votes).toBe(1);
      expect(result.options[0].voters).toEqual(['user1']);
      expect(firestore.getDoc('news/news3')?.votes).toBe(1);
    });

    it('should throw NotFoundException if news item not found', async () => {
      const voteDto: VotePollDto = {
        userId: 'user1',
        optionId: 'opt1',
      };

      await expect(service.votePoll('nonexistent', voteDto)).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if news item is not a poll', async () => {
      seedNewsItem(mockTextNewsItem);
      const voteDto: VotePollDto = {
        userId: 'user1',
        optionId: 'opt1',
      };

      await expect(service.votePoll('news1', voteDto)).rejects.toThrow(BadRequestException);
    });
  });

  describe('incrementViewCount', () => {
    it('should increment view count inside a transaction', async () => {
      seedNewsItem(mockTextNewsItem);

      await service.incrementViewCount('news1');

      expect(firestore.getDoc('news/news1')?.views).toBe(1);
    });

    it('should throw NotFoundException if news item not found', async () => {
      await expect(service.incrementViewCount('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('enforceNewsLimit', () => {
    const seedOlderNews = (count: number): void => {
      for (let i = 0; i < count; i++) {
        seedNewsItem({
          ...mockTextNewsItem,
          id: `news-${i}`,
          createdAt: `2024-01-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`,
        });
      }
    };

    it('should not delete any news when count is below limit', async () => {
      seedOlderNews(4);

      await service.createTextNews({ content: 'New Text News', authorId: 'user1' });

      expect(Object.keys(firestore.getCollection('news'))).toHaveLength(5);
      expect(mockFirebaseStorageService.deleteFile).not.toHaveBeenCalled();
    });

    it('should not delete any news when count equals limit after creation', async () => {
      seedOlderNews(9);

      await service.createTextNews({ content: 'New Text News', authorId: 'user1' });

      expect(Object.keys(firestore.getCollection('news'))).toHaveLength(10);
      expect(mockFirebaseStorageService.deleteFile).not.toHaveBeenCalled();
    });

    it('should delete oldest news when count exceeds limit', async () => {
      seedOlderNews(10);

      await service.createTextNews({ content: 'New Text News', authorId: 'user1' });

      expect(firestore.getDoc('news/news-0')).toBeUndefined();
      expect(firestore.getDoc('news/news-1')).toBeDefined();
      expect(Object.keys(firestore.getCollection('news'))).toHaveLength(10);
    });

    it('should delete multiple oldest news items when count exceeds limit by more than 1', async () => {
      seedOlderNews(12);

      await service.createTextNews({ content: 'New Text News', authorId: 'user1' });

      expect(firestore.getDoc('news/news-0')).toBeUndefined();
      expect(firestore.getDoc('news/news-1')).toBeUndefined();
      expect(firestore.getDoc('news/news-2')).toBeUndefined();
      expect(firestore.getDoc('news/news-3')).toBeDefined();
      expect(Object.keys(firestore.getCollection('news'))).toHaveLength(10);
    });

    it('should delete images from storage when deleting oldest image news', async () => {
      seedOlderNews(10);
      seedNewsItem({
        ...mockImageNewsItem,
        id: 'news-0',
        imageUrls: [
          'https://storage.example.com/image1.jpg',
          'https://storage.example.com/image2.jpg',
        ],
        createdAt: '2024-01-01T00:00:00.000Z',
      });

      await service.createTextNews({ content: 'New Text News', authorId: 'user1' });

      expect(firestore.getDoc('news/news-0')).toBeUndefined();
      expect(mockFirebaseStorageService.deleteFile).toHaveBeenCalledWith(
        'https://storage.example.com/image1.jpg',
      );
      expect(mockFirebaseStorageService.deleteFile).toHaveBeenCalledWith(
        'https://storage.example.com/image2.jpg',
      );
      expect(mockFirebaseStorageService.deleteFile).toHaveBeenCalledTimes(2);
    });

    it('should not call deleteFile for text news without images', async () => {
      seedOlderNews(10);

      await service.createTextNews({ content: 'New Text News', authorId: 'user1' });

      expect(mockFirebaseStorageService.deleteFile).not.toHaveBeenCalled();
    });
  });

  describe('getStats', () => {
    it('should aggregate total news count, total views, and average views', async () => {
      seedNewsItem({ ...mockTextNewsItem, id: 'n1', views: 10 });
      seedNewsItem({ ...mockTextNewsItem, id: 'n2', views: 30 });
      const { views: _omitted, ...newsWithoutViews } = mockTextNewsItem;
      seedNewsItem({ ...newsWithoutViews, id: 'n3' });
      const result = await service.getStats();
      expect(result).toEqual({
        total: 3,
        totalViews: 40,
        averageViews: 20,
      });
    });

    it('should return zeroes and null average when no news exist', async () => {
      const result = await service.getStats();
      expect(result).toEqual({
        total: 0,
        totalViews: 0,
        averageViews: null,
      });
    });

    it('should propagate Firestore errors from getStats', async () => {
      firestore.failNext(new Error('news stats failed'));
      await expect(service.getStats()).rejects.toThrow('news stats failed');
    });
  });
});
