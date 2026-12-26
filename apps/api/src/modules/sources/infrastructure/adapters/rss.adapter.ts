import { Injectable } from '@nestjs/common';
import * as Parser from 'rss-parser';
import { SsrfGuardService } from '../../../../common/security/ssrf-guard.service';
import { decodeEntities } from '../../../../common/utils/decode-entities';
import { RSS_SOURCE_FIELD, googleNewsPublisher } from '../../domain/publisher';
import { fetchText } from './fetch-text';

export interface ExtractedArticle {
  title: string;
  url: string;
  author?: string;
  /** Named by the feed itself; only aggregators such as Google News do this. */
  publisher?: string;
  publisherUrl?: string;
  publishedAt?: Date;
  rawText?: string;
  imageUrl?: string; // OG image or RSS media thumbnail
}

@Injectable()
export class RssAdapter {
  private readonly parser = new Parser({
    customFields: {
      item: [
        RSS_SOURCE_FIELD,
        // Common image fields
        ['media:content', 'mediaContent', { keepArray: false }],
        ['media:thumbnail', 'mediaThumbnail', { keepArray: false }],
        ['enclosure', 'enclosure', { keepArray: false }],
      ],
    },
  });

  constructor(private readonly ssrfGuard: SsrfGuardService) {}

  /** Throws when the feed can't be downloaded or read, so the crawl shows as failed. */
  async fetch(source: {
    url: string;
    config?: any;
  }): Promise<ExtractedArticle[]> {
    const xml = await fetchText(
      this.ssrfGuard,
      source.url,
      'application/rss+xml, application/xml, application/atom+xml, text/xml, text/html, */*',
    );

    let feed: Awaited<ReturnType<typeof this.parser.parseString>>;
    try {
      feed = await this.parser.parseString(xml);
    } catch (err: any) {
      const looksLikePage = /<html[\s>]/i.test(xml.slice(0, 2000));
      throw new Error(
        looksLikePage
          ? 'This address returns a web page, not an RSS or Atom feed'
          : `The feed is not valid XML: ${String(err?.message).split('\n')[0]}`,
      );
    }

    return feed.items
      .map((item: any) => {
        const publisher = googleNewsPublisher(item.source);
        const author = item.creator || item.author;
        const text = item.contentSnippet || item.content || item.title;
        return {
          title: decodeEntities(item.title || 'Untitled'),
          url: item.link || '',
          author: typeof author === 'string' ? decodeEntities(author) : author,
          publisher: publisher.name,
          publisherUrl: publisher.url,
          publishedAt: item.pubDate ? new Date(item.pubDate) : undefined,
          rawText: text && decodeEntities(text),
          imageUrl: this.extractImageFromItem(item),
        };
      })
      .filter((a) => a.url); // Must have a URL
  }

  /** Extracts the best available image URL from an RSS feed item */
  private extractImageFromItem(item: any): string | undefined {
    // 1. media:content (most common in news RSS feeds like Hindu BusinessLine, ET)
    if (item.mediaContent?.$?.url) return item.mediaContent.$.url;
    // 2. media:thumbnail
    if (item.mediaThumbnail?.$?.url) return item.mediaThumbnail.$.url;
    // 3. enclosure (used by some feeds for attachments)
    if (item.enclosure?.url && item.enclosure?.type?.startsWith('image/')) {
      return item.enclosure.url;
    }
    // 4. itunes:image (podcasts/some feeds)
    return item['itunes:image']?.href;
  }
}
