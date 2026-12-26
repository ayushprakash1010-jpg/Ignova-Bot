import { IgnovaTopicKey } from '@ignova/shared-types';
import { googleNewsSearchUrl, storyWindowDays } from './news-search';

/**
 * The feeds this app comes with. `prisma db seed` and "Update recommended
 * sources" on the Sources page both apply this list to the database, so change
 * it here rather than in either of them.
 *
 * Open a new feed in a browser first: many sites that show one in public refuse
 * automated reading, and some refuse only Render's servers. Every feed below
 * returned valid XML on 25 or 26 December 2026.
 */
export interface CatalogSource {
  /** Matches an existing row even after its URL changes, so avoid renaming. */
  name: string;
  url: string;
  category: 'NEWS' | 'RESEARCH';
  tags: IgnovaTopicKey[];
  /** 0 to 10. The analyzer is told how reliable the source usually is. */
  trustScore: number;
}

export interface RetiredSource {
  name: string;
  url: string;
  /** Shown on the source's card. */
  reason: string;
}

/** A Google News search, limited to the window of its topics. */
function search(query: string, tags: IgnovaTopicKey[]): string {
  return googleNewsSearchUrl(query, storyWindowDays(tags));
}

function industryWeek(section: string): string {
  const input = encodeURIComponent(JSON.stringify({ sectionAlias: section }));
  return `https://www.industryweek.com/__rss/website-scheduled-content.xml?input=${input}`;
}

