import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { LlmService } from '../../llm/llm.service';
import { DeduplicationEngine } from './deduplication.engine';
import { ArticleExtractorService } from './article-extractor.service';
import { Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { QUEUES } from '../../../infrastructure/queue/queue.constants';
import { ArticleTopic } from '@prisma/client';
import { IGNOVA_TOPIC_KEYS, IgnovaTopicKey } from '@ignova/shared-types';
import * as Parser from 'rss-parser';
import { z } from 'zod';

const hunterResultSchema = z.object({
  articles: z
    .array(
      z.object({
        url: z.string().describe('The exact URL of the candidate article'),
        title: z.string().describe('The title of the article'),
        rationale: z
          .string()
          .describe(
            'One sentence explaining why this article is operationally valuable for Indian plant heads, COOs, or industrial leaders',
          ),
        author: z
          .string()
          .optional()
          .describe('The author or publisher name if available'),
        topic: z
          .enum([
            'MANUFACTURING_IN_INDIA',
            'INDUSTRY_4_0',
            'BUILDING_LEADERS',
            'LEAN_MANUFACTURING',
            'SIX_SIGMA',
            'IOT_IMPLEMENTATION',
          ])
          .describe('Classify into exactly one of the 6 Ignova topics'),
      }),
    )
    .describe('Top 1-2 highest-signal articles from the fresh candidates'),
});

@Injectable()
export class AiNewsHunterCron {
  private readonly logger = new Logger(AiNewsHunterCron.name);
  private readonly rssParser = new Parser();

  // 6 targeted Google News RSS queries mapped directly to Ignova's 6 keywords
  private readonly topicQueries: Array<{
    topicKey: IgnovaTopicKey;
    query: string;
  }> = [
    {
      topicKey: 'MANUFACTURING_IN_INDIA',
      query:
        '"Make in India" OR "PLI scheme" OR "manufacturing plant" OR "factory expansion" India investment 2026',
    },
    {
      topicKey: 'INDUSTRY_4_0',
      query:
        '"Industry 4.0" OR "smart factory" OR "digital twin" OR "robotics" manufacturing plant India 2026',
    },
    {
      topicKey: 'IOT_IMPLEMENTATION',
      query:
        '"Industrial IoT" OR "IIoT" OR "predictive maintenance" OR "OEE" manufacturing factory implementation 2026',
    },
    {
      topicKey: 'LEAN_MANUFACTURING',
      query:
        '"lean manufacturing" OR "kaizen" OR "value stream mapping" OR "TPM" factory productivity case study 2026',
    },
    {
      topicKey: 'SIX_SIGMA',
      query:
        '"Six Sigma" OR "DMAIC" OR "zero defect" OR "process capability" manufacturing quality 2026',
    },
    {
      topicKey: 'BUILDING_LEADERS',
      query:
        'manufacturing leadership OR "shop floor" OR "plant head" OR industrial skilling India workforce 2026',
    },
  ];

  // News Hunter daily quotas balance news/case studies (~10/day max) with PlaybookGeneratorCron
  private readonly topicQuota: Record<IgnovaTopicKey, number> = {
    MANUFACTURING_IN_INDIA: 3,
    INDUSTRY_4_0: 3,
    IOT_IMPLEMENTATION: 2,
    LEAN_MANUFACTURING: 1,
    SIX_SIGMA: 1,
    BUILDING_LEADERS: 1,
  };

  private topicCount: Record<string, number> = {};

  constructor(
    private readonly prisma: PrismaService,
    private readonly llmService: LlmService,
    private readonly deduplicationEngine: DeduplicationEngine,
    private readonly extractor: ArticleExtractorService,
    private readonly configService: ConfigService,
    @InjectQueue(QUEUES.ANALYSIS) private readonly analysisQueue: Queue,
  ) {}

  @Cron('45 8 * * *', { timeZone: 'Asia/Kolkata' })
  async scheduledHunter() {
    if (this.configService.get<string>('USE_EXTERNAL_CRON') === 'true') {
      return;
    }
    await this.runNewsHunter();
  }

  async runNewsHunter(): Promise<{ hunted: number }> {
    this.logger.log('Starting Ignova AI News Hunter...');
    this.topicCount = {};
    let totalSaved = 0;

    let source = await this.prisma.source.findFirst({
      where: {
        OR: [
          { name: 'Ignova AI Hunter' },
          { url: 'https://news.google.com/ignova-hunter' },
        ],
      },
    });

    if (!source) {
      source = await this.prisma.source.upsert({
        where: { url: 'https://news.google.com/ignova-hunter' },
        update: { name: 'Ignova AI Hunter', status: 'ACTIVE' },
        create: {
          name: 'Ignova AI Hunter',
          type: 'RSS',
          url: 'https://news.google.com/ignova-hunter',
          status: 'ACTIVE',
          category: 'NEWS',
          crawlFrequency: 'MANUAL',
          tags: IGNOVA_TOPIC_KEYS,
        },
      });
    }

    const recentDate = new Date();
    recentDate.setDate(recentDate.getDate() - 10);
    const recentArticles = await this.prisma.article.findMany({
      where: { discoveredAt: { gte: recentDate } },
      select: { externalUrl: true, title: true, contentHash: true },
    });

    const existingUrls = new Set(
      recentArticles.map((a) => a.externalUrl).filter(Boolean),
    );
    const existingHashes = new Set(
      recentArticles.map((a) => a.contentHash).filter(Boolean),
    );
    const recentTitles = recentArticles.map((a) => a.title).filter(Boolean);

    for (const { topicKey, query } of this.topicQueries) {
      this.logger.log(`Hunting news & case studies for [${topicKey}]...`);

      try {
        const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;
        const feed = await this.rssParser.parseURL(rssUrl);

        if (!feed.items || feed.items.length === 0) continue;

        const freshCandidates: Array<{
          title: string;
          url: string;
          date?: string;
          snippet?: string;
        }> = [];

        for (const item of feed.items) {
          if (!item.title || !item.link) continue;
          if (existingUrls.has(item.link)) continue;

          const hash = this.deduplicationEngine.generateHash(
            item.link,
            item.title,
          );
          if (existingHashes.has(hash)) continue;

          const isSyntacticDup = recentTitles.some(
            (existingTitle) =>
              this.calculateSimilarity(item.title!, existingTitle) >= 0.72,
          );
          if (isSyntacticDup) continue;

          freshCandidates.push({
            title: item.title,
            url: item.link,
            date: item.pubDate,
            snippet: item.contentSnippet || item.content,
          });

          if (freshCandidates.length >= 12) break;
        }

        if (freshCandidates.length === 0) continue;

        const prompt = `
You are an industrial editorial filter for IGNOVA CONSULTING ("Connecting Shop Floor to Boardroom").
Audience: Indian Plant Heads, COOs, VPs of Manufacturing, Quality Heads, and Industrial CXOs.

Target Pillar: ${topicKey}
Fresh Google News candidates:
${JSON.stringify(freshCandidates, null, 2)}

SELECTION CRITERIA:
- MUST HAVE concrete operational, factory, capex, IIoT, Industry 4.0, Lean, Six Sigma, or industrial leadership substance.
- Prefer named companies, Indian manufacturing corridors, plant metrics, real deployments, or credible case studies (e.g., Tata, Mahindra, Bosch, Maruti, L&T, Bharat Forge, Siemens, ABB, Foxconn, Dixon, or MSME/OEM plants).
- HARD DISCARD: generic course ads ("enroll in Six Sigma certificate"), SEO listicles with zero real-world grounding, generic consumer gadgets, stock tips, or politics unrelated to manufacturing operations.

Select up to 2 highest-signal articles (or 0-1 if quality is weak — NEVER force off-topic picks).
Classify each selected article into the single best topic from:
MANUFACTURING_IN_INDIA | INDUSTRY_4_0 | IOT_IMPLEMENTATION | LEAN_MANUFACTURING | SIX_SIGMA | BUILDING_LEADERS.
`;

        const result = await this.llmService.generateStructured(
          prompt,
          hunterResultSchema,
          { task: 'fast', temperature: 0.2 },
        );

        if (!result.articles || result.articles.length === 0) continue;

        for (const pick of result.articles) {
          const pickedTopic = pick.topic as IgnovaTopicKey;
          const currentCount = this.topicCount[pickedTopic] ?? 0;
          const quota = this.topicQuota[pickedTopic] ?? 2;
          if (currentCount >= quota) {
            this.logger.log(
              `[Quota] Skipping "${pick.title}" — ${pickedTopic} quota (${quota}) reached.`,
            );
            continue;
          }

          try {
            // Resolve Google News wrapper -> canonical URL + full readable article text + validated image
            const extracted = await this.extractor.extractFromUrl(pick.url);
            const canonicalUrl = extracted.resolvedUrl || pick.url;
            const rawText =
              extracted.fullText && extracted.fullText.length > 200
                ? extracted.fullText
                : `${pick.title}\n\n${pick.rationale}\n\n${
                    freshCandidates.find((c) => c.url === pick.url)?.snippet ||
                    ''
                  }`;

            const hash = this.deduplicationEngine.generateHash(
              canonicalUrl,
              pick.title,
            );
            if (
              existingUrls.has(canonicalUrl) ||
              existingHashes.has(hash) ||
              (await this.deduplicationEngine.isDuplicate(hash)) ||
              (await this.deduplicationEngine.isSyntacticDuplicate(pick.title))
            ) {
              continue;
            }

            const baseUrl =
              process.env.FRONTEND_URL || 'https://ignova-bot.vercel.app';
            const imageUrl = extracted.imageUrl
              ? `${baseUrl}/api/og?bg=${encodeURIComponent(extracted.imageUrl)}&title=${encodeURIComponent(pick.title)}&source=${encodeURIComponent('Ignova Intelligence')}&topic=${encodeURIComponent(pickedTopic)}`
              : `${baseUrl}/api/og?title=${encodeURIComponent(pick.title)}&source=${encodeURIComponent('Ignova Intelligence')}&topic=${encodeURIComponent(pickedTopic)}`;

            const savedArticle = await this.prisma.article.create({
              data: {
                sourceId: source.id,
                externalUrl: canonicalUrl,
                title: pick.title,
                author: extracted.author || pick.author || 'Ignova AI Hunter',
                publishedAt: new Date(),
                rawText,
                contentHash: hash,
                wordCount: rawText.split(/\s+/).length,
                imageUrl,
                topic: pickedTopic as ArticleTopic,
              },
            });

            this.topicCount[pickedTopic] = currentCount + 1;
            existingUrls.add(canonicalUrl);
            existingHashes.add(hash);
            recentTitles.push(savedArticle.title);
            totalSaved++;

            await this.analysisQueue.add('analyze-article', {
              articleId: savedArticle.id,
            });
            this.logger.log(
              `Hunted & queued: "${savedArticle.title}" [${pickedTopic}] (${savedArticle.wordCount} words)`,
            );
          } catch (saveErr: any) {
            this.logger.error(
              `Error saving hunted article ${pick.url}: ${saveErr.message}`,
            );
          }
        }
      } catch (topicErr: any) {
        this.logger.error(
          `Hunter failed on topic ${topicKey}: ${topicErr.message}`,
        );
      }
    }

    this.logger.log(
      `Ignova AI News Hunter complete. Saved ${totalSaved} articles.`,
    );
    return { hunted: totalSaved };
  }

  private calculateSimilarity(str1: string, str2: string): number {
    const tokenize = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, '')
        .split(/\s+/)
        .filter((w) => w.length > 2);

    const set1 = new Set(tokenize(str1));
    const set2 = new Set(tokenize(str2));

    if (set1.size === 0 && set2.size === 0) return 1.0;
    if (set1.size === 0 || set2.size === 0) return 0.0;

    let intersectionSize = 0;
    for (const item of set1) {
      if (set2.has(item)) intersectionSize++;
    }
    const unionSize = set1.size + set2.size - intersectionSize;
    return intersectionSize / unionSize;
  }
}
