import { createHash } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { CollectionReference, Query } from 'firebase-admin/firestore';
import { DateTime } from 'luxon';
import { FirebaseService } from '../firebase/firebase.service';
import { removeUndefined } from '../firebase/firebase-mapper.util';
import { UsersService } from '../users/users.service';
import { PassScannedEvent } from '../core/events/domain-events.interface';
import { PassScanRecord, PassStatsPeriod, PassStatsResponse } from './pass-stats.interface';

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
    const periodQuery = this.buildPeriodQuery(userId, periodStart, periodEnd);
    const [countSnapshot, recentSnapshot] = await Promise.all([
      periodQuery.count().get(),
      periodQuery.orderBy('scannedAt', 'desc').limit(RECENT_SCANS_LIMIT).get(),
    ]);
    return {
      period,
      periodStart,
      periodEnd,
      benefitUseCount: countSnapshot.data().count,
      recentScans: recentSnapshot.docs.map(doc => this.toRecord(doc.data(), doc.id)),
    };
  }

  /**
   * Records a Pass-Scan from a `pass.scanned` domain event if not already recorded.
   */
  public async recordScanFromEvent(event: PassScannedEvent): Promise<void> {
    const userId = await this.resolveUserId(event);
    if (!userId) {
      this.logger.warn(`Could not resolve userId for pass scan (customerId=${event.customerId})`);
      return;
    }
    const record = this.buildScanRecord(userId, event);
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

  private async resolveUserId(event: PassScannedEvent): Promise<string | null> {
    if (event.userId) {
      return event.userId;
    }
    const userResult = await this.usersService.getUserProfileByCustomerId(event.customerId);
    return userResult?.id ?? null;
  }

  private buildScanRecord(userId: string, event: PassScannedEvent): PassScanRecord {
    const scanId = PassStatsService.buildScanId(
      event.businessId,
      event.customerId,
      event.scannedAt,
    );
    return {
      id: scanId,
      userId,
      customerId: event.customerId,
      businessId: event.businessId,
      businessName: event.businessName,
      scannedAt: event.scannedAt,
      benefit: event.benefit,
      price: event.price ?? null,
      numberOfPeople: event.numberOfPeople ?? null,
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

  private buildPeriodQuery(userId: string, periodStart: string, periodEnd: string): Query {
    return this.getPassScansCollection(userId)
      .where('scannedAt', '>=', periodStart)
      .where('scannedAt', '<=', periodEnd);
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
