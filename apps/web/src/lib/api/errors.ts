import { isAxiosError } from "axios";

/**
 * Returns the message from an API error response ({ error: "..." } from the
 * Nest exception filter), or the fallback when there is none.
 */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (isAxiosError(err)) {
    const data = err.response?.data as
      { error?: unknown; message?: unknown } | undefined;
    const detail = data?.error ?? data?.message;
    if (typeof detail === "string" && detail.trim()) return detail;
    if (Array.isArray(detail) && detail.length > 0) return detail.join(", ");
  }
  return fallback;
}
