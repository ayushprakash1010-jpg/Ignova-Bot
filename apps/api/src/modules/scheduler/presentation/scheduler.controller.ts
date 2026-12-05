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
  UseGuards,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { CalendarIntelligenceService } from '../../calendar-intelligence/application/calendar-intelligence.service';
import { BufferPublisherService } from '../application/buffer-publisher.service';
import { PublisherCron } from '../application/publisher.cron';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '@ignova/shared-types';
import { Prisma } from '@prisma/client';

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
      include: { article: true },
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
    if (existing?.status === 'QUEUED') {
      throw new BadRequestException(
        'This draft is already scheduled. Reschedule it from the Calendar.',
      );
    }
    if (existing?.status === 'PUBLISHED') {
      throw new BadRequestException('This draft has already been published.');
    }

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

    const inferredMediaType =
      dto.mediaType ||
      (draft.carouselPdfUrl
        ? 'CAROUSEL_PDF'
        : draft.customImageUrl || draft.article?.imageUrl
          ? 'IMAGE'
          : 'NONE');

    const data = {
      scheduledFor: slot,
      recommendedSlot,
      scheduleRationale: rationale,
      status: 'QUEUED' as const,
      publishingChannel: channel,
      mediaType: inferredMediaType,
      publishedUrl: null,
      errorMessage: null,
    };

    const scheduled = existing
      ? await this.prisma.scheduledPost.update({
          where: { id: existing.id },
          data,
        })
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
    if (post.status === 'PUBLISHED' || post.status === 'CANCELED') {
      throw new BadRequestException(
        'Only queued or failed posts can be rescheduled.',
      );
    }

    const data: Prisma.ScheduledPostUpdateInput = {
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

    return this.prisma.scheduledPost.update({ where: { id }, data });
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

    const channel = await this.resolveChannel(
      dto?.publishingChannel ?? (post.publishingChannel as PublishingChannel),
    );

    const updated = await this.prisma.scheduledPost.update({
      where: { id },
      data: {
        status: 'QUEUED',
        errorMessage: null,
        scheduledFor: new Date(),
        publishingChannel: channel,
      },
    });
    await this.prisma.contentDraft.update({
      where: { id: post.draftId },
      data: { status: 'SCHEDULED' },
    });

    // Publish now instead of waiting for the next cron tick. The publisher
    // guards against overlapping runs, so this is safe alongside the cron.
    void this.publisherCron.publishDuePosts().catch((err) => {
      this.logger.error(`Retry publish run failed: ${err?.message}`);
    });

    return updated;
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async cancelScheduledPost(@Param('id') id: string) {
    const scheduled = await this.prisma.scheduledPost.findUnique({
      where: { id },
    });
    if (scheduled) {
      if (scheduled.status === 'PUBLISHED') {
        throw new BadRequestException('Published posts cannot be cancelled.');
      }
      if (scheduled.status !== 'CANCELED') {
        await this.prisma.contentDraft.update({
          where: { id: scheduled.draftId },
          data: { status: 'APPROVED' }, // revert to approved
        });
        await this.prisma.scheduledPost.update({
          where: { id },
          data: { status: 'CANCELED' },
        });
      }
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
      where: { status: { in: ['QUEUED', 'PUBLISHED', 'FAILED'] } },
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
