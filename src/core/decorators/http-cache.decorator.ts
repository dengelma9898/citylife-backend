import { CustomDecorator, SetMetadata } from '@nestjs/common';

export const HTTP_CACHE_KEY = 'httpCache';

/**
 * Opts a controller method or class into conditional HTTP caching via weak ETags.
 */
export const HttpCache = (): CustomDecorator<string> => SetMetadata(HTTP_CACHE_KEY, true);
