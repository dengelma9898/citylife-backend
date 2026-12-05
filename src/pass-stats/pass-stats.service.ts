import { createHash } from 'crypto';
import { Injectable, Logger, forwardRef, Inject } from '@nestjs/common';
import { CollectionReference } from 'firebase-admin/firestore';
import { DateTime } from 'luxon';
import { FirebaseService } from '../firebase/firebase.service';
import { removeUndefined } from '../firebase/firebase-mapper.util';
import { UsersService } from '../users/users.service';
import {
  PassScanRecord,
  PassStatsPeriod,
  PassStatsResponse,
  RecordPassScanParams,
} from './pass-stats.interface';

const BERLIN_TIMEZONE = 'Europe/Berlin';
const RECENT_SCANS_LIMIT = 10;
const PASS_SCANS_SUBCOLLECTION = 'pass-scans';

interface PassPeriodBounds {
  readonly periodStart: string;
  readonly periodEnd: string;
}

/**
 * Manages City Pass scan recording and period-based usage statistics.
 */
@Injectable()
export class PassStatsService {
  private readonly logger = new Logger(PassStatsService.name);

  constructor(
    private readonly firebaseService: FirebaseService,
    @Inject(forwardRef(() => UsersService))
    private readonly usersService: UsersService,
  ) {}

  /**
   * Builds a deterministic scan id for idempotent writes.
   */
  public static buildScanId(businessId: string, customerId: string, scannedAt: string): string {
    return createHash('sha256')
      .update(`${businessId}:${customerId}:${scannedAt}`)
      .digest('hex')
      .slice(0, 32);
  }

  /**
   * Returns Pass-Statistik for the given user and period (Berlin time).
   */
  public async getStats(userId: string, period: PassStatsPeriod): Promise<PassStatsResponse> {
    const { periodStart, periodEnd } = this.getPeriodBounds(period);
    const scans = await this.findScansInPeriod(userId, periodStart, periodEnd);
    return {
      period,
      periodStart,
      periodEnd,
      benefitUseCount: scans.length,
      recentScans: scans.slice(0, RECENT_SCANS_LIMIT),
    };
  }

  /**
   * Records a Pass-Scan from a partner business scan if not already recorded.
   */
  public async recordScanFromBusinessScan(params: RecordPassScanParams): Promise<void> {
    const userId = await this.resolveUserId(params.scanData);
    if (!userId) {
      this.logger.warn(
        `Could not resolve userId for pass scan (customerId=${params.scanData.customerId})`,
      );
      return;
    }
    const record = this.buildScanRecord(userId, params);
    const created = await this.createScanIfNotExists(userId, record);
    if (created) {
      this.logger.debug(`Pass scan recorded for user ${userId}, scanId=${record.id}`);
    }
  }

  private getPeriodBounds(period: PassStatsPeriod): PassPeriodBounds {
    const now = DateTime.now().setZone(BERLIN_TIMEZONE);
    const unit = period === 'month' ? 'month' : 'year';
    return {
      periodStart: now.startOf(unit).toISO() || '',
      periodEnd: now.endOf(unit).toISO() || '',
    };
  }

  private async resolveUserId(scanData: RecordPassScanParams['scanData']): Promise<string | null> {
    if (scanData.userId) {
      return scanData.userId;
    }
    const userResult = await this.usersService.getUserProfileByCustomerId(scanData.customerId);
    return userResult?.id ?? null;
  }

  private buildScanRecord(userId: string, params: RecordPassScanParams): PassScanRecord {
    const scanId = PassStatsService.buildScanId(
      params.businessId,
      params.customer.customerId,
      params.customer.scannedAt,
    );
    return {
      id: scanId,
      userId,
      customerId: params.customer.customerId,
      businessId: params.businessId,
      businessName: params.businessName,
      scannedAt: params.customer.scannedAt,
      benefit: params.customer.benefit,
      price: params.customer.price ?? null,
      numberOfPeople: params.customer.numberOfPeople ?? null,
    };
  }

  private async createScanIfNotExists(userId: string, record: PassScanRecord): Promise<boolean> {
    const docRef = this.getPassScansCollection(userId).doc(record.id);
    const existing = await docRef.get();
    if (existing.exists) {
      return false;
    }
    const plain = removeUndefined({ ...record } as Record<string, unknown>);
    await docRef.set(plain);
    return true;
  }

  private async findScansInPeriod(
    userId: string,
    periodStart: string,
    periodEnd: string,
  ): Promise<PassScanRecord[]> {
    const snapshot = await this.getPassScansCollection(userId)
      .where('scannedAt', '>=', periodStart)
      .where('scannedAt', '<=', periodEnd)
      .orderBy('scannedAt', 'desc')
      .get();
    return snapshot.docs.map(doc => this.toRecord(doc.data(), doc.id));
  }

  private getPassScansCollection(userId: string): CollectionReference {
    return this.firebaseService
      .getFirestore()
      .collection('users')
      .doc(userId)
      .collection(PASS_SCANS_SUBCOLLECTION);
  }

  private toRecord(data: Record<string, unknown>, id: string): PassScanRecord {
    return {
      id,
      userId: data.userId as string,
      customerId: data.customerId as string,
      businessId: data.businessId as string,
      businessName: data.businessName as string,
      scannedAt: data.scannedAt as string,
      benefit: data.benefit as string,
      price: this.toOptionalNumber(data.price),
      numberOfPeople: this.toOptionalNumber(data.numberOfPeople),
    };
  }

  private toOptionalNumber(value: unknown): number | null {
    return typeof value === 'number' ? value : null;
  }
}
