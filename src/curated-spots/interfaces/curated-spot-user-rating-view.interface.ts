/**
 * Single user rating view returned for the authenticated user on a curated spot.
 */
export interface CuratedSpotUserRatingView {
  readonly score: number;
  readonly ratedAt: string;
}
