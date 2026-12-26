import { Injectable, Logger } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { SsrfGuardService } from '../../../../common/security/ssrf-guard.service';
import { decodeEntities } from '../../../../common/utils/decode-entities';
import { ExtractedArticle } from './rss.adapter';
import { fetchText } from './fetch-text';

const HTML_ACCEPT =
  'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8';
/** Links followed per index page, to avoid timeouts and bot blocks. */
const MAX_INDEX_LINKS = 5;

@Injectable()
export class WebAdapter {
  private readonly logger = new Logger(WebAdapter.name);

  constructor(private readonly ssrfGuard: SsrfGuardService) {}

  async fetch(source: {
    url: string;
    config?: any;
  }): Promise<ExtractedArticle[]> {
    const config =
      typeof source.config === 'object' && source.config !== null
        ? (source.config as any)
        : {};
    if (config.isIndexPage) {
      return this.fetchIndex(source.url, config.linkSelector);
    }
    return this.fetchUrl(source.url);
  }

  /** Reads the newest pages linked from an index page. */
  async fetchIndex(
    url: string,
    linkSelector?: string,
  ): Promise<ExtractedArticle[]> {
    const $ = cheerio.load(await fetchText(this.ssrfGuard, url, HTML_ACCEPT));

    let links: string[] = [];
    $(linkSelector || 'a').each((_, el) => {
      const href = $(el).attr('href');
      if (href) {
        try {
          const absoluteUrl = new URL(href, url).href;
          if (absoluteUrl.startsWith('http')) {
            links.push(absoluteUrl);
          }
        } catch {
          // ignore invalid urls
        }
      }
    });

    links = [...new Set(links)];
    if (!linkSelector) {
      links = links.filter(
        (l) =>
          l.length > url.length + 5 &&
          !l.includes('#') &&
          !l.toLowerCase().includes('login') &&
          !l.toLowerCase().includes('contact'),
      );
    }

    this.logger.log(
      `Found ${links.length} links on index page ${url}, reading up to ${MAX_INDEX_LINKS}`,
    );
    return this.fetchAll(links.slice(0, MAX_INDEX_LINKS));
  }

  /**
   * Reads several pages. One bad page is skipped; if every page fails, the last
   * reason is thrown so the crawl doesn't look like a quiet day.
   */
  async fetchAll(urls: string[]): Promise<ExtractedArticle[]> {
    const articles: ExtractedArticle[] = [];
    let lastError: Error | undefined;
    for (const url of urls) {
      try {
        articles.push(...(await this.fetchUrl(url)));
      } catch (e: any) {
        lastError = e;
        this.logger.warn(`Failed to fetch linked page ${url}: ${e.message}`);
      }
    }
    if (articles.length === 0 && lastError) {
      throw new Error(`None of its pages could be read. ${lastError.message}`);
    }
    return articles;
  }

  async fetchUrl(url: string): Promise<ExtractedArticle[]> {
    const $ = cheerio.load(await fetchText(this.ssrfGuard, url, HTML_ACCEPT));

    $('nav, footer, aside, .ad, .ads, script, style, noscript').remove();

    let mainContent = $('article').text();
    if (!mainContent || mainContent.trim().length === 0) {
      mainContent = $('main').text();
    }
    if (!mainContent || mainContent.trim().length === 0) {
      mainContent = $('body').text();
    }

    const title = $('title').text() || 'Untitled';

    // Extract OG image — cheerio already parsed the full HTML, no extra request needed
    const imageUrl =
      $('meta[property="og:image"]').attr('content') ||
      $('meta[name="twitter:image"]').attr('content') ||
      $('meta[property="og:image:url"]').attr('content') ||
      undefined;

    return [
      {
        title: decodeEntities(title).trim(),
        url: url,
        publisher: $('meta[property="og:site_name"]').attr('content')?.trim(),
        rawText: mainContent.trim().replace(/\s+/g, ' '),
        publishedAt: new Date(),
        imageUrl,
      },
    ];
  }
}
