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
import { InfographicService } from '../application/infographic.service';
import {
  DraftWriterService,
  cleanModelText,
} from '../application/draft-writer.service';
import { ReviewPostDto } from '../application/dtos/review-post.dto';
import { draftCoverUrl, postImageUrl } from '../domain/cover';
import { LlmService } from '../../llm/llm.service';
import { ObservabilityService } from '../../observability/observability.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import type { RewriteMode } from '../../prompts/templates/writer/rewrite.v1';
import { ArticleExtractorService } from '../../sources/application/article-extractor.service';
import { resolvePublisher } from '../../sources/domain/publisher';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { RequestTimeout } from '../../../common/decorators/request-timeout.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { toPublicImageUrl, webBaseUrl } from '../../../common/utils/cover-url';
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

const REWRITE_MODES: readonly RewriteMode[] = [
  'sharpen-hook',
  'concise-mobile',
  'add-india-case',
  'convert-playbook',
  'custom',
];
const REWRITE_PROMPT_KEY = 'draft-rewrite';
/** Writing a draft takes up to three AI calls in a row. */
const WRITE_TIMEOUT_MS = 90_000;

@Controller('content')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ContentController {
  constructor(
    private readonly repository: ContentRepository,
    private readonly feedbackService: FeedbackService,
    private readonly qualityService: DraftQualityService,
    private readonly draftWriter: DraftWriterService,
    private readonly llm: LlmService,
    private readonly promptService: PromptService,
    private readonly observability: ObservabilityService,
    private readonly extractor: ArticleExtractorService,
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly infographics: InfographicService,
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
    const draft = await this.repository.findById(id);
    const baseUrl = webBaseUrl();
    return {
      ...draft,
      coverUrl: draftCoverUrl(draft, baseUrl),
      // Exactly what the publisher will send.
      imageUrl: postImageUrl(draft, baseUrl),
      canMakeInfographic: this.infographics.canMake(draft),
    };
  }

  /** The text for an infographic. The web app draws and stores the image. */
  @Post('drafts/:id/infographic')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @RequestTimeout(WRITE_TIMEOUT_MS)
  async createInfographic(@Param('id') id: string) {
    return this.infographics.create(await this.repository.findById(id));
  }

  @Post('drafts/:id/versions')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async addVersion(
    @Param('id') id: string,
    @Body() body: { content: string; generatedBy?: string },
  ) {
    if (!body?.content?.trim()) {
      throw new BadRequestException('content is required');
    }
    const draft = await this.repository.findById(id);
    const issues = await this.qualityService.check(draft, body.content);
    return this.repository.addVersion(draft, {
      content: body.content,
      generatedBy: body.generatedBy || 'USER',
      quality: { issues, review: null },
    });
  }

  /** Scores the text in the editor, whether or not it has been saved. */
  @Post('drafts/:id/review')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @RequestTimeout(WRITE_TIMEOUT_MS)
  async reviewDraft(@Param('id') id: string, @Body() body: ReviewPostDto) {
    const draft = await this.repository.findById(id);
    return this.qualityService.reviewDraftText(draft, body.content);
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
    if (!body?.customImageUrl) {
      return this.repository.updateCustomImage(id, null);
    }
    // Make.com and LinkedIn download the image, so its address must be public.
    const url = toPublicImageUrl(body.customImageUrl, webBaseUrl());
    if (!url) {
      throw new BadRequestException(
        'LinkedIn can only use an image with a public https:// address. Upload the image instead.',
      );
    }
    return this.repository.updateCustomImage(id, url);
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
    if (draft.scheduledPost?.status === 'PUBLISHING') {
      throw new BadRequestException(
        'This post is being published right now. Try again in a few minutes.',
      );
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
  @RequestTimeout(WRITE_TIMEOUT_MS)
  async rewriteDraft(
    @Param('id') id: string,
    @Body()
    body: { content: string; mode: RewriteMode; customInstruction?: string },
  ) {
    if (!body?.content) {
      throw new BadRequestException('content is required');
    }
    const draft = await this.repository.findById(id);
    const prompt = this.promptService.getActive(REWRITE_PROMPT_KEY);

    const rewritten = await this.observability.trackRun(
      {
        runType: REWRITE_PROMPT_KEY,
        promptKey: REWRITE_PROMPT_KEY,
        promptVersion: prompt.version,
        model: process.env.GEMINI_MODEL_SMART || 'gemini-3.5-flash',
        contextId: id,
      },
      () =>
        this.llm.generateText(
          this.promptService.render(prompt, {
            mode: REWRITE_MODES.includes(body.mode) ? body.mode : 'custom',
            customInstruction: body.customInstruction,
            content: body.content,
            sourceText: this.repository.sourceTextFor(draft),
          }),
          { task: 'writer', temperature: 0.4 },
        ),
    );

    const content = cleanModelText(rewritten);
    const issues = await this.qualityService.check(draft, content);
    return { content, quality: { issues, review: null } };
  }

  @Post('generate-custom')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @RequestTimeout(WRITE_TIMEOUT_MS)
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
        publisher = resolvePublisher({
          url: extracted.resolvedUrl,
          siteName: extracted.siteName,
        });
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
      sourceType: 'CUSTOM',
      written,
    });
  }
}
