/**
 * Shared CORS request and response header configuration used by bootstrap and HTTP integration tests.
 */
export const CORS_HEADERS: {
  readonly allowedHeaders: readonly string[];
  readonly exposedHeaders: readonly string[];
} = {
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'If-None-Match'],
  exposedHeaders: ['ETag'],
};
