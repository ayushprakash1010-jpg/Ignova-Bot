import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  NotFoundException,
  BadRequestException,
  ConflictException,
  UseGuards,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { CalendarIntelligenceService } from '../../calendar-intelligence/application/calendar-intelligence.service';
import { BufferPublisherService } from '../application/buffer-publisher.service';
import { PublisherCron } from '../application/publisher.cron';
import { ConfirmOutcomeDto } from '../application/dtos/confirm-outcome.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '@ignova/shared-types';
import { Prisma, ScheduledPost } from '@prisma/client';

type PublishingChannel = 'personal' | 'buffer';
const PUBLISHING_CHANNELS: PublishingChannel[] = ['personal', 'buffer'];
const MEDIA_TYPES = ['IMAGE', 'CAROUSEL_PDF', 'NONE'];

@Controller('schedule')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SchedulerController {
  private readonly logger = new Logger(SchedulerController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly calendarService: CalendarIntelligenceService,
    private readonly bufferPublisher: BufferPublisherService,
    private readonly publisherCron: PublisherCron,
  ) {}

  @Get()
  async getScheduledPosts() {
    return this.prisma.scheduledPost.findMany({
      include: {
        draft: { include: { article: true, trend: true, cluster: true } },
      },
      orderBy: { scheduledFor: 'asc' },
    });
  }

  /** Which publishing destinations are usable right now. */
  @Get('channels')
  async getChannels() {
    return {
      buffer: this.bufferPublisher.isConfigured(),
      personal: await this.hasPersonalLinkedIn(),
      defaultChannel: this.bufferPublisher.isConfigured()
        ? 'buffer'
        : 'personal',
    };
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async schedulePost(
    @Body()
    dto: {
      draftId: string;
      scheduledFor?: string;
      publishingChannel?: PublishingChannel;
      mediaType?: 'IMAGE' | 'CAROUSEL_PDF' | 'NONE';
    },
  ) {
    if (!dto?.draftId) throw new BadRequestException('draftId is required');
    if (dto.mediaType && !MEDIA_TYPES.includes(dto.mediaType)) {
      throw new BadRequestException(
        `mediaType must be one of: ${MEDIA_TYPES.join(', ')}`,
      );
    }

    const draft = await this.prisma.contentDraft.findUnique({
      where: { id: dto.draftId },
    });
    if (!draft) throw new NotFoundException('Draft not found');
    if (draft.status !== 'APPROVED')
      throw new BadRequestException('Only approved drafts can be scheduled');

    const channel = await this.resolveChannel(dto.publishingChannel);

    // draftId is unique on scheduled posts: a draft that was cancelled (or
    // failed) earlier re-uses its row instead of crashing on a duplicate insert.
    const existing = await this.prisma.scheduledPost.findUnique({
      where: { draftId: dto.draftId },
    });
    if (existing?.status === 'QUEUED' || existing?.status === 'PUBLISHING') {
      throw new BadRequestException(
        'This draft is already scheduled. Reschedule it from the Calendar.',
      );
    }
    if (existing?.status === 'PUBLISHED') {
      throw new BadRequestException('This draft has already been published.');
    }
    if (existing) this.assertOutcomeKnown(existing);

    let slot: Date;
    let rationale = 'User-selected manual time';
    let recommendedSlot: Date | null = null;

    if (dto.scheduledFor) {
      slot = this.parseDate(dto.scheduledFor);
    } else {
      const rec = await this.calendarService.getRecommendedSlot(dto.draftId);
      slot = rec.slot;
      rationale = rec.rationale;
      recommendedSlot = rec.slot;
    }

    // Every post goes out with a picture: the chosen one, else the cover.
    const mediaType =
      dto.mediaType || (draft.carouselPdfUrl ? 'CAROUSEL_PDF' : 'IMAGE');

    const data = {
      scheduledFor: slot,
      recommendedSlot,
      scheduleRationale: rationale,
      status: 'QUEUED' as const,
      publishingChannel: channel,
      mediaType,
      publishedUrl: null,
      publishConfirmed: null,
      errorMessage: null,
    };

    const scheduled = existing
      ? await this.updateIfUnchanged(existing, data)
      : await this.prisma.scheduledPost.create({
          data: { draftId: dto.draftId, ...data },
        });

    await this.prisma.contentDraft.update({
      where: { id: dto.draftId },
      data: { status: 'SCHEDULED' },
    });

    return scheduled;
  }

  @Put(':id')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async reschedulePost(
    @Param('id') id: string,
    @Body()
    dto: { scheduledFor: string; publishingChannel?: PublishingChannel },
  ) {
    const post = await this.prisma.scheduledPost.findUnique({ where: { id } });
    if (!post) throw new NotFoundException('Scheduled post not found');
    if (post.status !== 'QUEUED' && post.status !== 'FAILED') {
      throw new BadRequestException(
        'Only queued or failed posts can be rescheduled.',
      );
    }
    this.assertOutcomeKnown(post);

    const data: Prisma.ScheduledPostUpdateManyMutationInput = {
      scheduledFor: this.parseDate(dto?.scheduledFor),
    };
    if (dto?.publishingChannel) {
      data.publishingChannel = await this.resolveChannel(dto.publishingChannel);
    }
    // Rescheduling a failed post puts it back in the queue.
    if (post.status === 'FAILED') {
      data.status = 'QUEUED';
      data.errorMessage = null;
    }

    return this.updateIfUnchanged(post, data);
  }

  /**
   * Re-queues a FAILED post for immediate publishing (optionally switching the
   * destination, e.g. to the Company Page) and starts a publish run right away.
   */
  @Post(':id/retry')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async retryPost(
    @Param('id') id: string,
    @Body() dto: { publishingChannel?: PublishingChannel } = {},
  ) {
    const post = await this.prisma.scheduledPost.findUnique({ where: { id } });
    if (!post) throw new NotFoundException('Scheduled post not found');
    if (post.status !== 'FAILED') {
      throw new BadRequestException('Only failed posts can be retried.');
    }
    this.assertOutcomeKnown(post);

    const channel = await this.resolveChannel(
      dto?.publishingChannel ?? (post.publishingChannel as PublishingChannel),
    );

    const updated = await this.updateIfUnchanged(post, {
      status: 'QUEUED',
      errorMessage: null,
      scheduledFor: new Date(),
      publishingChannel: channel,
    });
    await this.prisma.contentDraft.update({
      where: { id: post.draftId },
      data: { status: 'SCHEDULED' },
    });

    // Publish now instead of waiting for the next cron tick. A run claims each
    // post first, so this is safe alongside the cron.
    void this.publisherCron.publishDuePosts().catch((err) => {
      this.logger.error(`Retry publish run failed: ${err?.message}`);
    });

    return updated;
  }

  /**
   * Settles a post whose outcome isn't known, after someone looked on LinkedIn:
   * it is live, or it isn't and can be sent again.
   */
  @Post(':id/confirm')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async confirmOutcome(
    @Param('id') id: string,
    @Body() { live }: ConfirmOutcomeDto,
  ) {
    const post = await this.prisma.scheduledPost.findUnique({ where: { id } });
    if (!post) throw new NotFoundException('Scheduled post not found');
    if (
      post.publishConfirmed !== false ||
      (post.status !== 'PUBLISHED' && post.status !== 'FAILED')
    ) {
      throw new BadRequestException(
        'There is nothing to confirm: the outcome of this post is known.',
      );
    }

    const updated = await this.updateIfUnchanged(
      post,
      live
        ? { status: 'PUBLISHED', publishConfirmed: true, errorMessage: null }
        : {
            status: 'FAILED',
            publishConfirmed: null,
            publishedUrl: null,
            errorMessage:
              'Someone checked and the post is not on LinkedIn. It can be sent again.',
          },
    );
    await this.prisma.contentDraft.update({
      where: { id: post.draftId },
      data: { status: live ? 'PUBLISHED' : 'SCHEDULED' },
    });
    return updated;
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async cancelScheduledPost(@Param('id') id: string) {
    const scheduled = await this.prisma.scheduledPost.findUnique({
      where: { id },
    });
    if (scheduled && scheduled.status !== 'CANCELED') {
      if (scheduled.status === 'PUBLISHED') {
        throw new BadRequestException('Published posts cannot be cancelled.');
      }
      if (scheduled.status === 'PUBLISHING') {
        throw new BadRequestException(
          'This post is being published right now, so it can no longer be cancelled.',
        );
      }
      this.assertOutcomeKnown(scheduled);
      await this.updateIfUnchanged(scheduled, { status: 'CANCELED' });
      await this.prisma.contentDraft.update({
        where: { id: scheduled.draftId },
        data: { status: 'APPROVED' }, // revert to approved
      });
    }
    return { success: true };
  }

  @Get('recommendation/:id')
  async getRecommendation(@Param('id') id: string) {
    return this.calendarService.getRecommendedSlot(id);
  }

  @Get('calendar')
  async getCalendarView() {
    const posts = await this.prisma.scheduledPost.findMany({
      where: {
        status: { in: ['QUEUED', 'PUBLISHING', 'PUBLISHED', 'FAILED'] },
      },
      include: {
        draft: {
          include: {
            brandVoice: true,
            versions: { orderBy: { versionNumber: 'desc' } },
          },
        },
      },
    });

    // Show the version that is (or will be) published, as the publisher
    // does: the selected one, else the newest.
    for (const post of posts) {
      const selected =
        post.draft.versions.find(
          (v) => v.id === post.draft.selectedVersionId,
        ) || post.draft.versions[0];
      post.draft.versions = selected ? [selected] : [];
    }

    // Group by date (YYYY-MM-DD)
    const calendar: Record<string, any[]> = {};
    posts.forEach((p: any) => {
      const date = p.scheduledFor.toISOString().split('T')[0];
      if (!calendar[date]) calendar[date] = [];
      calendar[date].push(p);
    });

    return calendar;
  }

  /** A failed send that may have gone through must not be repeated blindly. */
  private assertOutcomeKnown(post: ScheduledPost): void {
    if (post.status === 'FAILED' && post.publishConfirmed === false) {
      throw new ConflictException(
        'This post may already be on LinkedIn. Check the page, then say in the Calendar whether it is there.',
      );
    }
  }

  /**
   * Updates a post only if its status is still the one just read. Otherwise a
   * second click could put a post that is being sent back in the queue, and it
   * would be published twice.
   */
  private async updateIfUnchanged(
    post: ScheduledPost,
    data: Prisma.ScheduledPostUpdateManyMutationInput,
  ): Promise<ScheduledPost> {
    const { count } = await this.prisma.scheduledPost.updateMany({
      where: { id: post.id, status: post.status },
      data,
    });
    if (count === 0) {
      throw new ConflictException(
        'This post has just changed. Reload the page to see its new status.',
      );
    }
    return this.prisma.scheduledPost.findUniqueOrThrow({
      where: { id: post.id },
    });
  }

  private parseDate(value?: string): Date {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) {
      throw new BadRequestException(
        'scheduledFor must be a valid ISO date-time',
      );
    }
    return date;
  }

  private async hasPersonalLinkedIn(): Promise<boolean> {
    const connection = await this.prisma.oAuthConnection.findFirst({
      where: { provider: 'linkedin' },
      select: { id: true },
    });
    return !!connection;
  }

  /**
   * Validates the requested destination. Defaults to the Company Page webhook
   * when it is configured, and rejects destinations that can't publish, so a
   * post is never queued for a channel that would fail.
   */
  private async resolveChannel(
    requested?: string | null,
  ): Promise<PublishingChannel> {
    const webhookReady = this.bufferPublisher.isConfigured();
    const channel = (requested ||
      (webhookReady ? 'buffer' : 'personal')) as PublishingChannel;

    if (!PUBLISHING_CHANNELS.includes(channel)) {
      throw new BadRequestException(
        `publishingChannel must be one of: ${PUBLISHING_CHANNELS.join(', ')}`,
      );
    }
    if (channel === 'buffer' && !webhookReady) {
      throw new BadRequestException(
        'The Company Page webhook is not configured. Set COMPANY_PAGE_WEBHOOK_URL on the API.',
      );
    }
    if (channel === 'personal' && !(await this.hasPersonalLinkedIn())) {
      throw new BadRequestException(
        'LinkedIn personal profile is not connected. Connect it in Settings, or publish to the IGNOVA Company Page.',
      );
    }
    return channel;
  }
}
