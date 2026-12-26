import { ConfigService } from '@nestjs/config';
import { isProduction } from './runtime-mode';

const DEFAULT_WEB_URL = 'https://ignova-bot.vercel.app';
const COVER_PATH = '/api/og';

const PROCESS_ENV = {
  get: (key: string) => process.env[key],
} as Pick<ConfigService, 'get'>;

/**
 * The web app's public address, which Make.com and LinkedIn download images
 * from. In production a FRONTEND_URL that isn't https is ignored: a cover on
 * localhost would never reach LinkedIn.
 */
export function webBaseUrl(
  config: Pick<ConfigService, 'get'> = PROCESS_ENV,
): string {
  const configured = config
    .get<string>('FRONTEND_URL')
    ?.trim()
    .replace(/\/+$/, '');
  const usable =
    configured && (configured.startsWith('https://') || !isProduction(config));
  return usable ? configured : DEFAULT_WEB_URL;
}

export interface CoverOptions {
  title: string;
  topic?: string | null;
  /** Picks the photo and layout. Without it, the title decides. */
  seed?: string | number | null;
}

/** Full URL of the IGNOVA cover image for a headline. */
export function buildCoverUrl(
  baseUrl: string,
  { title, topic, seed }: CoverOptions,
): string {
  const params = [`title=${encodeURIComponent(title)}`];
  if (topic) params.push(`topic=${encodeURIComponent(topic)}`);
  if (seed !== undefined && seed !== null && seed !== '') {
    params.push(`seed=${encodeURIComponent(String(seed))}`);
  }
  return `${baseUrl}${COVER_PATH}?${params.join('&')}`;
}

/**
 * Turns an image reference into an https URL that Make.com can download, or
 * null when that isn't possible (a data: URL, plain http, a private address).
 *
 * - A path such as `/api/og?title=…` becomes a full URL on the web app.
 * - A cover link made on a preview or local address moves to the public one,
 *   since previews can sit behind a login.
 */
export function toPublicImageUrl(
  value: string | null | undefined,
  baseUrl: string,
): string | null {
  const raw = value?.trim();
  if (!raw) return null;

  let url: URL;
  try {
    // Two slashes would switch to another host, so they aren't a path.
    url = new URL(raw, raw.startsWith('//') ? undefined : `${baseUrl}/`);
  } catch {
    return null;
  }

  const base = new URL(baseUrl);
  if (url.pathname === COVER_PATH) {
    url = new URL(`${url.pathname}${url.search}`, base);
  }

  // The configured web address is always allowed, so covers also work locally.
  if (url.origin === base.origin) return url.toString();
  if (url.protocol !== 'https:' || !isPublicHost(url.hostname)) return null;
  return url.toString();
}

function isPublicHost(hostname: string): boolean {
  return (
    hostname.includes('.') &&
    !/^[\d.]+$/.test(hostname) &&
    !hostname.startsWith('[') &&
    !hostname.endsWith('.local') &&
    !hostname.endsWith('.internal')
  );
}
