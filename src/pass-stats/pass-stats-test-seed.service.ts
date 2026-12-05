import { Injectable, Logger, OnModuleInit, forwardRef, Inject } from '@nestjs/common';
import { CollectionReference } from 'firebase-admin/firestore';
import { DateTime } from 'luxon';
import { FirebaseService } from '../firebase/firebase.service';
import { removeUndefined } from '../firebase/firebase-mapper.util';
import { UsersService } from '../users/users.service';
import { PassScanRecord } from './pass-stats.interface';
import { PassStatsService } from './pass-stats.service';

const BERLIN_TIMEZONE = 'Europe/Berlin';
const PASS_SCANS_SUBCOLLECTION = 'pass-scans';
const DEV_SEED_MARKER_DOC_ID = '_dev-pass-stats-seed';

const SEED_BUSINESSES = [
  { id: 'seed-biz-cafe', name: 'Café Rösterei', benefit: 'Kaffee gratis' },
  { id: 'seed-biz-bistro', name: 'Bistro am Markt', benefit: '10 % auf die Rechnung' },
  { id: 'seed-biz-bakery', name: 'Bäckerei Sonnenschein', benefit: '2. Brötchen gratis' },
  { id: 'seed-biz-restaurant', name: 'Restaurant Altstadt', benefit: 'Vorspeise gratis' },
  { id: 'seed-biz-bar', name: 'Bar 904', benefit: '1 Drink gratis' },
] as const;

interface SeedSlot {
  readonly userId: string;
  readonly customerId: string;
  readonly monthCursor: DateTime;
  readonly dayOffset: number;
  readonly scanIndex: number;
}

/**
 * Seeds deterministic City Pass test scans for the dev test user on startup.
 */
@Injectable()
export class PassStatsTestSeedService implements OnModuleInit {
  public static readonly TEST_USER_ID = 'yZTZZ4bRhnORR3Oy2jl2mJLl0ef2';
  private readonly logger = new Logger(PassStatsTestSeedService.name);

  constructor(
    private readonly firebaseService: FirebaseService,
    @Inject(forwardRef(() => UsersService))
    private readonly usersService: UsersService,
  ) {}

  /**
   * Triggers dev test data seeding when running in the dev environment.
   */
  public async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV !== 'dev') {
      return;
    }
    await this.seedIfNeeded();
  }

  /**
   * Populates deterministic test scans once per dev test user.
   */
  public async seedIfNeeded(): Promise<void> {
    const userId = PassStatsTestSeedService.TEST_USER_ID;
    if (await this.hasDevSeedMarker(userId)) {
      this.logger.debug(`Pass stats test seed already applied for user ${userId}`);
      return;
    }
    const customerId = await this.resolveCustomerId(userId);
    if (!customerId) {
      return;
    }
    const records = this.buildSeedRecords(userId, customerId);
    const created = await this.writeSeedRecords(userId, records);
    await this.setDevSeedMarker(userId);
    this.logger.log(
      `Pass stats test seed completed for user ${userId}: ${created} scans across ${records.length} slots`,
    );
  }

  private async resolveCustomerId(userId: string): Promise<string | null> {
    const profile = await this.usersService.getById(userId);
    if (!profile) {
      this.logger.warn(
        `Pass stats test seed skipped: user ${userId} not found in users collection`,
      );
      return null;
    }
    const userProfile = profile as { customerId?: string };
    return userProfile.customerId ?? `NSP-${userId}`;
  }

  private buildSeedRecords(userId: string, customerId: string): PassScanRecord[] {
    const now = DateTime.now().setZone(BERLIN_TIMEZONE);
    const records: PassScanRecord[] = [];
    let monthCursor = now.minus({ years: 2 }).startOf('month');
    let scanIndex = 0;
    while (monthCursor <= now.startOf('month')) {
      const scansThisMonth = this.countScansForMonth(monthCursor, now);
      for (let dayOffset = 0; dayOffset < scansThisMonth; dayOffset += 1) {
        records.push(
          this.buildSeedRecord({ userId, customerId, monthCursor, dayOffset, scanIndex }),
        );
        scanIndex += 1;
      }
      monthCursor = monthCursor.plus({ months: 1 });
    }
    return records;
  }

  private countScansForMonth(monthCursor: DateTime, now: DateTime): number {
    if (monthCursor.hasSame(now, 'month')) {
      return 5;
    }
    const monthsAgo = now.diff(monthCursor, 'months').months;
    if (monthsAgo <= 3) {
      return 3;
    }
    return monthsAgo <= 12 ? 2 : 1;
  }

  private buildSeedRecord(slot: SeedSlot): PassScanRecord {
    const business = SEED_BUSINESSES[slot.scanIndex % SEED_BUSINESSES.length];
    const day = Math.min(26, 4 + slot.dayOffset * 6);
    const scannedAt =
      slot.monthCursor
        .set({ day, hour: 11 + slot.dayOffset, minute: 15 * slot.dayOffset })
        .toISO() || '';
    return {
      id: PassStatsService.buildScanId(business.id, slot.customerId, scannedAt),
      userId: slot.userId,
      customerId: slot.customerId,
      businessId: business.id,
      businessName: business.name,
      scannedAt,
      benefit: business.benefit,
      price: slot.scanIndex % 4 === 0 ? null : 12 + (slot.scanIndex % 7) * 8,
      numberOfPeople: slot.scanIndex % 3 === 0 ? 2 : 1,
    };
  }

  private async writeSeedRecords(userId: string, records: PassScanRecord[]): Promise<number> {
    let created = 0;
    for (const record of records) {
      if (await this.createIfNotExists(userId, record)) {
        created += 1;
      }
    }
    return created;
  }

  private async hasDevSeedMarker(userId: string): Promise<boolean> {
    const doc = await this.getPassScansCollection(userId).doc(DEV_SEED_MARKER_DOC_ID).get();
    return doc.exists;
  }

  private async setDevSeedMarker(userId: string): Promise<void> {
    const marker = removeUndefined({
      seededAt: new Date().toISOString(),
      purpose: 'dev-pass-stats-test-data',
    });
    await this.getPassScansCollection(userId).doc(DEV_SEED_MARKER_DOC_ID).set(marker);
  }

  private async createIfNotExists(userId: string, record: PassScanRecord): Promise<boolean> {
    const docRef = this.getPassScansCollection(userId).doc(record.id);
    const existing = await docRef.get();
    if (existing.exists) {
      return false;
    }
    await docRef.set(removeUndefined({ ...record } as Record<string, unknown>));
    return true;
  }

  private getPassScansCollection(userId: string): CollectionReference {
    return this.firebaseService
      .getFirestore()
      .collection('users')
      .doc(userId)
      .collection(PASS_SCANS_SUBCOLLECTION);
  }
}
