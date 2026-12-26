/**
 * The request went out but no answer came back, so the post may be live.
 * Sending it again without looking could publish it twice.
 */
export class UnknownOutcomeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnknownOutcomeError';
  }
}

export const CHECK_PAGE_FIRST =
  'The post may already be live, so check LinkedIn before sending it again.';

/** With these, the connection was never made, so nothing was sent. */
const NEVER_CONNECTED = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'ERR_INVALID_URL',
]);

/** Turns a failed fetch that publishes a post into an error that says what is known. */
export function sendError(err: any, target: string): Error {
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return new UnknownOutcomeError(
      `${target} did not answer in time. ${CHECK_PAGE_FIRST}`,
    );
  }
  const code: string | undefined = err?.cause?.code ?? err?.code;
  if (code && NEVER_CONNECTED.has(code)) {
    return new Error(`Could not reach ${target} (${code}). Nothing was sent.`);
  }
  return new UnknownOutcomeError(
    `The connection to ${target} broke off (${code ?? err?.message}). ${CHECK_PAGE_FIRST}`,
  );
}
