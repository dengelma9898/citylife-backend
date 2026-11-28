/**
 * One feature flag as stored in Firestore and returned by the API.
 */
export interface FeatureFlagSettings {
  id: string;
  isEnabled: boolean;
  startDate?: string;
  updatedAt: string;
  updatedBy?: string;
}

/** All feature flags in one response, keyed for direct client access. */
export interface FeatureFlagsResponse {
  community: FeatureFlagSettings;
  kidsSpots: FeatureFlagSettings;
  christmasMarkets: FeatureFlagSettings;
  businessEvents: FeatureFlagSettings;
  curatedSpotsUserRatings: FeatureFlagSettings;
  directChat: FeatureFlagSettings;
  easterEggHunt: FeatureFlagSettings;
  taxiStands: FeatureFlagSettings;
  adventCalendar: FeatureFlagSettings;
}
