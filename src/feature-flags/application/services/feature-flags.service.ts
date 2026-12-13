import { Inject, Injectable, Logger } from '@nestjs/common';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { FirebaseService } from '../../../firebase/firebase.service';
import { toFirestoreData } from '../../../firebase/firebase-mapper.util';
import { DateTimeUtils } from '../../../utils/date-time.utils';
import { DomainEventBus } from '../../../core/events/domain-event-bus.service';
import { DomainEvent } from '../../../core/events/domain-event.enum';
import { FeatureFlag } from '../../domain/enums/feature-flag.enum';
import {
  FeatureFlagSettings,
  FeatureFlagsResponse,
} from '../../interfaces/feature-flag-settings.interface';

interface FeatureFlagDefinition {
  collection: string;
  documentId: string;
  enabledField: 'isEnabled' | 'isFeatureActive';
  defaultEnabled: boolean;
}

/**
 * Single source of truth for all product Feature Flags.
 * Maps each flag to its existing Firestore path and field name so no data migration is required,
 * caches reads for 15 minutes with write invalidation, and evaluates optional `startDate` schedules
 * in `Europe/Berlin`.
 */
@Injectable()
export class FeatureFlagsService {
  private readonly logger = new Logger(FeatureFlagsService.name);
  private readonly CACHE_KEY_PREFIX = 'feature-flags:';
  private readonly CACHE_TTL = 900000; // 15 Minuten (wie App-Settings, Invalidierung bei Writes)

  private static readonly DEFINITIONS: Record<FeatureFlag, FeatureFlagDefinition> = {
    [FeatureFlag.COMMUNITY]: {
      collection: 'settings',
      documentId: 'community_settings',
      enabledField: 'isEnabled',
      defaultEnabled: true,
    },
    [FeatureFlag.KIDS_SPOTS]: {
      collection: 'settings',
      documentId: 'kids_spots_settings',
      enabledField: 'isEnabled',
      defaultEnabled: false,
    },
    [FeatureFlag.CHRISTMAS_MARKETS]: {
      collection: 'settings',
      documentId: 'christmas_markets_settings',
      enabledField: 'isEnabled',
      defaultEnabled: false,
    },
    [FeatureFlag.BUSINESS_EVENTS]: {
      collection: 'settings',
      documentId: 'business_events_settings',
      enabledField: 'isEnabled',
      defaultEnabled: true,
    },
    [FeatureFlag.CURATED_SPOTS_USER_RATINGS]: {
      collection: 'settings',
      documentId: 'curated_spots_user_ratings_settings',
      enabledField: 'isEnabled',
      defaultEnabled: false,
    },
    [FeatureFlag.DIRECT_CHAT]: {
      collection: 'settings',
      documentId: 'direct_chat_settings',
      enabledField: 'isEnabled',
      defaultEnabled: true,
    },
    [FeatureFlag.EASTER_EGG_HUNT]: {
      collection: 'easterEggHunt',
      documentId: 'feature-status',
      enabledField: 'isFeatureActive',
      defaultEnabled: false,
    },
    [FeatureFlag.TAXI_STANDS]: {
      collection: 'taxiStands',
      documentId: 'feature-status',
      enabledField: 'isFeatureActive',
      defaultEnabled: false,
    },
    [FeatureFlag.ADVENT_CALENDAR]: {
      collection: 'adventCalendar',
      documentId: 'feature-status',
      enabledField: 'isFeatureActive',
      defaultEnabled: false,
    },
  };

  constructor(
    private readonly firebaseService: FirebaseService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly domainEventBus: DomainEventBus,
  ) {}

  /** Returns all flags in one payload so clients can decide which features to show. */
  public async getAllFlags(): Promise<FeatureFlagsResponse> {
    const entries = await Promise.all(
      (Object.values(FeatureFlag) as FeatureFlag[]).map(async flag => [
        flag,
        await this.getFlag(flag),
      ]),
    );
    const byFlag = Object.fromEntries(entries) as Record<FeatureFlag, FeatureFlagSettings>;
    return {
      community: byFlag[FeatureFlag.COMMUNITY],
      kidsSpots: byFlag[FeatureFlag.KIDS_SPOTS],
      christmasMarkets: byFlag[FeatureFlag.CHRISTMAS_MARKETS],
      businessEvents: byFlag[FeatureFlag.BUSINESS_EVENTS],
      curatedSpotsUserRatings: byFlag[FeatureFlag.CURATED_SPOTS_USER_RATINGS],
      directChat: byFlag[FeatureFlag.DIRECT_CHAT],
      easterEggHunt: byFlag[FeatureFlag.EASTER_EGG_HUNT],
      taxiStands: byFlag[FeatureFlag.TAXI_STANDS],
      adventCalendar: byFlag[FeatureFlag.ADVENT_CALENDAR],
    };
  }

