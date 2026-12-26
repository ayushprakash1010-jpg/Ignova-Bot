import { isAxiosError } from "axios";

/**
 * Returns the message from an API error response ({ error: "..." } from the
 * Nest exception filter), or the fallback when there is none. A server that
 * didn't answer at all is said to be so: the free plan stops it when idle.
 */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (!isAxiosError(err)) return fallback;
  if (!err.response) {
    return `${fallback} The server didn't answer. It may still be starting, so try again in a minute.`;
  }
  const data = err.response.data as
    { error?: unknown; message?: unknown } | undefined;
  const detail = data?.error ?? data?.message;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) return detail.join(", ");
  return fallback;
}
