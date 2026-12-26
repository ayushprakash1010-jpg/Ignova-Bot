import { decodeEntities } from '../../../common/utils/decode-entities';

/**
 * Works out which publisher a post should credit in its "Source:" line.
 *
 * A source row's own name ("Six Sigma & Zero Defect Quality — GNews") is an
 * internal feed label and is never used here.
 */

/** Names readers know, by domain. Subdomains fall back to their parent domain. */
const KNOWN_PUBLISHERS: Record<string, string> = {
  // Indian business and trade press
  'economictimes.indiatimes.com': 'The Economic Times',
  'auto.economictimes.indiatimes.com': 'ET Auto',
  'cio.economictimes.indiatimes.com': 'ETCIO',
  'ciso.economictimes.indiatimes.com': 'ETCISO',
  'energy.economictimes.indiatimes.com': 'ET EnergyWorld',
  'government.economictimes.indiatimes.com': 'ET Government',
  'hr.economictimes.indiatimes.com': 'ET HRWorld',
  'infra.economictimes.indiatimes.com': 'ET Infra',
  'manufacturing.economictimes.indiatimes.com': 'ET Manufacturing',
  'timesofindia.indiatimes.com': 'The Times of India',
  'autocarpro.in': 'Autocar Professional',
  'business-standard.com': 'Business Standard',
  'cnbctv18.com': 'CNBC-TV18',
  'expressmobility.com': 'Express Mobility',
  'financialexpress.com': 'Financial Express',
  'fortuneindia.com': 'Fortune India',
  'hindustantimes.com': 'Hindustan Times',
  'ibef.org': 'IBEF',
  'indianexpress.com': 'The Indian Express',
  'livemint.com': 'Mint',
  'manufacturingtodayindia.com': 'Manufacturing Today India',
  'moneycontrol.com': 'Moneycontrol',
  'ndtv.com': 'NDTV',
  'ndtvprofit.com': 'NDTV Profit',
  'pib.gov.in': 'Press Information Bureau',
  'swarajyamag.com': 'Swarajya',
  'thehindu.com': 'The Hindu',
  'thehindubusinessline.com': 'The Hindu BusinessLine',
  'themachinemaker.com': 'Machine Maker',
  'zeebiz.com': 'Zee Business',
  // Operations, quality and industrial technology
  'automationworld.com': 'Automation World',
  'blog.gembaacademy.com': 'Gemba Academy',
  'blog.kainexus.com': 'KaiNexus',
  'controleng.com': 'Control Engineering',
  'iiot-world.com': 'IIoT World',
  'industryweek.com': 'IndustryWeek',
  'iot-analytics.com': 'IoT Analytics',
  'leanblog.org': 'Lean Blog',
  'manufacturingleadershipcouncil.com': 'Manufacturing Leadership Council',
  'mckinsey.com': 'McKinsey & Company',
  'plantengineering.com': 'Plant Engineering',
  'qualitydigest.com': 'Quality Digest',
  'smartindustry.com': 'Smart Industry',
  'themanufacturer.com': 'The Manufacturer',
  // Wires
  'bloomberg.com': 'Bloomberg',
  'reuters.com': 'Reuters',
};

/** Labels this app gives its own sources; none of them is a publisher. */
const INTERNAL_NAME = /ignova|\bgnews\b|google news|\bai hunter\b/i;

const MAX_NAME_LENGTH = 80;

export function isInternalSourceName(name: string): boolean {
  return INTERNAL_NAME.test(name);
}

export function hostnameOf(url?: string | null): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return undefined;
  }
}

/** The best-known name for a URL's domain, if it is on the list. */
export function knownPublisher(url?: string | null): string | undefined {
  let domain = hostnameOf(url);
  while (domain && domain.includes('.')) {
    if (KNOWN_PUBLISHERS[domain]) return KNOWN_PUBLISHERS[domain];
    domain = domain.slice(domain.indexOf('.') + 1);
  }
  return undefined;
}

/**
 * rss-parser option that keeps an item's whole <source> element. Without
 * `keepArray` it keeps the name only and drops the publisher's address.
 */
export const RSS_SOURCE_FIELD: [string, string, { keepArray: true }] = [
  'source',
  'source',
  { keepArray: true },
];

/** The publisher named in a Google News item's <source url="…"> element. */
export function googleNewsPublisher(source: unknown): {
  name?: string;
  url?: string;
} {
  const element = Array.isArray(source) ? source[0] : source;
  const name = typeof element === 'string' ? element : element?._;
  return {
    name:
      (typeof name === 'string' && decodeEntities(name).trim()) || undefined,
    url: element?.$?.url,
  };
}

/** Google News headlines end with " - Publisher"; drop it. */
export function stripPublisherSuffix(
  title: string,
  publisher?: string,
): string {
  const suffix = publisher ? ` - ${publisher}` : '';
  return suffix && title.endsWith(suffix)
    ? title.slice(0, -suffix.length).trim()
    : title.trim();
}

function usableName(name?: string | null): string | undefined {
  const clean = name?.replace(/\s+/g, ' ').trim();
  if (!clean || clean.length > MAX_NAME_LENGTH || isInternalSourceName(clean)) {
    return undefined;
  }
  return clean;
}

/** The name to store with a newly found article. */
export function resolvePublisher(article: {
  url: string;
  /** From the feed, e.g. Google News' <source>. */
  feedPublisher?: string | null;
  /** The page's own og:site_name. */
  siteName?: string | null;
}): string | undefined {
  return (
    knownPublisher(article.url) ??
    usableName(article.feedPublisher) ??
    usableName(article.siteName) ??
    newsHostname(article.url)
  );
}

/** Google News itself is only the messenger, so its hostname is not a credit. */
function newsHostname(url: string): string | undefined {
  const host = hostnameOf(url);
  return host === 'news.google.com' ? undefined : host;
}

/**
 * The publisher a post should credit, or null when it can't be told.
 * Articles saved before publishers were stored still resolve: the news hunter
 * kept the publisher in `author`, and the rest go by the article's own domain.
 */
export function publisherToCredit(article: {
  externalUrl: string;
  publisher?: string | null;
  author?: string | null;
  source?: { url?: string | null } | null;
}): string | null {
  const huntedAuthor = article.source?.url?.includes('ignova-hunter')
    ? article.author
    : undefined;
  return (
    resolvePublisher({
      url: article.externalUrl,
      feedPublisher: usableName(article.publisher) ?? huntedAuthor,
    }) ?? null
  );
}

/** Up to `limit` distinct publishers for a post that draws on several articles. */
export function publishersToCredit(
  articles: Array<Parameters<typeof publisherToCredit>[0]>,
  limit = 3,
): string[] {
  const names = articles
    .map(publisherToCredit)
    .filter((name): name is string => name !== null);
  return [...new Set(names)].slice(0, limit);
}
