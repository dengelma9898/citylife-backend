/**
 * Canonical identifiers for in-process domain events published via `DomainEventBus`.
 */
export enum DomainEvent {
  PASS_SCANNED = 'pass.scanned',
  EVENT_CATEGORY_CHANGED = 'event-category.changed',
  BUSINESS_CATEGORY_CHANGED = 'business-category.changed',
  KEYWORD_CHANGED = 'keyword.changed',
  DOWNTIME_CHANGED = 'downtime.changed',
  APP_VERSION_CHANGED = 'app-version.changed',
  FEATURE_FLAG_CHANGED = 'feature-flag.changed',
}
