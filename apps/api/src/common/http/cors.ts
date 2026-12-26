import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

/** Always allowed, whatever the environment says. */
const DEFAULT_ORIGINS = [
  'http://localhost:3000',
  'https://ignova-bot.vercel.app',
  'https://ignovaconsulting.com',
  'https://www.ignovaconsulting.com',
];

/**
 * Sites that may call the API from a browser: the defaults, FRONTEND_URL, and
 * CORS_ORIGINS, a comma-separated list for extras such as a Vercel preview.
 */
export function allowedOrigins(env: {
  frontendUrl?: string;
  corsOrigins?: string;
}): Set<string> {
  const configured = [env.frontendUrl, ...(env.corsOrigins ?? '').split(',')]
    .map((value) => originOf(value))
    .filter((origin): origin is string => origin !== null);
  return new Set([...DEFAULT_ORIGINS, ...configured]);
}

/** "https://site.example/" and "https://site.example/page" are both that site. */
function originOf(value?: string): string | null {
  try {
    const url = new URL(value?.trim() ?? '');
    return /^https?:$/.test(url.protocol) ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * Other sites get an answer without CORS headers, which browsers block. Raising
 * an error here instead would turn each of their requests into a 500.
 */
export function corsOptions(origins: Set<string>): CorsOptions {
  return {
    origin: (origin: string | undefined, callback) =>
      callback(null, !origin || origins.has(origin)),
    credentials: true,
  };
}
