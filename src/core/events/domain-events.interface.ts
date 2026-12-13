import type { FeatureFlag } from '../../feature-flags/domain/enums/feature-flag.enum';
import { DomainEvent } from './domain-event.enum';

export type EntityChangeAction = 'created' | 'updated' | 'deleted';

export type AppVersionChangeAction =
  'minimum-version-updated' | 'changelog-created' | 'changelog-updated' | 'changelog-deleted';

/**
 * Self-contained snapshot emitted after a partner records a City Pass scan.
 */
export interface PassScannedEvent {
  readonly businessId: string;
  readonly businessName: string;
  readonly customerId: string;
  readonly userId?: string;
  readonly scannedAt: string;
  readonly benefit: string;
  readonly price?: number | null;
  readonly numberOfPeople?: number | null;
  readonly additionalInfo?: string | null;
}

export interface EventCategoryChangedEvent {
  readonly action: EntityChangeAction;
  readonly categoryId: string;
}

export interface BusinessCategoryChangedEvent {
  readonly action: EntityChangeAction;
  readonly categoryId: string;
}

export interface KeywordChangedEvent {
  readonly action: EntityChangeAction;
  readonly keywordId: string;
}

export interface DowntimeChangedEvent {
  readonly isDowntime: boolean;
}

export interface AppVersionChangedEvent {
  readonly action: AppVersionChangeAction;
  readonly version: string;
}

export interface FeatureFlagChangedEvent {
  readonly flag: FeatureFlag;
  readonly isEnabled: boolean;
  readonly updatedBy?: string;
}

/**
 * Compile-time mapping between each `DomainEvent` key and its payload contract.
 */
export interface DomainEventMap {
  readonly [DomainEvent.PASS_SCANNED]: PassScannedEvent;
  readonly [DomainEvent.EVENT_CATEGORY_CHANGED]: EventCategoryChangedEvent;
  readonly [DomainEvent.BUSINESS_CATEGORY_CHANGED]: BusinessCategoryChangedEvent;
  readonly [DomainEvent.KEYWORD_CHANGED]: KeywordChangedEvent;
  readonly [DomainEvent.DOWNTIME_CHANGED]: DowntimeChangedEvent;
  readonly [DomainEvent.APP_VERSION_CHANGED]: AppVersionChangedEvent;
  readonly [DomainEvent.FEATURE_FLAG_CHANGED]: FeatureFlagChangedEvent;
}
