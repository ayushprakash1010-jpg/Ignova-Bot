import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { LlmService } from '../../llm/llm.service';
import { ContentRepository } from '../infrastructure/content.repository';
import { ArticleTopic, PlaybookSubtopic, Prisma } from '@prisma/client';
import { DraftWriterService } from './draft-writer.service';
import { PLAYBOOK_CATALOG } from '../domain/playbook-catalog';

/** Never-used subtopics first, then the longest unused. */
const LEAST_RECENTLY_USED: Prisma.PlaybookSubtopicOrderByWithRelationInput[] = [
  { lastGeneratedAt: { sort: 'asc', nulls: 'first' } },
  { usageCount: 'asc' },
];

@Injectable()
export class OriginalContentCron {
  private readonly logger = new Logger(OriginalContentCron.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmService,
    private readonly draftWriter: DraftWriterService,
    private readonly contentRepository: ContentRepository,
    private readonly configService: ConfigService,
  ) {}

  @Cron('0 9 * * 1,3,5', { timeZone: 'Asia/Kolkata' })
  async scheduledPlaybooks() {
    if (this.configService.get<string>('USE_EXTERNAL_CRON') === 'true') return;
    await this.generateOriginalThoughtLeadership();
  }

  async generateOriginalThoughtLeadership(): Promise<{
    generated: boolean;
    topic?: string;
    subtopic?: string;
  }> {
    this.logger.log('Starting Ignova Playbook Generator...');

    const cooldownSetting = await this.prisma.systemSetting.findUnique({
      where: { key: 'config.playbook_cooldown_days' },
    });
    const cooldownDays = cooldownSetting
      ? parseInt(cooldownSetting.value, 10)
      : 30;
    const cooldownDate = new Date();
    cooldownDate.setDate(cooldownDate.getDate() - cooldownDays);

    await this.ensureEveryPillarHasSubtopics();
    const subtopic = await this.pickSubtopic(cooldownDate);

    if (!subtopic) {
      this.logger.warn(
        'No active playbook subtopics found. Run prisma db seed, or reactivate subtopics.',
      );
      return { generated: false };
    }

    this.logger.log(`Selected playbook [${subtopic.topic}]: ${subtopic.title}`);

    try {
      // 1. Ground with real-world industrial benchmarks via Gemini Search Grounding ($0)
      const researchPrompt = `Find 2 to 4 concrete, verified real-world manufacturing benchmarks or factory examples (Indian examples preferred) relevant to:
"${subtopic.title}" — ${subtopic.angle}.
Return concise bullet points. Each bullet gives the fact, the company or organisation, and the publisher or report it comes from. Only include facts found in search results; if you find none, say so.`;

      const groundedResearch = await this.llm.generateGroundedResearch(
        researchPrompt,
        { task: 'fast', temperature: 0.25 },
      );

      const written = await this.draftWriter.write({
        topicKey: subtopic.topic,
        sourceKind: 'playbook',
        runType: 'playbook-generation',
        contextId: subtopic.id,
        temperature: 0.5,
        material: {
          title: subtopic.title,
          angle: subtopic.angle,
          targetAudience: subtopic.targetAudience || undefined,
          groundedResearch,
        },
      });

      if (written.variants.length === 0) {
        throw new Error('LLM returned zero playbook variants');
      }

      // Ensure matching ContentTopic entry exists for UI title display
      const topicRecord = await this.prisma.contentTopic.upsert({
        where: { id: subtopic.id },
        update: { name: subtopic.title },
        create: {
          id: subtopic.id,
          name: subtopic.title,
          isActive: true,
        },
      });

      await this.contentRepository.createDraftWithVersions({
        topicId: topicRecord.id,
        brandVoiceId: written.brandVoiceId,
        targetPlatform: 'LINKEDIN',
        sourceType: 'PLAYBOOK',
        topicKey: subtopic.topic,
        versions: written.variants,
        promptKey: written.promptKey,
        promptVersion: written.promptVersion,
        sourceText: written.factText,
      });

      await this.prisma.playbookSubtopic.update({
        where: { id: subtopic.id },
        data: {
          usageCount: { increment: 1 },
          lastGeneratedAt: new Date(),
        },
      });

      this.logger.log(
        `Generated ${written.variants.length} scored LinkedIn variants for playbook: ${subtopic.title}`,
      );
      return {
        generated: true,
        topic: subtopic.topic,
        subtopic: subtopic.title,
      };
    } catch (e: any) {
      this.logger.error(
        `Error generating playbook for "${subtopic.title}": ${e.message}`,
        e.stack,
      );
      return { generated: false };
    }
  }

  /**
   * Adds the catalog's subtopics for any pillar that has none in the
   * database, e.g. when the seed has not run since new pillars were added.
   * Pillars that have rows (even inactive ones) are left alone.
   */
  private async ensureEveryPillarHasSubtopics(): Promise<void> {
    const counts = await this.prisma.playbookSubtopic.groupBy({
      by: ['topic'],
      _count: { _all: true },
    });
    const covered = new Set(counts.map((row) => row.topic));
    const missing = PLAYBOOK_CATALOG.filter(
      (entry) => !covered.has(entry.topic),
    );
    if (missing.length === 0) return;

    const { count } = await this.prisma.playbookSubtopic.createMany({
      data: missing.map(({ topic, title, angle, targetAudience }) => ({
        topic,
        title,
        angle,
        targetAudience,
      })),
      skipDuplicates: true,
    });
    this.logger.log(
      `Added ${count} catalog playbook subtopics for pillars that had none.`,
    );
  }

  /**
   * Picks a subtopic from the pillar that has gone longest without a draft,
   * so playbooks fill the gaps news leaves (news covers some pillars far
   * more than others). Subtopics used within the cooldown are skipped; if
   * every subtopic is in cooldown, the least recently used one is reused.
   */
  private async pickSubtopic(
    cooldownDate: Date,
  ): Promise<PlaybookSubtopic | null> {
    for (const topic of await this.pillarsByLastCoverage()) {
      const subtopic = await this.prisma.playbookSubtopic.findFirst({
        where: {
          isActive: true,
          topic,
          OR: [
            { lastGeneratedAt: null },
            { lastGeneratedAt: { lte: cooldownDate } },
          ],
        },
        orderBy: LEAST_RECENTLY_USED,
      });
      if (subtopic) return subtopic;
    }

    return this.prisma.playbookSubtopic.findFirst({
      where: { isActive: true },
      orderBy: LEAST_RECENTLY_USED,
    });
  }

  /** All pillars, those without a recent draft first. Rejected drafts don't count. */
  private async pillarsByLastCoverage(): Promise<ArticleTopic[]> {
    const latest = await this.prisma.contentDraft.groupBy({
      by: ['topicKey'],
      where: {
        topicKey: { not: null },
        status: { notIn: ['REJECTED', 'ARCHIVED'] },
      },
      _max: { createdAt: true },
    });
    const lastDraftAt = new Map(
      latest.map((row) => [row.topicKey, row._max.createdAt?.getTime() ?? 0]),
    );
    return Object.values(ArticleTopic).sort(
      (a, b) => (lastDraftAt.get(a) ?? 0) - (lastDraftAt.get(b) ?? 0),
    );
  }
}
