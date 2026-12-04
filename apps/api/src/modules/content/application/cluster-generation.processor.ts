import { Injectable, Logger } from '@nestjs/common';
import { OnEvent, EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import { ObservabilityService } from '../../observability/observability.service';
import { LlmService } from '../../llm/llm.service';
import { BrandVoiceService } from '../../brand-intelligence/application/brand-voice.service';
import { FeedbackService } from '../../feedback/application/feedback.service';
import { ContentRepository } from '../infrastructure/content.repository';
import { DomainEvents } from '@ignova/shared-types';
import { z } from 'zod';

const draftVariantSchema = z.object({
  archetype: z
    .enum(['Executive Brief', 'Framework & Playbook', 'Shopfloor Contrarian'])
    .describe(
      'Archetype: "Executive Brief", "Framework & Playbook", or "Shopfloor Contrarian"',
    ),
  content: z
    .string()
    .describe('Complete, mobile-scannable LinkedIn post ready to publish'),
});

const draftsSchema = z.object({
  variants: z
    .array(draftVariantSchema)
    .describe('Exactly 3 distinct LinkedIn drafts'),
});

@Injectable()
export class ClusterGenerationProcessor {
  private readonly logger = new Logger(ClusterGenerationProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly promptService: PromptService,
    private readonly observability: ObservabilityService,
    private readonly llm: LlmService,
    private readonly brandVoiceService: BrandVoiceService,
    private readonly feedbackService: FeedbackService,
    private readonly contentRepository: ContentRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  @OnEvent(DomainEvents.CLUSTER_FINALIZED, { async: true })
  async handleClusterFinalized(payload: { clusterId: string }) {
    this.logger.log(
      `Received CLUSTER_FINALIZED for generation: ${payload.clusterId}`,
    );

    try {
      const cluster = await this.prisma.storyCluster.findUnique({
        where: { id: payload.clusterId },
        include: { articles: { include: { analysis: true } } },
      });

      if (!cluster || !cluster.synthesisText) return;

      const autoGenSetting = await this.prisma.systemSetting.findUnique({
        where: { key: 'feature.auto_generation' },
      });
      if (autoGenSetting && autoGenSetting.value === 'false') return;

      const promptVersion = this.promptService.getActive(
        'writer-story-cluster',
      );
      const defaultBrandVoice = await this.brandVoiceService.getDefault();
      const feedbackContext = await this.feedbackService.getFeedbackContext(
        'LINKEDIN',
        3,
      );
      const brandVoiceSection =
        this.brandVoiceService.buildPromptSection(defaultBrandVoice);

      const renderedPrompt = this.promptService.render(promptVersion, {
        summary: `STORY CLUSTER THEME: ${cluster.theme}\nSYNTHESIS:\n${cluster.synthesisText}`,
        brandVoiceConfig: brandVoiceSection,
        feedbackContext,
      });

      const result = await this.observability.trackRun(
        {
          runType: 'cluster-generation',
          promptKey: 'writer-story-cluster',
          promptVersion: promptVersion.version,
          model: process.env.GEMINI_MODEL_SMART || 'gemini-2.5-flash',
          contextId: cluster.id,
        },
        () =>
          this.llm.generateStructured(renderedPrompt, draftsSchema, {
            task: 'writer',
            temperature: 0.45,
          }),
      );

      if (!result.variants || result.variants.length === 0) return;

      const firstTopic =
        cluster.articles.find((a) => a.topic)?.topic ?? undefined;

      const draft = await this.contentRepository.createDraftWithVersions({
        clusterId: cluster.id,
        brandVoiceId: defaultBrandVoice?.id,
        targetPlatform: 'LINKEDIN',
        sourceType: 'CLUSTER',
        topicKey: firstTopic,
        versions: result.variants,
        promptKey: 'writer-story-cluster',
        promptVersion: promptVersion.version,
      });

      this.logger.log(
        `Generated ${result.variants.length} draft variants for cluster ${cluster.id}`,
      );
      this.eventEmitter.emit('draft.generated', { draftId: draft.id });
    } catch (error: any) {
      this.logger.error(
        `Failed to generate content for cluster ${payload.clusterId}: ${error.message}`,
        error.stack,
      );
    }
  }
}
