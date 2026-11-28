import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { TaxiStand } from '../../interfaces/taxi-stand.interface';
import { TaxiStandService } from './taxi-stand.service';

export interface FeatureStatus {
  isFeatureActive: boolean;
  startDate?: string;
}

@Injectable()
export class TaxiStandsFeatureService {
  private readonly logger = new Logger(TaxiStandsFeatureService.name);

  constructor(private readonly taxiStandService: TaxiStandService) {}

  async trackPhoneClick(taxiStandId: string): Promise<TaxiStand> {
    this.logger.log(`Tracking phone click for taxi stand ${taxiStandId}`);
    const taxiStand = await this.taxiStandService.findById(taxiStandId);
    if (!taxiStand) {
      throw new NotFoundException('Taxi stand not found');
    }
    const updatedTaxiStand: TaxiStand = {
      ...taxiStand,
      phoneClickTimestamps: [...taxiStand.phoneClickTimestamps, new Date().toISOString()],
      updatedAt: new Date().toISOString(),
    };
    return this.taxiStandService.updateEntity(taxiStandId, updatedTaxiStand);
  }
}
