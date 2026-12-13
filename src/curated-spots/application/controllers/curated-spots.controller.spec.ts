import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { CuratedSpotsController } from './curated-spots.controller';
import { CuratedSpotsService } from '../services/curated-spots.service';
import { FirebaseStorageService } from '../../../firebase/firebase-storage.service';
import { CuratedSpot } from '../../interfaces/curated-spot.interface';
import { CuratedSpotStatus } from '../../domain/enums/curated-spot-status.enum';
import { KidsLocationType } from '../../domain/enums/kids-location-type.enum';
import { KidsAgeGroup } from '../../domain/enums/kids-age-group.enum';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from '../../../core/guards/roles.guard';
import { ROLES_KEY } from '../../../core/decorators/roles.decorator';
import { FeatureFlagsService } from '../../../feature-flags/application/services/feature-flags.service';
import { FeatureFlagGuard } from '../../../feature-flags/application/guards/feature-flag.guard';

describe('CuratedSpotsController', () => {
  let controller: CuratedSpotsController;
  let mockCuratedSpotsService: Record<string, jest.Mock>;
  let mockFirebaseStorageService: Record<string, jest.Mock>;

  const sampleAddress = {
    street: 'Hauptstraße',
    houseNumber: '1',
    postalCode: '90403',
    city: 'Nürnberg',
    latitude: 49.45,
    longitude: 11.08,
  };

  const mockSpot = ({
    id: 'spot-1',
    name: 'Test Spot',
    nameLower: 'test spot',
    descriptionMarkdown: 'Hello',
    imageUrls: [],
    keywordIds: ['k1'],
    address: sampleAddress,
    videoUrl: null,
    instagramUrl: null,
    status: CuratedSpotStatus.ACTIVE,
    isDeleted: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdByUserId: 'user-1',
  });

  beforeEach(async () => {
    mockCuratedSpotsService = {
      getStats: jest.fn(),
      listAllForAdmin: jest.fn(),
      getByIdForAdmin: jest.fn(),
      searchActive: jest.fn(),
      searchKids: jest.fn(),
      listActiveForApp: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      softDelete: jest.fn(),
      appendImageUrls: jest.fn(),
      getByIdForApp: jest.fn(),
      getMyUserRating: jest.fn(),
      submitUserRating: jest.fn(),
    };
    mockFirebaseStorageService = {
      uploadFile: jest.fn(),
      deleteFile: jest.fn(),
    };
    const mockFeatureFlagsService = {
      getFlag: jest.fn(),
      isFeatureActive: jest.fn(),
      updateFlag: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CuratedSpotsController],
      providers: [
        { provide: CuratedSpotsService, useValue: mockCuratedSpotsService },
        { provide: FirebaseStorageService, useValue: mockFirebaseStorageService },
        { provide: FeatureFlagsService, useValue: mockFeatureFlagsService },
      ],
    })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(FeatureFlagGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = module.get<CuratedSpotsController>(CuratedSpotsController);
  });

  it('listAdmin should delegate', async () => {
    mockCuratedSpotsService.listAllForAdmin.mockResolvedValue([mockSpot]);
    const result = await controller.listAdmin();
    expect(result).toHaveLength(1);
  });

  it('search should parse keyword ids', async () => {
    mockCuratedSpotsService.searchActive.mockResolvedValue([mockSpot]);
    const result = await controller.search('caf', ['a', 'b']);
    expect(mockCuratedSpotsService.searchActive).toHaveBeenCalledWith('caf', ['a', 'b']);
    expect(result).toHaveLength(1);
  });

  it('listKids should convert query to filters and delegate', async () => {
    mockCuratedSpotsService.searchKids.mockResolvedValue([mockSpot]);
    const result = await controller.listKids({
      locationType: KidsLocationType.INDOOR,
      ageGroup: KidsAgeGroup.TODDLER,
      isFree: 'true',
      isBadWeatherTip: 'false',
    });
    expect(mockCuratedSpotsService.searchKids).toHaveBeenCalledWith({
      locationType: KidsLocationType.INDOOR,
      ageGroup: KidsAgeGroup.TODDLER,
      isFree: true,
      isBadWeatherTip: undefined,
    });
    expect(result).toHaveLength(1);
  });

  it('listKids should pass empty filters when no query is given', async () => {
    mockCuratedSpotsService.searchKids.mockResolvedValue([]);
    await controller.listKids({});
    expect(mockCuratedSpotsService.searchKids).toHaveBeenCalledWith({
      locationType: undefined,
      ageGroup: undefined,
      isFree: undefined,
      isBadWeatherTip: undefined,
    });
  });

  it('should register GET kids before GET :id so the route is not shadowed', () => {
    const routeOf = (name: keyof CuratedSpotsController): string =>
      Reflect.getMetadata('path', CuratedSpotsController.prototype[name]);
    const handlerNames = Object.getOwnPropertyNames(CuratedSpotsController.prototype);
    expect(routeOf('listKids')).toBe('kids');
    expect(handlerNames.indexOf('listKids')).toBeLessThan(handlerNames.indexOf('getById'));
  });

  it('uploadImages should throw when no files', async () => {
    mockCuratedSpotsService.getByIdForAdmin.mockResolvedValue(mockSpot);
    await expect(controller.uploadImages('spot-1', undefined)).rejects.toThrow(BadRequestException);
  });

  it('uploadVideo should upload and update', async () => {
    mockCuratedSpotsService.getByIdForAdmin.mockResolvedValue(mockSpot);
    mockFirebaseStorageService.uploadFile.mockResolvedValue('https://storage/video.mp4');
    mockCuratedSpotsService.update.mockResolvedValue(mockSpot);
    const file = { originalname: 'v.mp4' } as Express.Multer.File;
    await controller.uploadVideo('spot-1', file);
    expect(mockFirebaseStorageService.uploadFile).toHaveBeenCalled();
    expect(mockCuratedSpotsService.update).toHaveBeenCalledWith('spot-1', { videoUrl: 'https://storage/video.mp4' });
  });

  it('getMyUserRating should delegate to CuratedSpotsService', async () => {
    const view = { score: 5, ratedAt: '2026-01-01T00:00:00.000Z' };
    mockCuratedSpotsService.getMyUserRating.mockResolvedValue(view);
    const result = await controller.getMyUserRating('spot-1', 'user-1');
    expect(mockCuratedSpotsService.getMyUserRating).toHaveBeenCalledWith('spot-1', 'user-1');
    expect(result).toEqual(view);
  });

  it('postMyUserRating should delegate to CuratedSpotsService', async () => {
    const view = { score: 4, ratedAt: '2026-01-01T00:00:00.000Z' };
    mockCuratedSpotsService.submitUserRating.mockResolvedValue(view);
    const result = await controller.postMyUserRating('spot-1', { score: 4 }, 'user-1');
    expect(mockCuratedSpotsService.submitUserRating).toHaveBeenCalledWith('spot-1', 'user-1', 4);
    expect(result).toEqual(view);
  });

  it('getStats should delegate to CuratedSpotsService and require super_admin before :id', async () => {
    const stats = {
      total: 5,
      active: 4,
      pending: 1,
      kidsSpots: 2,
      totalUserRatings: 12,
      averageAdminRating: 4.5,
      averageUserRating: 4.2,
    };
    mockCuratedSpotsService.getStats.mockResolvedValue(stats);
    const result = await controller.getStats();
    expect(result).toEqual(stats);
    const handlerNames = Object.getOwnPropertyNames(CuratedSpotsController.prototype);
    expect(Reflect.getMetadata('path', CuratedSpotsController.prototype.getStats)).toBe('stats');
    expect(handlerNames.indexOf('getStats')).toBeLessThan(handlerNames.indexOf('getById'));
    const reflector = new Reflector();
    const roles = reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      CuratedSpotsController.prototype.getStats,
      CuratedSpotsController,
    ]);
    expect(roles).toEqual(['super_admin']);
  });
});
