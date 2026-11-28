import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { TaxiStandsFeatureService } from './taxi-stands-feature.service';
import { TaxiStandService } from './taxi-stand.service';
import { TaxiStand } from '../../interfaces/taxi-stand.interface';

describe('TaxiStandsFeatureService', () => {
  let service: TaxiStandsFeatureService;
  let mockTaxiStandService: Record<string, jest.Mock>;

  const mockTaxiStandProps = {
    id: 'stand-1',
    title: 'Hauptbahnhof',
    description: 'Vor dem Haupteingang',
    numberOfTaxis: 10,
    phoneNumber: '+49 911 19410',
    location: { address: 'Bahnhofplatz 1, 90402 Nürnberg', latitude: 49.4465, longitude: 11.0828 },
    phoneClickTimestamps: ['2026-01-01T10:00:00.000Z'],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const mockTaxiStand: TaxiStand = mockTaxiStandProps;

  beforeEach(async () => {
    mockTaxiStandService = {
      findById: jest.fn(),
      updateEntity: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TaxiStandsFeatureService,
        { provide: TaxiStandService, useValue: mockTaxiStandService },
      ],
    }).compile();
    service = module.get<TaxiStandsFeatureService>(TaxiStandsFeatureService);
  });

  describe('trackPhoneClick', () => {
    it('should track a phone click', async () => {
      mockTaxiStandService.findById.mockResolvedValue(mockTaxiStand);
      mockTaxiStandService.updateEntity.mockImplementation((id, stand) => Promise.resolve(stand));
      const result = await service.trackPhoneClick('stand-1');
      expect(result.phoneClickTimestamps.length).toBe(2);
    });

    it('should throw NotFoundException when taxi stand not found', async () => {
      mockTaxiStandService.findById.mockResolvedValue(null);
      await expect(service.trackPhoneClick('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });
});
