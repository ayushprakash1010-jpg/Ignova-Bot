import type { SsrfGuardService } from '../../../../common/security/ssrf-guard.service';

const FETCH_TIMEOUT_MS = 15000;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * Downloads a page or feed as text. Throws with a message an editor can act on,
 * because the crawl worker shows it on the source's card.
 */
export async function fetchText(
  guard: SsrfGuardService,
  url: string,
  accept: string,
): Promise<string> {
  let response: Response;
  try {
    response = await guard.fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: accept },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (response.ok) return await response.text();
  } catch (err: any) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new Error(
        `The site did not answer within ${FETCH_TIMEOUT_MS / 1000} seconds`,
      );
    }
    throw new Error(
      `Could not reach the site: ${err?.cause?.message || err?.message}`,
    );
  }

  if (response.status === 401 || response.status === 403) {
    throw new Error(
      `The site refuses automated reading (HTTP ${response.status})`,
    );
  }
  if (response.status === 404 || response.status === 410) {
    throw new Error(`Nothing at this address (HTTP ${response.status})`);
  }
  throw new Error(`The site answered with an error (HTTP ${response.status})`);
}
