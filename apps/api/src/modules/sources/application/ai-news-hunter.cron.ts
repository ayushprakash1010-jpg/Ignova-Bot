import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { LlmService } from '../../llm/llm.service';
import {
  DeduplicationEngine,
  titleSimilarity,
  titleWords,
} from './deduplication.engine';
import { ArticleExtractorService } from './article-extractor.service';
import { Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { QUEUES } from '../../../infrastructure/queue/queue.constants';
import { ArticleTopic } from '@prisma/client';
import {
  IGNOVA_TOPICS,
  IGNOVA_TOPIC_KEYS,
  IgnovaTopicKey,
} from '@ignova/shared-types';
import * as Parser from 'rss-parser';
import { z } from 'zod';
import { buildCoverUrl, webBaseUrl } from '../../../common/utils/cover-url';
import { DAY_MS } from '../../../common/utils/ist-time';
import { usesExternalCron } from '../../../common/utils/runtime-mode';
import { JobRunService } from '../../job-runs/application/job-run.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import {
  HUNTER_SEARCHES,
  STORY_WINDOW_DAYS,
  googleNewsSearchUrl,
} from '../domain/news-search';
import {
  RSS_SOURCE_FIELD,
  googleNewsPublisher,
  resolvePublisher,
  stripPublisherSuffix,
} from '../domain/publisher';
import { isBlockedPublisher, isWorthReading } from '../domain/story-filter';

/** Stories shown to the AI per topic, newest first. */
const MAX_CANDIDATES = 25;
/** Stories saved per topic and run. */
const MAX_PICKS = 2;
/** Headlines this alike are the same story from another publisher. */
const SAME_STORY = 0.72;
/** A page with less text than this is a teaser or a login wall. */
const MIN_ARTICLE_CHARS = 200;
const HUNTER_URL = 'https://news.google.com/ignova-hunter';

interface HunterCandidate {
  title: string;
  url: string;
  publisher?: string;
  publishedAt: Date;
}

/** What is already in the inbox, so the AI isn't asked about it again. */
interface KnownStories {
  urls: Set<string>;
  titles: Array<Set<string>>;
}

/** The feed's publish date, or now if it is missing, invalid or in the future. */
export function parsePublishedAt(value?: string, now = new Date()): Date {
  const date = value ? new Date(value) : null;
  const valid =
    date &&
    !Number.isNaN(date.getTime()) &&
    date.getTime() <= now.getTime() + DAY_MS;
  return valid ? date : now;
}

const picksSchema = z.object({
  picks: z
    .array(
      z.object({
        story: z.number().int().describe('The number of the story in the list'),
        topic: z
          .enum(IGNOVA_TOPIC_KEYS as [IgnovaTopicKey, ...IgnovaTopicKey[]])
          .describe('The topic it fits best'),
        reason: z
          .string()
          .describe('What a plant leader would learn from it, in one sentence'),
      }),
    )
    .describe(
      'The chosen stories, best first. Empty when none is good enough.',
    ),
});

@Injectable()
export class AiNewsHunterCron {
  private readonly logger = new Logger(AiNewsHunterCron.name);
  private readonly rssParser = new Parser<
    Record<string, unknown>,
    { source?: unknown }
  >({ customFields: { item: [RSS_SOURCE_FIELD as never] } });

  constructor(
    private readonly prisma: PrismaService,
    private readonly llmService: LlmService,
    private readonly promptService: PromptService,
    private readonly deduplicationEngine: DeduplicationEngine,
    private readonly extractor: ArticleExtractorService,
    private readonly configService: ConfigService,
    private readonly jobRuns: JobRunService,
    @InjectQueue(QUEUES.ANALYSIS) private readonly analysisQueue: Queue,
  ) {}

  @Cron('45 8 * * *', { timeZone: 'Asia/Kolkata' })
  async scheduledHunter() {
    if (usesExternalCron(this.configService)) return;
    await this.jobRuns.run('hunter', 'SCHEDULED', () => this.runNewsHunter());
  }

  /**
   * One topic failing doesn't stop the others; its reason is returned in
   * `errors`. Throws when every topic failed, e.g. when the AI quota is used up.
   */
  async runNewsHunter(): Promise<{ hunted: number; errors: string[] }> {
    this.logger.log('Starting Ignova AI News Hunter...');
    const sourceId = await this.hunterSourceId();
    const known = await this.knownStories();
    const savedPerTopic = new Map<IgnovaTopicKey, number>();
    const errors: string[] = [];
    let hunted = 0;
    let failedTopics = 0;

    for (const topicKey of IGNOVA_TOPIC_KEYS) {
      try {
        const candidates = await this.findCandidates(topicKey, known);
        if (candidates.length === 0) continue;

        for (const { story, topic, reason } of await this.choose(
          topicKey,
          candidates,
        )) {
          const candidate = candidates[story - 1];
          const saved = savedPerTopic.get(topic) ?? 0;
          if (!candidate || saved >= MAX_PICKS) continue;

          try {
            if (!(await this.save(candidate, topic, sourceId))) continue;
            savedPerTopic.set(topic, saved + 1);
            known.titles.push(titleWords(candidate.title));
            hunted++;
            this.logger.log(
              `Hunted "${candidate.title}" [${topic}]: ${reason}`,
            );
          } catch (err: any) {
            this.logger.error(
              `Could not save ${candidate.url}: ${err.message}`,
            );
            errors.push(`"${candidate.title}" was not saved: ${err.message}`);
          }
        }
      } catch (err: any) {
        this.logger.error(`Hunter failed on topic ${topicKey}: ${err.message}`);
        failedTopics++;
        errors.push(`${IGNOVA_TOPICS[topicKey].label}: ${err.message}`);
      }
    }
    if (failedTopics === IGNOVA_TOPIC_KEYS.length) {
      throw new Error(`Every topic search failed. ${errors[0]}`);
    }

    this.logger.log(
      `Ignova AI News Hunter complete. Saved ${hunted} articles.`,
    );
    return { hunted, errors };
  }

