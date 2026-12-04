import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { LlmService } from '../../llm/llm.service';
import { BrandVoiceService } from '../../brand-intelligence/application/brand-voice.service';
import { FeedbackService } from '../../feedback/application/feedback.service';
import { ObservabilityService } from '../../observability/observability.service';
import { ContentRepository } from '../infrastructure/content.repository';
import { playbookV1 } from '../../prompts/templates/writer/playbook.v1';
import { ArticleTopic } from '@prisma/client';
import { z } from 'zod';

const playbookDraftsSchema = z.object({
  variants: z
    .array(
      z.object({
        archetype: z.enum([
          'Executive Brief',
          'Framework & Playbook',
          'Shopfloor Contrarian',
        ]),
        content: z.string(),
      }),
    )
    .describe('Exactly 3 distinct LinkedIn drafts'),
});

@Injectable()
export class OriginalContentCron {
  private readonly logger = new Logger(OriginalContentCron.name);
  private readonly playbookPillars: ArticleTopic[] = [
    ArticleTopic.LEAN_MANUFACTURING,
    ArticleTopic.SIX_SIGMA,
    ArticleTopic.BUILDING_LEADERS,
  ];

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmService,
    private readonly brandVoiceService: BrandVoiceService,
    private readonly feedbackService: FeedbackService,
    private readonly observability: ObservabilityService,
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

    // Pick least recently used pillar among LEAN_MANUFACTURING, SIX_SIGMA, BUILDING_LEADERS
    const subtopic = await this.prisma.playbookSubtopic.findFirst({
      where: {
        isActive: true,
        topic: { in: this.playbookPillars },
        OR: [
          { lastGeneratedAt: null },
          { lastGeneratedAt: { lte: cooldownDate } },
        ],
      },
      orderBy: [{ lastGeneratedAt: 'asc' }, { usageCount: 'asc' }],
    });

    const fallbackSubtopic =
      subtopic ||
      (await this.prisma.playbookSubtopic.findFirst({
        where: { isActive: true },
        orderBy: [{ lastGeneratedAt: 'asc' }, { usageCount: 'asc' }],
      }));

    if (!fallbackSubtopic) {
      this.logger.warn(
        'No PlaybookSubtopic records found. Run prisma db seed to populate the 36-topic matrix.',
      );
      return { generated: false };
    }

    this.logger.log(
      `Selected playbook [${fallbackSubtopic.topic}]: ${fallbackSubtopic.title}`,
    );

    try {
      // 1. Ground with real-world industrial benchmarks via Gemini Search Grounding ($0)
      const researchPrompt = `Find 2 concrete, verified real-world manufacturing benchmarks or Indian/global factory examples (such as Tata Motors, Mahindra, Bosch India, Maruti Suzuki, Toyota, Titan, L&T, Bharat Forge) relevant to:
"${fallbackSubtopic.title}" — ${fallbackSubtopic.angle}.
Return concise bullet points with real numbers or verifiable operational practices only.`;

      const groundedResearch = await this.llm.generateGroundedResearch(
        researchPrompt,
        { task: 'fast', temperature: 0.25 },
      );

      const defaultBrandVoice = await this.brandVoiceService.getDefault();
      const brandVoiceConfig =
        this.brandVoiceService.buildPromptSection(defaultBrandVoice);
      const feedbackContext = await this.feedbackService.getFeedbackContext(
        'LINKEDIN',
        3,
      );

      const renderedPrompt = playbookV1({
        topic: fallbackSubtopic.topic,
        subtopicTitle: fallbackSubtopic.title,
        angle: fallbackSubtopic.angle,
        targetAudience: fallbackSubtopic.targetAudience || undefined,
        groundedResearch,
        brandVoiceConfig,
        feedbackContext,
      });

      const result = await this.observability.trackRun(
        {
          runType: 'playbook-generation',
          promptKey: 'writer-playbook',
          promptVersion: 'v1',
          model: process.env.GEMINI_MODEL_SMART || 'gemini-2.5-flash',
          contextId: fallbackSubtopic.id,
        },
        () =>
          this.llm.generateStructured(renderedPrompt, playbookDraftsSchema, {
            task: 'writer',
            temperature: 0.5,
          }),
      );

      if (!result.variants || result.variants.length === 0) {
        throw new Error('LLM returned zero playbook variants');
      }

      // Ensure matching ContentTopic entry exists for UI title display
      const topicRecord = await this.prisma.contentTopic.upsert({
        where: { id: fallbackSubtopic.id },
        update: { name: fallbackSubtopic.title },
        create: {
          id: fallbackSubtopic.id,
          name: fallbackSubtopic.title,
          isActive: true,
        },
      });

      await this.contentRepository.createDraftWithVersions({
        topicId: topicRecord.id,
        brandVoiceId: defaultBrandVoice?.id,
        targetPlatform: 'LINKEDIN',
        sourceType: 'PLAYBOOK',
        topicKey: fallbackSubtopic.topic,
        versions: result.variants,
        promptKey: 'writer-playbook',
        promptVersion: 'v1',
      });

      await this.prisma.playbookSubtopic.update({
        where: { id: fallbackSubtopic.id },
        data: {
          usageCount: { increment: 1 },
          lastGeneratedAt: new Date(),
        },
      });

      this.logger.log(
        `Generated 3 scored LinkedIn variants for playbook: ${fallbackSubtopic.title}`,
      );
      return {
        generated: true,
        topic: fallbackSubtopic.topic,
        subtopic: fallbackSubtopic.title,
      };
    } catch (e: any) {
      this.logger.error(
        `Error generating playbook for "${fallbackSubtopic.title}": ${e.message}`,
        e.stack,
      );
      return { generated: false };
    }
  }
}
