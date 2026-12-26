import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DomainEvents } from '@ignova/shared-types';

/** Broad geographies/generic tokens that produce noisy non-trends ("delhi", "india", "ai"). */
const IGNORED_TREND_TERMS = new Set([
  'india',
  'us',
  'usa',
  'u.s.',
  'uk',
  'china',
  'global',
  'world',
  'asia',
  'europe',
  'west asia',
  'middle east',
  'delhi',
  'new delhi',
  'mumbai',
  'bengaluru',
  'bangalore',
  'chennai',
  'pune',
  'hyderabad',
  'kolkata',
  'gujarat',
  'maharashtra',
  'tamil nadu',
  'karnataka',
  'telangana',
  'uttar pradesh',
  'ai',
]);

@Injectable()
export class TrendDetectionService {
  private readonly logger = new Logger(TrendDetectionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private normalizeEntity(entity: string): string {
    let normalized = entity.toLowerCase().trim();
    // Basic synonym mapping
    if (normalized === 'artificial intelligence') normalized = 'ai';
    if (normalized === 'gen ai' || normalized === 'genai')
      normalized = 'generative ai';
    if (normalized === 'machine learning') normalized = 'ml';
    return normalized;
  }

  async detectTrends(windowDays = 7) {
    this.logger.log(`Starting trend detection for window: ${windowDays} days`);
    const dateLimit = new Date();
    dateLimit.setDate(dateLimit.getDate() - windowDays);

    // HIGH-05: Added take + orderBy to prevent OOM at scale (was unbounded findMany).
    // Selects the 500 highest-impact recent articles Ã¢â‚¬â€ correct for trend detection.
    // At current data volumes this cap is never hit; it's a safety net for production scale.
    const articles = await this.prisma.article.findMany({
      where: {
        publishedAt: { gte: dateLimit },
        status: { notIn: ['SKIPPED', 'SEMANTIC_DUPLICATE'] },
        analysis: { is: { impactScore: { gte: 7.0 } } },
      },
      include: {
        analysis: true,
        source: true,
      },
      take: 500,
      orderBy: [{ analysis: { impactScore: 'desc' } }, { publishedAt: 'desc' }],
    });

    if (!articles.length) return;

    // Calculate score for each article: sourceCompositeScore * businessImpact * recencyDecay
    const scoredArticles = articles.map((article: any) => {
      const daysOld =
        (new Date().getTime() -
          (article.publishedAt?.getTime() || article.discoveredAt.getTime())) /
        (1000 * 3600 * 24);
      const recencyDecayFactor = Math.max(
        0,
        (windowDays - daysOld) / windowDays,
      );

      const impactScore = article.analysis?.impactScore || 0;
      // Exponential bonus for high impact to prioritize quality over volume
      const weightedImpact = Math.pow(impactScore, 1.5);

      const score =
        article.source.compositeScore * weightedImpact * recencyDecayFactor;

      return { ...article, trendScore: score };
    });

    const techMap = new Map<string, { score: number; articles: any[] }>();
    const locMap = new Map<string, { score: number; articles: any[] }>();
    const catMap = new Map<string, { score: number; articles: any[] }>();

    scoredArticles.forEach((article: any) => {
      if (!article.analysis) return;
      const entities = article.analysis.entities as any;
      const score = article.trendScore;

      // Category
      if (article.analysis.eventCategory) {
        // Categories are generally single strings, but wrap in Set for consistency if they become arrays later
        const cat = article.analysis.eventCategory;
        if (!catMap.has(cat)) catMap.set(cat, { score: 0, articles: [] });
        const val = catMap.get(cat)!;
        val.score += score;
        val.articles.push(article);
      }

      // Tech
      if (entities?.technologies && Array.isArray(entities.technologies)) {
        // Use Set to deduplicate multiple synonyms from the same article
        const uniqueTechs = new Set(
          entities.technologies
            .map((t: string) => this.normalizeEntity(t))
            .filter((t: string) => t.length > 2 && !IGNORED_TREND_TERMS.has(t)),
        );
        uniqueTechs.forEach((tech: string) => {
          if (!techMap.has(tech)) techMap.set(tech, { score: 0, articles: [] });
          const val = techMap.get(tech)!;
          val.score += score;
          val.articles.push(article);
        });
      }

      // Location
      if (entities?.locations && Array.isArray(entities.locations)) {
        // Ignore broad country/city names that flood macro trends cleanly
        const uniqueLocs = new Set(
          entities.locations
            .map((l: string) => this.normalizeEntity(l))
            .filter((l: string) => l.length > 2 && !IGNORED_TREND_TERMS.has(l)),
        );
        uniqueLocs.forEach((loc: string) => {
          if (!locMap.has(loc)) locMap.set(loc, { score: 0, articles: [] });
          const val = locMap.get(loc)!;
          val.score += score;
          val.articles.push(article);
        });
      }
    });

    // Check system threshold setting
    const thresholdSetting = await this.prisma.systemSetting.findUnique({
      where: { key: 'config.trend_score_threshold' },
    });
    const threshold = thresholdSetting
      ? parseFloat(thresholdSetting.value)
      : 600;

    await this.processMap(techMap, 'TECHNOLOGY', threshold, dateLimit);
    await this.processMap(locMap, 'LOCATION', threshold, dateLimit);
    await this.processMap(catMap, 'CATEGORY', threshold, dateLimit);
  }

  private async processMap(
    map: Map<string, { score: number; articles: any[] }>,
    type: 'TECHNOLOGY' | 'LOCATION' | 'CATEGORY',
    threshold: number,
    windowStart: Date,
  ) {
    for (const [name, data] of map.entries()) {
      // Sort articles by score descending and take top 10 to cap volume impact
      const topArticles = data.articles
        .sort((a, b) => b.trendScore - a.trendScore)
        .slice(0, 10);
      const cappedScore = topArticles.reduce(
        (sum, art) => sum + art.trendScore,
        0,
      );

      if (cappedScore >= threshold && data.articles.length >= 5) {
        // The same trend as before, unless it had gone quiet after its post.
        let trend = await this.prisma.trend.findFirst({
          where: {
            name,
            type,
            OR: [{ status: 'DETECTED' }, { updatedAt: { gte: windowStart } }],
          },
          orderBy: { createdAt: 'desc' },
        });

        let isNewTrend = false;

        if (!trend) {
          trend = await this.prisma.trend.create({
            data: {
              name,
              type,
              score: cappedScore,
              articleCount: data.articles.length,
            },
          });
          isNewTrend = true;
          this.logger.log(
            `New ${type} trend detected: ${name} (Score: ${cappedScore})`,
          );
        } else {
          // Update score and count
          trend = await this.prisma.trend.update({
            where: { id: trend.id },
            data: {
              score: cappedScore,
              articleCount: data.articles.length,
            },
          });
        }

        // Link articles
        for (const article of data.articles) {
          await this.prisma.trendArticle.upsert({
            where: {
              trendId_articleId: {
                trendId: trend.id,
                articleId: article.id,
              },
            },
            create: {
              trendId: trend.id,
              articleId: article.id,
              relevance: article.trendScore,
            },
            update: {
              relevance: article.trendScore,
            },
          });
        }

        // Emit Event ONLY on new trends to prevent infinite draft generation
        if (isNewTrend) {
          this.eventEmitter.emit(DomainEvents.TREND_DETECTED, {
            trendId: trend.id,
          });
        }
      }
    }
  }
}
