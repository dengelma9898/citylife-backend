/**
 * Toggleable product features. Clients read these flags to decide what to show or hide;
 * routes decorated with `@RequireFeatureFlag(...)` also enforce them server-side.
 */
export enum FeatureFlag {
  COMMUNITY = 'community',
  KIDS_SPOTS = 'kids-spots',
  CHRISTMAS_MARKETS = 'christmas-markets',
  BUSINESS_EVENTS = 'business-events',
  CURATED_SPOTS_USER_RATINGS = 'curated-spots-user-ratings',
  DIRECT_CHAT = 'direct-chat',
  EASTER_EGG_HUNT = 'easter-egg-hunt',
  TAXI_STANDS = 'taxi-stands',
  ADVENT_CALENDAR = 'advent-calendar',
}
