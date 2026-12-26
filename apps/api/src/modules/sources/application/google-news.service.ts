import { Injectable } from '@nestjs/common';
import * as Parser from 'rss-parser';
import { decodeEntities } from '../../../common/utils/decode-entities';
import { googleNewsSearchUrl, parsePublishedAt } from '../domain/news-search';
import {
  RSS_SOURCE_FIELD,
  googleNewsPublisher,
  stripPublisherSuffix,
} from '../domain/publisher';
import { isWorthReading } from '../domain/story-filter';

export interface NewsStory {
  title: string;
  /** A news.google.com link; ArticleExtractorService finds the publisher's page. */
  url: string;
  publisher?: string;
  publishedAt: Date;
}

/** Searches Google News through its public RSS feeds, which cost nothing. */
@Injectable()
export class GoogleNewsService {
  private readonly rssParser = new Parser<
    Record<string, unknown>,
    { source?: unknown }
  >({ customFields: { item: [RSS_SOURCE_FIELD as never] } });

  /** Stories worth reading from the last `days` days, best match first. */
  async search(query: string, days: number): Promise<NewsStory[]> {
    const feed = await this.rssParser.parseURL(
      googleNewsSearchUrl(query, days),
    );
    return feed.items
      .flatMap((item) => {
        if (!item.title || !item.link) return [];
        const publisher = googleNewsPublisher(item.source);
        return {
          title: stripPublisherSuffix(
            decodeEntities(item.title),
            publisher.name,
          ),
          url: item.link,
          publisher: publisher.name,
          publisherUrl: publisher.url,
          publishedAt: parsePublishedAt(item.pubDate),
        };
      })
      .filter((story) => isWorthReading(story, days))
      .map(({ title, url, publisher, publishedAt }) => ({
        title,
        url,
        publisher,
        publishedAt,
      }));
  }
}
