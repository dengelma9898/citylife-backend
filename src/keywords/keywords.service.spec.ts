import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { KeywordsService } from './keywords.service';
import { FirebaseService } from '../firebase/firebase.service';
import { CreateKeywordDto } from './dto/create-keyword.dto';
import { UpdateKeywordDto } from './dto/update-keyword.dto';
import { InMemoryFirestore } from '../firebase/testing/in-memory-firestore';
import { createFirebaseServiceMock } from '../firebase/testing/create-firebase-service-mock';
import { DomainEventBus } from '../core/events/domain-event-bus.service';
import { DomainEvent } from '../core/events/domain-event.enum';

describe('KeywordsService', () => {
  let service: KeywordsService;
  let firestore: InMemoryFirestore;
  let getFirestoreSpy: jest.SpyInstance;

  const mockKeywordData = {
    name: 'Test Keyword',
    description: 'Test Description',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };

  const mockCacheManager = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  };

  const mockDomainEventBus = {
    publish: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    firestore = new InMemoryFirestore();
    const firebaseServiceMock = createFirebaseServiceMock(firestore);
    getFirestoreSpy = jest.spyOn(firebaseServiceMock, 'getFirestore');
    mockCacheManager.get.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KeywordsService,
        { provide: FirebaseService, useValue: firebaseServiceMock },
        { provide: CACHE_MANAGER, useValue: mockCacheManager },
        { provide: DomainEventBus, useValue: mockDomainEventBus },
      ],
    }).compile();

    service = module.get<KeywordsService>(KeywordsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getAll', () => {
    it('should return an array of keywords', async () => {
      firestore.seedDoc('keywords/keyword1', mockKeywordData);

      const result = await service.getAll();

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('keyword1');
      expect(result[0].name).toBe('Test Keyword');
      expect(mockCacheManager.set).toHaveBeenCalled();
    });

    it('should return cached keywords on cache hit', async () => {
      const cachedKeywords = [{ id: 'cached', name: 'Cached', description: 'Cached' }];
      mockCacheManager.get.mockResolvedValue(cachedKeywords);

      const result = await service.getAll();

      expect(result).toEqual(cachedKeywords);
      expect(getFirestoreSpy).not.toHaveBeenCalled();
    });
  });

  describe('getById', () => {
    it('should return a keyword by id', async () => {
      firestore.seedDoc('keywords/keyword1', mockKeywordData);

      const result = await service.getById('keyword1');

      expect(result).toBeDefined();
      expect(result?.id).toBe('keyword1');
      expect(result?.name).toBe('Test Keyword');
    });

    it('should return null if keyword not found', async () => {
      const result = await service.getById('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('create', () => {
    it('should create a new keyword and persist it in Firestore', async () => {
      const createDto: CreateKeywordDto = {
        name: 'New Keyword',
        description: 'New Description',
      };

      const result = await service.create(createDto);

      expect(result.id).toBe('doc-1');
      expect(result.name).toBe(createDto.name);
      expect(result.description).toBe(createDto.description);
      expect(firestore.getDoc('keywords/doc-1')).toMatchObject({
        name: 'New Keyword',
        description: 'New Description',
      });
      expect(mockCacheManager.del).toHaveBeenCalled();
      expect(mockDomainEventBus.publish).toHaveBeenCalledWith(DomainEvent.KEYWORD_CHANGED, {
        action: 'created',
        keywordId: 'doc-1',
      });
    });
  });

  describe('update', () => {
    it('should update a keyword and persist the changes', async () => {
      firestore.seedDoc('keywords/keyword1', mockKeywordData);
      const updateDto: UpdateKeywordDto = {
        name: 'Updated Keyword',
        description: 'Updated Description',
      };

      const result = await service.update('keyword1', updateDto);

      expect(result.name).toBe('Updated Keyword');
      expect(result.description).toBe('Updated Description');
      expect(firestore.getDoc('keywords/keyword1')).toMatchObject({
        name: 'Updated Keyword',
        description: 'Updated Description',
        updatedAt: expect.any(String),
      });
      expect(mockCacheManager.del).toHaveBeenCalled();
      expect(mockDomainEventBus.publish).toHaveBeenCalledWith(DomainEvent.KEYWORD_CHANGED, {
        action: 'updated',
        keywordId: 'keyword1',
      });
    });

    it('should throw NotFoundException if keyword not found', async () => {
      const updateDto: UpdateKeywordDto = {
        name: 'Updated Keyword',
        description: 'Updated Description',
      };

      await expect(service.update('nonexistent', updateDto)).rejects.toThrow(NotFoundException);
      expect(mockDomainEventBus.publish).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('should delete a keyword from Firestore', async () => {
      firestore.seedDoc('keywords/keyword1', mockKeywordData);

      await service.delete('keyword1');

      expect(firestore.getDoc('keywords/keyword1')).toBeUndefined();
      expect(mockCacheManager.del).toHaveBeenCalled();
      expect(mockDomainEventBus.publish).toHaveBeenCalledWith(DomainEvent.KEYWORD_CHANGED, {
        action: 'deleted',
        keywordId: 'keyword1',
      });
    });

    it('should throw NotFoundException if keyword not found', async () => {
      await expect(service.delete('nonexistent')).rejects.toThrow(NotFoundException);
      expect(mockDomainEventBus.publish).not.toHaveBeenCalled();
    });
  });
});
