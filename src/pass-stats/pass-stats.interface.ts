import { BusinessCustomer } from '../businesses/interfaces/business.interface';
import { BusinessCustomerDto } from '../businesses/dto/business-customer.dto';

export type PassStatsPeriod = 'month' | 'year';

export interface PassScanRecord {
  readonly id: string;
  readonly userId: string;
  readonly customerId: string;
  readonly businessId: string;
  readonly businessName: string;
  readonly scannedAt: string;
  /** Partner benefit text valid at the time of the scan. */
  readonly benefit: string;
  /** Amount recorded by the partner at scan time (optional). */
  readonly price?: number | null;
  readonly numberOfPeople?: number | null;
}

export interface PassStatsResponse {
  readonly period: PassStatsPeriod;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly benefitUseCount: number;
  readonly recentScans: PassScanRecord[];
}

export interface RecordPassScanParams {
  readonly businessId: string;
  readonly businessName: string;
  readonly scanData: BusinessCustomerDto;
  readonly customer: BusinessCustomer;
}
