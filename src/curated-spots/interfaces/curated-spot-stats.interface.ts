export interface CuratedSpotStats {
  readonly total: number;
  readonly active: number;
  readonly pending: number;
  readonly kidsSpots: number;
  readonly totalUserRatings: number;
  readonly averageAdminRating: number | null;
  readonly averageUserRating: number | null;
}
