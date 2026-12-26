import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { SCHEMA_CHECK, SCHEMA_UPDATES } from './schema-updates';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit() {
    try {
      await this.$connect();
      this.logger.log('Successfully connected to database');
      // Self-healing migration: Ensure publishing_channel column exists on scheduled_posts (no manual shell needed)
      await this.$executeRawUnsafe(
        'ALTER TABLE "scheduled_posts" ADD COLUMN IF NOT EXISTS "publishing_channel" VARCHAR(50) NOT NULL DEFAULT \'personal\';',
      ).catch((err) => {
        this.logger.warn(
          `Auto-migration for publishing_channel: ${err.message}`,
        );
      });
      await this.applySchemaUpdates();

      // Seed default settings only if missing so Settings UI edits persist across restarts
      const defaultSettings = [
        {
          key: 'config.analysis_threshold',
          value: '8.2',
          description: 'Min impactScore to trigger generation',
        },
        {
          key: 'config.hunter_threshold',
          value: '7.8',
          description: 'Min impactScore for AI Hunter to trigger generation',
        },
        {
          key: 'config.max_daily_article_drafts',
          value: '8',
          description: 'Max active article drafts kept per IST day',
        },
        {
          key: 'config.max_daily_pillar_drafts',
          value: '3',
          description: 'Max active article drafts per pillar per IST day',
        },
        {
          key: 'config.max_daily_cluster_drafts',
          value: '2',
          description: 'Max cluster drafts generated per IST day',
        },
        {
          key: 'config.playbooks_per_day',
          value: '2',
          description: 'Playbook drafts written each morning',
        },
        {
          key: 'config.tier1_override_score',
          value: '9.0',
          description:
            'Score threshold allowed to bypass daily cap via Tier-1 overflow',
        },
        {
          key: 'feature.trend_auto_generation',
          value: 'false',
          description:
            'Enable/disable automatic draft generation from detected trends',
        },
      ];
      for (const s of defaultSettings) {
        await this.systemSetting
          .upsert({
            where: { key: s.key },
            update: {},
            create: s,
          })
          .catch((err) => {
            this.logger.warn(`Auto-sync for ${s.key}: ${err.message}`);
          });
      }
    } catch (error) {
      this.logger.error('Failed to connect to database', error);
      throw error;
    }
  }

  /**
   * Brings the database up to date with this version. If something the code
   * needs is still missing afterwards, the start fails, and Render keeps the
   * previous version running instead of a broken one.
   */
  private async applySchemaUpdates() {
    for (const statement of SCHEMA_UPDATES) {
      await this.$executeRawUnsafe(statement).catch((err) => {
        this.logger.error(`Schema update failed: ${err.message}`);
      });
    }
    await this.$queryRawUnsafe(SCHEMA_CHECK);
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.log('Disconnected from database');
  }
}
