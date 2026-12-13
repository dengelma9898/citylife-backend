export interface EventStats {
  readonly total: number;
  readonly active: number;
  readonly pending: number;
  readonly totalFavorites: number;
  readonly averageFavorites: number | null;
}
