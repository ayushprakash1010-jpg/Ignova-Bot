import { Injectable, Logger } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { SsrfGuardService } from '../../../../common/security/ssrf-guard.service';
import { ExtractedArticle } from './rss.adapter';
import { WebAdapter } from './web.adapter';
import { fetchText } from './fetch-text';

/** Sitemaps usually list the newest pages first. */
const MAX_SITEMAP_PAGES = 10;

@Injectable()
export class SitemapAdapter {
  private readonly logger = new Logger(SitemapAdapter.name);

  constructor(
    private readonly ssrfGuard: SsrfGuardService,
    private readonly webAdapter: WebAdapter,
  ) {}

  async fetch(source: {
    url: string;
    config?: any;
  }): Promise<ExtractedArticle[]> {
    this.ssrfGuard.assertSafeUrl(source.url);

    const xml = await fetchText(source.url, 'application/xml, text/xml, */*');
    const $ = cheerio.load(xml, { xmlMode: true });

    // <loc> tags contain the URLs
    const urls = $('loc')
      .toArray()
      .map((el) => $(el).text().trim())
      .filter(Boolean);
    if (urls.length === 0) {
      throw new Error('This address has no sitemap links');
    }

    this.logger.log(
      `Found ${urls.length} URLs in sitemap, reading up to ${MAX_SITEMAP_PAGES}`,
    );
    return this.webAdapter.fetchAll(urls.slice(0, MAX_SITEMAP_PAGES));
  }
}