  /** The row hunted articles belong to. It is never crawled. */
  private async hunterSourceId(): Promise<string> {
    const name = 'Ignova AI Hunter';
    const existing = await this.prisma.source.findFirst({
      where: { OR: [{ name }, { url: HUNTER_URL }] },
    });
    if (existing) return existing.id;

    const created = await this.prisma.source.create({
      data: {
        name,
        type: 'RSS',
        url: HUNTER_URL,
        category: 'NEWS',
        crawlFrequency: 'MANUAL',
        tags: IGNOVA_TOPIC_KEYS,
      },
    });
    return created.id;
  }

  /** Everything found within the longest search window. */
  private async knownStories(): Promise<KnownStories> {
    const longestWindow = Math.max(...Object.values(STORY_WINDOW_DAYS));
    const articles = await this.prisma.article.findMany({
      where: {
        discoveredAt: { gte: new Date(Date.now() - longestWindow * DAY_MS) },
      },
      select: { externalUrl: true, title: true },
    });
    return {
      urls: new Set(articles.map((article) => article.externalUrl)),
      titles: articles.map((article) => titleWords(article.title)),
    };
  }

  /** New stories for one topic, newest first. */
  private async findCandidates(
    topicKey: IgnovaTopicKey,
    known: KnownStories,
  ): Promise<HunterCandidate[]> {
    const maxAgeDays = STORY_WINDOW_DAYS[topicKey];
    const feed = await this.rssParser.parseURL(
      googleNewsSearchUrl(HUNTER_SEARCHES[topicKey], maxAgeDays),
    );

    const stories = feed.items
      .flatMap((item) => {
        if (!item.title || !item.link) return [];
        const publisher = googleNewsPublisher(item.source);
        return {
          title: stripPublisherSuffix(item.title, publisher.name),
          url: item.link,
          publisher: publisher.name,
          publisherUrl: publisher.url,
          publishedAt: parsePublishedAt(item.pubDate),
        };
      })
      .filter((story) => isWorthReading(story, maxAgeDays))
      .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());

    const fresh: HunterCandidate[] = [];
    for (const story of stories) {
      const words = titleWords(story.title);
      if (
        !known.urls.has(story.url) &&
        !known.titles.some(
          (title) => titleSimilarity(words, title) >= SAME_STORY,
        )
      ) {
        fresh.push(story);
      }
      if (fresh.length === MAX_CANDIDATES) break;
    }
    return fresh;
  }

  private async choose(
    topicKey: IgnovaTopicKey,
    candidates: HunterCandidate[],
  ) {
    const prompt = this.promptService.render(
      this.promptService.getActive('news-hunter'),
      {
        topicKey,
        maxPicks: MAX_PICKS,
        candidates: candidates.map(({ title, publisher, publishedAt }) => ({
          title,
          publisher,
          date: publishedAt.toISOString().slice(0, 10),
        })),
      },
    );
    const { picks } = await this.llmService.generateStructured(
      prompt,
      picksSchema,
      { task: 'fast', temperature: 0.2 },
    );
    return picks.slice(0, MAX_PICKS);
  }

  /** Reads the full story and queues it. False when it turns out to be known or blocked. */
  private async save(
    candidate: HunterCandidate,
    topic: IgnovaTopicKey,
    sourceId: string,
  ): Promise<boolean> {
    const extracted = await this.extractor.extractFromUrl(candidate.url);
    const url = extracted.resolvedUrl || candidate.url;
    const { title } = candidate;
    const hash = this.deduplicationEngine.generateHash(url, title);
    if (
      isBlockedPublisher(url) ||
      (await this.deduplicationEngine.isKnownUrl(url)) ||
      (await this.deduplicationEngine.isDuplicate(hash))
    ) {
      return false;
    }

    // Publisher text only: later steps treat rawText as the facts.
    const rawText =
      extracted.fullText && extracted.fullText.length > MIN_ARTICLE_CHARS
        ? extracted.fullText
        : title;
    const article = await this.prisma.article.create({
      data: {
        sourceId,
        externalUrl: url,
        title,
        author: extracted.author,
        publisher: resolvePublisher({
          url,
          feedPublisher: candidate.publisher,
          siteName: extracted.siteName,
        }),
        publishedAt: candidate.publishedAt,
        rawText,
        contentHash: hash,
        wordCount: rawText.split(/\s+/).length,
        imageUrl: buildCoverUrl(webBaseUrl(this.configService), {
          title,
          topic,
        }),
        topic: topic as ArticleTopic,
      },
    });
    await this.analysisQueue.add('analyze-article', { articleId: article.id });
    return true;
  }
}
