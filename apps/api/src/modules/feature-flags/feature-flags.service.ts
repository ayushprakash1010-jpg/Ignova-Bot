import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { SettingsCacheService } from '../../common/cache/settings-cache.service';

@Injectable()
export class FeatureFlagsService {
  private readonly logger = new Logger(FeatureFlagsService.name);

  // In a real app we would cache this in Redis.
  // For Sprint 1, we fetch from DB or memory cache.
  private cache: Record<string, { value: boolean; expiresAt: number }> = {};

  constructor(
    private prisma: PrismaService,
    private settingsCache: SettingsCacheService,
  ) {}

  async isEnabled(flag: string): Promise<boolean> {
    const now = Date.now();
    if (this.cache[flag] && this.cache[flag].expiresAt > now) {
      return this.cache[flag].value;
    }

    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: flag },
    });

    const isEnabled = setting ? setting.value === 'true' : false;

    // Cache for 60s
    this.cache[flag] = {
      value: isEnabled,
      expiresAt: now + 60000,
    };

    return isEnabled;
  }

  async setFlag(flag: string, value: boolean, userId?: string): Promise<void> {
    await this.prisma.systemSetting.update({
      where: { key: flag },
      data: {
        value: value ? 'true' : 'false',
        updatedBy: userId,
      },
    });

    // Invalidate cache
    delete this.cache[flag];
    this.logger.log(`Feature flag ${flag} set to ${value}`);
  }

  async getAllFlags(): Promise<Record<string, boolean>> {
    const flags = await this.prisma.systemSetting.findMany({
      where: { key: { startsWith: 'feature.' } },
    });

    return flags.reduce(
      (acc: Record<string, boolean>, flag: { key: string; value: string }) => {
        acc[flag.key] = flag.value === 'true';
        return acc;
      },
      {} as Record<string, boolean>,
    );
  }

  async getThresholds(): Promise<{
    analysisThreshold: number;
    hunterThreshold: number;
    maxDailyArticleDrafts: number;
    maxDailyPillarDrafts: number;
    maxDailyClusterDrafts: number;
    tier1OverrideScore: number;
  }> {
    const keys = [
      'config.analysis_threshold',
      'config.hunter_threshold',
      'config.max_daily_article_drafts',
      'config.max_daily_pillar_drafts',
      'config.max_daily_cluster_drafts',
      'config.tier1_override_score',
    ];
    const rows = await this.prisma.systemSetting.findMany({
      where: { key: { in: keys } },
    });
    const byKey = new Map(rows.map((r) => [r.key, parseFloat(r.value)]));
    const num = (key: string, fallback: number) => {
      const val = byKey.get(key);
      return val !== undefined && !Number.isNaN(val) ? val : fallback;
    };

    return {
      analysisThreshold: num('config.analysis_threshold', 8.2),
      hunterThreshold: num('config.hunter_threshold', 7.8),
      maxDailyArticleDrafts: num('config.max_daily_article_drafts', 8),
      maxDailyPillarDrafts: num('config.max_daily_pillar_drafts', 3),
      maxDailyClusterDrafts: num('config.max_daily_cluster_drafts', 2),
      tier1OverrideScore: num('config.tier1_override_score', 9.0),
    };
  }

  async setThresholds(
    thresholds: {
      analysisThreshold?: number;
      hunterThreshold?: number;
      maxDailyArticleDrafts?: number;
      maxDailyPillarDrafts?: number;
      maxDailyClusterDrafts?: number;
      tier1OverrideScore?: number;
    },
    userId?: string,
  ): Promise<void> {
    const entries: Array<[number | undefined, string, string]> = [
      [
        thresholds.analysisThreshold,
        'config.analysis_threshold',
        'Min businessImpact to trigger generation',
      ],
      [
        thresholds.hunterThreshold,
        'config.hunter_threshold',
        'Min businessImpact for AI Hunter to trigger generation',
      ],
      [
        thresholds.maxDailyArticleDrafts,
        'config.max_daily_article_drafts',
        'Max active article drafts kept per IST day',
      ],
      [
        thresholds.maxDailyPillarDrafts,
        'config.max_daily_pillar_drafts',
        'Max active article drafts per pillar per IST day',
      ],
      [
        thresholds.maxDailyClusterDrafts,
        'config.max_daily_cluster_drafts',
        'Max cluster drafts generated per IST day',
      ],
      [
        thresholds.tier1OverrideScore,
        'config.tier1_override_score',
        'Score threshold allowed to bypass daily cap via Tier-1 overflow',
      ],
    ];

    for (const [value, key, description] of entries) {
      if (value === undefined) continue;
      await this.prisma.systemSetting.upsert({
        where: { key },
        update: { value: value.toString(), updatedBy: userId },
        create: {
          key,
          value: value.toString(),
          description,
          updatedBy: userId,
        },
      });
      this.settingsCache.invalidate(key);
      this.logger.log(`Setting ${key} updated to ${value}`);
    }
  }
}