  public async getFlag(flag: FeatureFlag): Promise<FeatureFlagSettings> {
    const cacheKey = `${this.CACHE_KEY_PREFIX}${flag}`;
    const cached = await this.cacheManager.get<FeatureFlagSettings>(cacheKey);
    if (cached) {
      this.logger.debug(`Cache hit for feature flag ${flag}`);
      return cached;
    }
    this.logger.debug(`Cache miss for feature flag ${flag}, fetching from DB`);
    const settings = await this.getFromFirestore(flag);
    await this.cacheManager.set(cacheKey, settings, this.CACHE_TTL);
    return settings;
  }

  /**
   * Evaluates whether a feature flag is currently active, taking optional `startDate`
   * scheduling into account using the `Europe/Berlin` calendar date.
   */
  public async isFeatureActive(flag: FeatureFlag): Promise<boolean> {
    const settings = await this.getFlag(flag);
    if (!settings.isEnabled) {
      return false;
    }
    if (settings.startDate) {
      return DateTimeUtils.getBerlinDate() >= settings.startDate;
    }
    return true;
  }

  public async updateFlag(
    flag: FeatureFlag,
    isEnabled: boolean,
    updatedBy?: string,
    startDate?: string | null,
  ): Promise<FeatureFlagSettings> {
    this.logger.debug(
      `Updating feature flag ${flag}: isEnabled=${isEnabled}, startDate=${startDate}, updatedBy=${updatedBy}`,
    );
    const current = await this.getFromFirestore(flag);
    const resolvedStartDate =
      startDate === null ? undefined : startDate !== undefined ? startDate : current.startDate;
    const updated: FeatureFlagSettings = {
      id: current.id,
      isEnabled,
      ...(resolvedStartDate !== undefined && { startDate: resolvedStartDate }),
      updatedBy: updatedBy || current.updatedBy,
      updatedAt: new Date().toISOString(),
    };
    const saved = await this.saveToFirestore(flag, updated);
    await this.cacheManager.del(`${this.CACHE_KEY_PREFIX}${flag}`);
    this.logger.debug(`Feature flag ${flag} cache invalidated`);
    await this.domainEventBus.publish(DomainEvent.FEATURE_FLAG_CHANGED, {
      flag,
      isEnabled: saved.isEnabled,
      updatedBy: saved.updatedBy,
    });
    return saved;
  }

  private async getFromFirestore(flag: FeatureFlag): Promise<FeatureFlagSettings> {
    try {
      const definition = FeatureFlagsService.DEFINITIONS[flag];
      const db = this.firebaseService.getFirestore();
      const doc = await db.collection(definition.collection).doc(definition.documentId).get();
      if (!doc.exists) {
        return {
          id: definition.documentId,
          isEnabled: definition.defaultEnabled,
          updatedAt: new Date().toISOString(),
        };
      }
      return this.toSettings((doc.data() ?? {}) as Record<string, unknown>, doc.id, definition);
    } catch (error) {
      this.logger.error(`Error getting feature flag ${flag}: ${error.message}`);
      throw error;
    }
  }

  private async saveToFirestore(
    flag: FeatureFlag,
    settings: FeatureFlagSettings,
  ): Promise<FeatureFlagSettings> {
    try {
      const definition = FeatureFlagsService.DEFINITIONS[flag];
      const db = this.firebaseService.getFirestore();
      const payload: Record<string, unknown> = {
        id: settings.id,
        [definition.enabledField]: settings.isEnabled,
        updatedAt: settings.updatedAt,
        ...(settings.startDate !== undefined && { startDate: settings.startDate }),
        ...(settings.updatedBy !== undefined && { updatedBy: settings.updatedBy }),
      };
      await db
        .collection(definition.collection)
        .doc(definition.documentId)
        .set(toFirestoreData(payload));
      return settings;
    } catch (error) {
      this.logger.error(`Error saving feature flag ${flag}: ${error.message}`);
      throw error;
    }
  }

  private toSettings(
    data: Record<string, unknown>,
    id: string,
    definition: FeatureFlagDefinition,
  ): FeatureFlagSettings {
    const rawEnabled = data[definition.enabledField];
    return {
      id,
      isEnabled: typeof rawEnabled === 'boolean' ? rawEnabled : definition.defaultEnabled,
      ...(typeof data.startDate === 'string' && { startDate: data.startDate }),
      updatedAt: this.parseUpdatedAt(data.updatedAt),
      updatedBy:
        data.updatedBy === undefined || data.updatedBy === null
          ? undefined
          : String(data.updatedBy),
    };
  }

  private parseUpdatedAt(updatedAtRaw: unknown): string {
    if (
      updatedAtRaw &&
      typeof updatedAtRaw === 'object' &&
      'toDate' in updatedAtRaw &&
      typeof (updatedAtRaw as { toDate: () => Date }).toDate === 'function'
    ) {
      return (updatedAtRaw as { toDate: () => Date }).toDate().toISOString();
    }
    return String(updatedAtRaw ?? new Date().toISOString());
  }
}
