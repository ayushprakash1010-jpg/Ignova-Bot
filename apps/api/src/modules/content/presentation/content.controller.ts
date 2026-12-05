import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  Query,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { ContentRepository } from '../infrastructure/content.repository';
import { FeedbackService } from '../../feedback/application/feedback.service';
import { DraftQualityService } from '../application/draft-quality.service';
import { DraftWriterService } from '../application/draft-writer.service';
import { LlmService } from '../../llm/llm.service';
import { ObservabilityService } from '../../observability/observability.service';
import { ArticleExtractorService } from '../../sources/application/article-extractor.service';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '@ignova/shared-types';
import { ArticleTopic } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';

/** Draft statuses an editor can set directly. */
const MANUAL_DRAFT_STATUSES = [
  'DRAFT',
  'REVIEWING',
  'APPROVED',
  'REJECTED',
  'ARCHIVED',
] as const;
type ManualDraftStatus = (typeof MANUAL_DRAFT_STATUSES)[number];

@Controller('content')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ContentController {
  constructor(
    private readonly repository: ContentRepository,
    private readonly feedbackService: FeedbackService,
    private readonly qualityService: DraftQualityService,
    private readonly draftWriter: DraftWriterService,
    private readonly llm: LlmService,
    private readonly observability: ObservabilityService,
    private readonly extractor: ArticleExtractorService,
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  @Get('drafts')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async getDrafts(
    @Query('skip') skip?: string,
    @Query('take') take?: string,
    @Query('status') status?: string,
    @Query('topicKey') topicKey?: ArticleTopic,
    @Query('sourceType') sourceType?: string,
  ) {
    try {
      return await this.repository.findMany({
        skip: skip ? parseInt(skip, 10) : 0,
        take: take ? parseInt(take, 10) : 20,
        status,
        topicKey,
        sourceType,
      });
    } catch (e: any) {
      throw new BadRequestException(`Failed to fetch drafts: ${e.message}`);
    }
  }

  @Get('drafts/:id')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async getDraft(@Param('id') id: string) {
    return this.repository.findById(id);
  }

  @Post('drafts/:id/versions')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async addVersion(
    @Param('id') id: string,
    @Body() body: { content: string; generatedBy?: string },
  ) {
    return this.repository.addVersion(
      id,
      body.content,
      body.generatedBy || 'USER',
    );
  }

  @Put('drafts/:id/select-version')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async selectVersion(
    @Param('id') id: string,
    @Body() body: { versionId: string },
  ) {
    if (!body?.versionId) {
      throw new BadRequestException('versionId is required');
    }
    return this.repository.selectVersion(id, body.versionId);
  }

  @Put('drafts/:id/image')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async updateImage(
    @Param('id') id: string,
    @Body() body: { customImageUrl: string | null },
  ) {
    return this.repository.updateCustomImage(id, body.customImageUrl ?? null);
  }

  @Put('drafts/:id/carousel')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async updateCarousel(
    @Param('id') id: string,
    @Body() body: { carouselPdfUrl: string | null },
  ) {
    return this.repository.updateCarouselPdf(id, body.carouselPdfUrl ?? null);
  }

  @Put('drafts/:id/status')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async updateStatus(
    @Param('id') id: string,
    @Body() body: { status: ManualDraftStatus },
  ) {
    const status = body?.status;
    // SCHEDULED and PUBLISHED are set by the scheduler, never by hand.
    if (!MANUAL_DRAFT_STATUSES.includes(status)) {
      throw new BadRequestException(
        `status must be one of: ${MANUAL_DRAFT_STATUSES.join(', ')}`,
      );
    }

    const draft = await this.repository.findById(id);
    // Scheduling owns these states: changing them here would leave the draft
    // out of step with its scheduled post.
    if (draft.scheduledPost?.status === 'PUBLISHED' && status !== 'ARCHIVED') {
      throw new BadRequestException('This post has already been published.');
    }
    if (draft.scheduledPost?.status === 'QUEUED') {
      throw new BadRequestException(
        'This post is scheduled. Cancel it in the Calendar before changing it.',
      );
    }
    if (
      status === 'APPROVED' &&
      (!draft.versions || draft.versions.length === 0)
    ) {
      throw new BadRequestException('Cannot approve a draft with no versions');
    }

    const updated = await this.repository.updateStatus(id, status);
    // A failed post whose draft is dropped leaves the Calendar and the
    // failed-posts count instead of waiting for a retry that won't come.
    if (
      draft.scheduledPost?.status === 'FAILED' &&
      (status === 'REJECTED' || status === 'ARCHIVED')
    ) {
      await this.prisma.scheduledPost.update({
        where: { id: draft.scheduledPost.id },
        data: { status: 'CANCELED' },
      });
    }
    if (status === 'APPROVED') {
      this.eventEmitter.emit('draft.approved', { draftId: id });
    }
    return updated;
  }

  @Post('drafts/:id/feedback')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async captureFeedback(
    @Param('id') id: string,
    @Body() body: { originalText: string; editedText: string },
  ) {
    const draft = await this.repository.findById(id);
    return this.feedbackService.captureFeedback(
      body.originalText,
      body.editedText,
      draft.targetPlatform,
      id,
    );
  }

  @Post('drafts/:id/rewrite')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async rewriteDraft(
    @Param('id') id: string,
    @Body()
    body: {
      content: string;
      mode:
        | 'sharpen-hook'
        | 'concise-mobile'
        | 'add-india-case'
        | 'convert-playbook'
        | 'custom';
      customInstruction?: string;
    },
  ) {
    if (!body?.content) {
      throw new BadRequestException('content is required');
    }
    const draft = await this.repository.findById(id);

    const modeInstructions: Record<string, string> = {
      'sharpen-hook':
        'Rewrite ONLY to make the opening 2 lines (first 210 characters before "...see more") razor-sharp, metric-backed, or contrarian while keeping the rest cohesive.',
      'concise-mobile':
        'Tighten this LinkedIn post to 950-1,350 characters with ultra-clean 1-2 line paragraphs and generous whitespace for fast mobile reading.',
      'add-india-case':
        'Enrich this post with a concrete, realistic Indian manufacturing shop-floor context (automotive, electronics, precision engineering, or Tier-1 supplier reality) without fabricating fake statistics.',
      'convert-playbook':
        'Restructure this post into a numbered 4-5 step actionable Framework & Playbook that Plant Heads and Operations Directors will bookmark.',
      custom:
        body.customInstruction ||
        'Improve clarity, specificity, and executive credibility.',
    };

    const instruction =
      modeInstructions[body.mode] || modeInstructions['custom'];

    const prompt = `You are a senior LinkedIn copywriter for IGNOVA CONSULTING ("Connecting Shop Floor to Boardroom").
Rewrite the draft below according to this instruction:
${instruction}

RULES:
- Keep every fact and number exactly as it is. Do not add statistics, company names or quotes that are not in the draft.
- Never use AI clichés ("broader trend", "underscores the growing", "game-changer", "delve", "paradigm shift").
- No markdown (no **bold** or # headings). No follow/like requests and no "Follow IGNOVA CONSULTING" line; the post is published by the IGNOVA page.
- End with a specific question or one-line takeaway, then 3-5 focused hashtags on the last line.
- Output ONLY the rewritten LinkedIn post text (no explanations or markdown fences).

CURRENT DRAFT:
${body.content}`;

    const rewritten = await this.observability.trackRun(
      {
        runType: 'draft-rewrite',
        model: process.env.GEMINI_MODEL_SMART || 'gemini-3.5-flash',
        contextId: id,
      },
      () => this.llm.generateText(prompt, { task: 'writer', temperature: 0.4 }),
    );

    const clean = rewritten.trim();
    const score = this.qualityService.score(clean, {
      sourceText: this.repository.sourceTextFor(draft),
    });
    return { content: clean, score };
  }

  @Post('generate-custom')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async generateCustomDraft(
    @Body()
    body: {
      title: string;
      topicKey: ArticleTopic;
      notes?: string;
      url?: string;
    },
  ) {
    if (!body?.title && !body?.url && !body?.notes) {
      throw new BadRequestException(
        'Provide at least a title, notes, or source URL',
      );
    }

    let resolvedTitle = body.title || 'Custom Industrial Briefing';
    let articleText = '';
    let publisher: string | undefined;
    if (body.url) {
      const extracted = await this.extractor.extractFromUrl(body.url);
      if (extracted.title && !body.title) resolvedTitle = extracted.title;
      if (extracted.fullText) {
        articleText = extracted.fullText;
        try {
          publisher = new URL(extracted.resolvedUrl).hostname.replace(
            /^www\./,
            '',
          );
        } catch {
          publisher = undefined;
        }
      }
    }

    const written = await this.draftWriter.write({
      topicKey: body.topicKey,
      sourceKind: 'custom',
      runType: 'custom-generation',
      material: {
        title: resolvedTitle,
        sourceName: publisher,
        summary: body.notes,
        sourceText: articleText,
      },
    });

    if (written.variants.length === 0) {
      throw new BadRequestException(
        'The writer returned no drafts. Please try again.',
      );
    }

    const topicRecord = await this.prisma.contentTopic.create({
      data: { name: resolvedTitle, isActive: false },
    });

    return this.repository.createDraftWithVersions({
      topicId: topicRecord.id,
      brandVoiceId: written.brandVoiceId,
      targetPlatform: 'LINKEDIN',
      sourceType: 'CUSTOM',
      topicKey: written.topicKey,
      versions: written.variants,
      promptKey: written.promptKey,
      promptVersion: written.promptVersion,
      sourceText: written.factText,
    });
  }
}