export const SOURCE_CATALOG: readonly CatalogSource[] = [
  // Manufacturing in India
  {
    name: 'Economic Times — Industry & Manufacturing',
    url: 'https://economictimes.indiatimes.com/industry/rssfeeds/13352306.cms',
    category: 'NEWS',
    tags: ['MANUFACTURING_IN_INDIA', 'INDUSTRY_4_0'],
    trustScore: 9.2,
  },
  {
    name: 'ET Manufacturing',
    url: 'https://manufacturing.economictimes.indiatimes.com/rss/recentstories',
    category: 'NEWS',
    tags: ['MANUFACTURING_IN_INDIA', 'INDUSTRY_4_0', 'BUILDING_LEADERS'],
    trustScore: 9.2,
  },
  {
    // Through Google News: its own feed refuses Render with HTTP 403.
    name: 'ET Auto — Components',
    url: search('site:auto.economictimes.indiatimes.com/news/auto-components', [
      'MANUFACTURING_IN_INDIA',
    ]),
    category: 'NEWS',
    tags: ['MANUFACTURING_IN_INDIA'],
    trustScore: 9,
  },
  {
    name: 'Machine Maker',
    url: 'https://themachinemaker.com/feed',
    category: 'NEWS',
    tags: ['MANUFACTURING_IN_INDIA', 'INDUSTRY_4_0'],
    trustScore: 8,
  },
  {
    name: 'Business Standard — Industry',
    url: search('site:business-standard.com India manufacturing factory PLI', [
      'MANUFACTURING_IN_INDIA',
    ]),
    category: 'NEWS',
    tags: ['MANUFACTURING_IN_INDIA'],
    trustScore: 9,
  },
  {
    name: 'Make in India & PLI Manufacturing — GNews',
    url: search(
      '"Make in India" OR "PLI scheme" OR "new manufacturing plant" India',
      ['MANUFACTURING_IN_INDIA'],
    ),
    category: 'NEWS',
    tags: ['MANUFACTURING_IN_INDIA'],
    trustScore: 8.5,
  },
  {
    name: 'Consulting Operations Insights — GNews',
    url: search(
      '(McKinsey OR BCG OR Bain OR Deloitte) manufacturing operations India',
      ['INDUSTRY_4_0'],
    ),
    category: 'RESEARCH',
    tags: ['MANUFACTURING_IN_INDIA', 'INDUSTRY_4_0', 'BUILDING_LEADERS'],
    trustScore: 9.2,
  },

  // Industry 4.0
  {
    name: 'Smart Industry',
    url: 'https://www.smartindustry.com/__rss/website-scheduled-content.xml?input=%7B%22sectionAlias%22%3A%22home%22%7D',
    category: 'NEWS',
    tags: ['INDUSTRY_4_0', 'IOT_IMPLEMENTATION'],
    trustScore: 8.5,
  },
  {
    name: 'Manufacturing Leadership Council',
    url: 'https://manufacturingleadershipcouncil.com/feed/',
    category: 'RESEARCH',
    tags: ['INDUSTRY_4_0', 'BUILDING_LEADERS'],
    trustScore: 9,
  },
  {
    name: 'Industry 4.0 & Smart Factory India — GNews',
    url: search(
      '"Industry 4.0" OR "smart factory" OR "digital twin" manufacturing India',
      ['INDUSTRY_4_0'],
    ),
    category: 'NEWS',
    tags: ['INDUSTRY_4_0'],
    trustScore: 8.5,
  },
  {
    name: 'WEF Lighthouse & Factory Automation — GNews',
    url: search(
      '"Global Lighthouse Network" OR "smart manufacturing" robotics plant',
      ['INDUSTRY_4_0'],
    ),
    category: 'RESEARCH',
    tags: ['INDUSTRY_4_0'],
    trustScore: 9,
  },

  // IoT implementation
  {
    name: 'IIoT World',
    url: 'https://www.iiot-world.com/feed/',
    category: 'NEWS',
    tags: ['IOT_IMPLEMENTATION'],
    trustScore: 8.5,
  },
  {
    name: 'IoT Analytics',
    url: 'https://iot-analytics.com/feed/',
    category: 'RESEARCH',
    tags: ['IOT_IMPLEMENTATION'],
    trustScore: 9,
  },
  {
    name: 'Plant Engineering',
    url: 'https://www.plantengineering.com/feed/',
    category: 'NEWS',
    tags: ['IOT_IMPLEMENTATION'],
    trustScore: 9,
  },
  {
    name: 'Industrial IoT & Predictive Maintenance — GNews',
    url: search(
      '"Industrial IoT" OR "IIoT" OR "predictive maintenance" manufacturing plant',
      ['IOT_IMPLEMENTATION'],
    ),
    category: 'NEWS',
    tags: ['IOT_IMPLEMENTATION'],
    trustScore: 8.5,
  },
  {
    name: 'Plant OEE, PLC & SCADA Telemetry — GNews',
    url: search('"OEE" OR "SCADA" OR "edge computing" manufacturing factory', [
      'IOT_IMPLEMENTATION',
    ]),
    category: 'NEWS',
    tags: ['IOT_IMPLEMENTATION'],
    trustScore: 8.2,
  },

  // Lean manufacturing
  {
    name: 'IndustryWeek — Continuous Improvement',
    url: industryWeek('operations/continuous-improvement'),
    category: 'NEWS',
    tags: ['LEAN_MANUFACTURING'],
    trustScore: 9,
  },
  {
    name: 'Gemba Academy',
    url: 'https://blog.gembaacademy.com/feed/',
    category: 'RESEARCH',
    tags: ['LEAN_MANUFACTURING'],
    trustScore: 9,
  },
  {
    name: 'KaiNexus — Continuous Improvement',
    url: 'https://blog.kainexus.com/rss.xml',
    category: 'RESEARCH',
    tags: ['LEAN_MANUFACTURING'],
    trustScore: 8.5,
  },
  {
    name: 'Lean Blog',
    url: 'https://www.leanblog.org/feed/',
    category: 'RESEARCH',
    tags: ['LEAN_MANUFACTURING', 'BUILDING_LEADERS'],
    trustScore: 8.5,
  },
  {
    name: 'Lean Manufacturing & Kaizen — GNews',
    url: search(
      '"lean manufacturing" OR "kaizen" OR "value stream mapping" factory productivity',
      ['LEAN_MANUFACTURING'],
    ),
    category: 'NEWS',
    tags: ['LEAN_MANUFACTURING'],
    trustScore: 8,
  },

  // Six Sigma
  {
    name: 'Quality Digest',
    url: 'https://www.qualitydigest.com/rss.xml',
    category: 'NEWS',
    tags: ['SIX_SIGMA'],
    trustScore: 9,
  },
  {
    name: 'Six Sigma & Zero Defect Quality — GNews',
    url: search(
      '("Six Sigma" OR DMAIC OR "process capability" OR "statistical process control" OR "zero defect") (plant OR factory OR manufacturing)',
      ['SIX_SIGMA'],
    ),
    category: 'NEWS',
    tags: ['SIX_SIGMA'],
    trustScore: 8,
  },

  // Building leaders for tomorrow
  {
    name: 'IndustryWeek — Leadership',
    url: industryWeek('leadership'),
    category: 'NEWS',
    tags: ['BUILDING_LEADERS'],
    trustScore: 9,
  },
  {
    name: 'Industrial Leadership & Skilling India — GNews',
    url: search(
      '("plant head" OR "plant manager" OR "frontline leaders" OR "shop floor") (training OR leadership) India',
      ['BUILDING_LEADERS'],
    ),
    category: 'NEWS',
    tags: ['BUILDING_LEADERS'],
    trustScore: 8.2,
  },
];

export const RETIRED_SOURCES: readonly RetiredSource[] = [
  {
    name: 'Mint (Livemint) — Industry',
    url: 'https://www.livemint.com/rss/industry',
    reason: 'Few of its stories are about plants or operations.',
  },
  {
    name: 'The Hindu BusinessLine — Companies',
    url: 'https://www.thehindubusinessline.com/companies/?service=rss',
    reason: 'Few of its stories are about plants or operations.',
  },
  {
    name: 'Lean Enterprise Institute (LEI)',
    url: 'https://www.lean.org/feed/',
    reason: 'The site refuses automated reading.',
  },
];
