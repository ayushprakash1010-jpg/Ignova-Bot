import { SetMetadata } from '@nestjs/common';

export const REQUEST_TIMEOUT_KEY = 'request-timeout';

/** Gives a slow endpoint (one that waits for AI) longer than the usual 30 seconds. */
export const RequestTimeout = (ms: number) =>
  SetMetadata(REQUEST_TIMEOUT_KEY, ms);
