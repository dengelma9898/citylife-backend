import { ConflictException, NotFoundException } from '@nestjs/common';
import { CuratedSpotUserRatingsService } from './curated-spot-user-ratings.service';
import { FirebaseService } from '../../../firebase/firebase.service';
import { CuratedSpotStatus } from '../../domain/enums/curated-spot-status.enum';

describe('CuratedSpotUserRatingsService', () => {
  let service: CuratedSpotUserRatingsService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('submitOnce throws NotFound when spot missing', async () => {
    const firebaseService = { getFirestore: jest.fn() };
    service = new CuratedSpotUserRatingsService(firebaseService as unknown as FirebaseService);
    const t = { get: jest.fn(), set: jest.fn(), update: jest.fn() };
    t.get.mockResolvedValueOnce({ exists: false }).mockResolvedValueOnce({ exists: false });
    firebaseService.getFirestore.mockReturnValue({
      collection: () => ({
        doc: () => ({
          collection: () => ({ doc: () => ({}) }),
        }),
      }),
      runTransaction: async (fn: (tx: typeof t) => Promise<void>) => {
        await fn(t);
      },
    });
    await expect(service.submitOnce('s1', 'u1', 5)).rejects.toThrow(NotFoundException);
  });

  it('submitOnce throws Conflict when user already rated', async () => {
    const firebaseService = { getFirestore: jest.fn() };
    service = new CuratedSpotUserRatingsService(firebaseService as unknown as FirebaseService);
    const t = { get: jest.fn(), set: jest.fn(), update: jest.fn() };
    t.get
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({
          status: CuratedSpotStatus.ACTIVE,
          isDeleted: false,
          userRatingCount: 1,
          userRatingAverage: 4,
        }),
      })
      .mockResolvedValueOnce({ exists: true });
    firebaseService.getFirestore.mockReturnValue({
      collection: () => ({
        doc: () => ({
          collection: () => ({ doc: () => ({}) }),
        }),
      }),
      runTransaction: async (fn: (tx: typeof t) => Promise<void>) => {
        await fn(t);
      },
    });
    await expect(service.submitOnce('s1', 'u1', 5)).rejects.toThrow(ConflictException);
  });

  it('submitOnce writes rating and aggregate when first vote', async () => {
    const firebaseService = { getFirestore: jest.fn() };
    service = new CuratedSpotUserRatingsService(firebaseService as unknown as FirebaseService);
    const t = { get: jest.fn(), set: jest.fn(), update: jest.fn() };
    t.get
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({ status: CuratedSpotStatus.ACTIVE, isDeleted: false }),
      })
      .mockResolvedValueOnce({ exists: false });
    firebaseService.getFirestore.mockReturnValue({
      collection: () => ({
        doc: () => ({
          collection: () => ({ doc: () => ({}) }),
        }),
      }),
      runTransaction: async (fn: (tx: typeof t) => Promise<void>) => {
        await fn(t);
      },
    });
    const result = await service.submitOnce('s1', 'u1', 5);
    expect(result.score).toBe(5);
    expect(result.ratedAt).toMatch(/^\d{4}-/);
    expect(t.set).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ score: 5 }));
    expect(t.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userRatingCount: 1, userRatingAverage: 5 }),
    );
  });

  it('getMyRating returns null when missing', async () => {
    const firebaseService = { getFirestore: jest.fn() };
    service = new CuratedSpotUserRatingsService(firebaseService as unknown as FirebaseService);
    firebaseService.getFirestore.mockReturnValue({
      collection: () => ({
        doc: () => ({
          collection: () => ({
            doc: () => ({
              get: jest.fn().mockResolvedValue({ exists: false }),
            }),
          }),
        }),
      }),
    });
    await expect(service.getMyRating('s1', 'u1')).resolves.toBeNull();
  });
});
