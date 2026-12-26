import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TokenEncryptionService } from '../../../common/encryption/token-encryption.service';
import { webBaseUrl } from '../../../common/utils/cover-url';
import { usesExternalCron } from '../../../common/utils/runtime-mode';
import { ConfigService } from '@nestjs/config';
import { postImageUrl } from '../../content/domain/cover';
import { SsrfGuardService } from '../../../common/security/ssrf-guard.service';
import { JobRunService } from '../../job-runs/application/job-run.service';
import {
  BufferPublisherService,
  CompanyPagePublishResult,
} from './buffer-publisher.service';
import {
  CHECK_PAGE_FIRST,
  UnknownOutcomeError,
  sendError,
} from '../domain/send-errors';
import { IGNOVA_BRAND } from '@ignova/shared-types';

/**
 * A post still marked PUBLISHING after this long was cut off by a restart.
 * Must exceed the slowest send; the Make.com webhook alone may take 2 minutes.
 */
const INTERRUPTED_AFTER_MS = 10 * 60 * 1000;

const DUE_POST_INCLUDE = {
  draft: {
    include: {
      versions: { orderBy: { versionNumber: 'desc' } },
      article: { select: { title: true } },
      topic: { select: { name: true } },
      cluster: { select: { theme: true } },
      trend: { select: { name: true } },
    },
  },
} satisfies Prisma.ScheduledPostInclude;

type DuePost = Prisma.ScheduledPostGetPayload<{
  include: typeof DUE_POST_INCLUDE;
}>;

/** `url` is null when LinkedIn took the post but returned no id. */
type SentPost = Omit<CompanyPagePublishResult, 'url'> & { url: string | null };

/**
 * Publishes due posts, each at most once.
 *
 * A run first claims a post by moving it from QUEUED to PUBLISHING. Only one
 * run can win that, however many are going at the same time. A claimed post is
 * never sent again without a person: if the outcome is unknown, it is marked
 * FAILED with `publishConfirmed: false`, and an editor says whether it is live.
 */
@Injectable()
export class PublisherCron {
  private readonly logger = new Logger(PublisherCron.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly encryption: TokenEncryptionService,
    private readonly configService: ConfigService,
    private readonly bufferPublisher: BufferPublisherService,
    private readonly jobRuns: JobRunService,
    private readonly ssrfGuard: SsrfGuardService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleCron() {
    if (usesExternalCron(this.configService)) return;
    await this.jobRuns.run(
      'publish',
      'SCHEDULED',
      () => this.publishDuePosts(),
      { isIdle: ({ processed }) => processed === 0 },
    );
  }

  /** Safe to call at any time, also while another run is busy. */
  async publishDuePosts(): Promise<{ processed: number; published: number }> {
    const now = new Date();
    const posts = await this.prisma.scheduledPost.findMany({
      where: {
        OR: [
          { status: 'QUEUED', scheduledFor: { lte: now } },
          {
            status: 'PUBLISHING',
            publishStartedAt: {
              lt: new Date(now.getTime() - INTERRUPTED_AFTER_MS),
            },
          },
        ],
      },
      orderBy: { scheduledFor: 'asc' },
      include: DUE_POST_INCLUDE,
    });

    let published = 0;
    for (const post of posts) {
      if (post.status === 'PUBLISHING') {
        await this.flagInterrupted(post);
      } else if (await this.publish(post)) {
        published++;
      }
    }
    return { processed: posts.length, published };
  }

  private async publish(post: DuePost): Promise<boolean> {
    if (!(await this.claim(post.id))) {
      this.logger.log(
        `Skipping post ${post.id}: another run has it, or it was cancelled or moved.`,
      );
      return false;
    }

    this.logger.log(`Publishing post ${post.id} (Draft: ${post.draftId})`);
    let sent: SentPost;
    try {
      sent = await this.send(post);
    } catch (err: any) {
      this.logger.error(`Failed to publish post ${post.id}: ${err.message}`);
      await this.prisma.scheduledPost.update({
        where: { id: post.id },
        data: {
          status: 'FAILED',
          errorMessage: err.message,
          publishConfirmed: err instanceof UnknownOutcomeError ? false : null,
        },
      });
      return false;
    }

    // From here on the post is out. If saving that fails, it stays PUBLISHING
    // and is flagged later; it must not look like a send that can be repeated.
    try {
      await this.prisma.$transaction([
        this.prisma.scheduledPost.update({
          where: { id: post.id },
          data: {
            status: 'PUBLISHED',
            publishedUrl: sent.url,
            publishConfirmed: sent.confirmed,
            errorMessage: null,
          },
        }),
        this.prisma.contentDraft.update({
          where: { id: post.draftId },
          data: { status: 'PUBLISHED' },
        }),
      ]);
    } catch (err: any) {
      this.logger.error(
        `Post ${post.id} was sent, but saving that failed: ${err.message}`,
      );
      return false;
    }
    this.eventEmitter.emit('post.published', { scheduledPostId: post.id });
    return true;
  }

  /** One atomic UPDATE, so two runs can never both get the post. */
  private async claim(postId: string): Promise<boolean> {
    const now = new Date();
    const { count } = await this.prisma.scheduledPost.updateMany({
      where: { id: postId, status: 'QUEUED', scheduledFor: { lte: now } },
      data: {
        status: 'PUBLISHING',
        publishStartedAt: now,
        publishConfirmed: null,
        errorMessage: null,
      },
    });
    return count === 1;
  }

  private async flagInterrupted(post: DuePost): Promise<void> {
    this.logger.error(`Post ${post.id} was cut off while it was being sent.`);
    await this.prisma.scheduledPost.updateMany({
      where: { id: post.id, status: 'PUBLISHING' },
      data: {
        status: 'FAILED',
        publishConfirmed: false,
        errorMessage: `The API stopped while it was sending this post. ${CHECK_PAGE_FIRST}`,
      },
    });
  }

  private async send(post: DuePost): Promise<SentPost> {
    const { draft } = post;
    const chosenVersion =
      draft.versions.find((v) => v.id === draft.selectedVersionId) ||
      draft.versions[0];
    const content = chosenVersion?.content;
    if (!content) {
      throw new Error('Draft has no publishable text content.');
    }
    if (draft.targetPlatform !== 'LINKEDIN') {
      throw new Error(
        `Publishing to ${draft.targetPlatform} is not supported yet.`,
      );
    }

    const title =
      draft.article?.title || draft.topic?.name || IGNOVA_BRAND.subTagline;
    const imageUrl = postImageUrl(draft, webBaseUrl(this.configService));
    const carouselPdfUrl = draft.carouselPdfUrl || null;

    if (post.publishingChannel === 'buffer') {
      return this.bufferPublisher.publishToLinkedInCompanyPage({
        content,
        imageUrl,
        carouselPdfUrl,
        mediaType: post.mediaType,
        title,
        scheduledPostId: post.id,
      });
    }
    const url = await this.publishToPersonalLinkedIn(
      content,
      imageUrl,
      carouselPdfUrl,
      post.mediaType,
      title,
    );
    // LinkedIn itself answered, so this one is known to be live.
    return { url, confirmed: true };
  }

  private async publishToPersonalLinkedIn(
    postContent: string,
    imageUrl: string | null,
    carouselPdfUrl: string | null,
    mediaType: string | null | undefined,
    title: string,
  ): Promise<string | null> {
    const connection = await this.prisma.oAuthConnection.findFirst({
      where: { provider: 'linkedin' },
      orderBy: { createdAt: 'desc' },
    });

    if (connection?.expiresAt) {
      const now = new Date();
      if (connection.expiresAt <= now) {
        throw new Error(
          'LinkedIn access token expired. Reconnect LinkedIn in Settings.',
        );
      }
    }

    if (!connection || !connection.accessToken) {
      // Never mark a post as published when nothing was sent to LinkedIn.
      throw new Error(
        'LinkedIn personal profile is not connected. Connect LinkedIn in Settings, or retry this post via the IGNOVA Company Page (Make.com).',
      );
    }

    const urn = `urn:li:person:${connection.providerAccountId}`;
    const bearerToken = this.encryption.decrypt(connection.accessToken);
    const liVersion =
      this.configService.get<string>('LINKEDIN_API_VERSION') || '202601';

    let mediaContent: any = undefined;

    if (mediaType === 'CAROUSEL_PDF' && carouselPdfUrl) {
      const docUrn = await this.uploadMediaToLinkedIn(
        'documents',
        urn,
        carouselPdfUrl,
        bearerToken,
        liVersion,
      );
      if (docUrn) {
        mediaContent = {
          media: { title: title.slice(0, 120), id: docUrn },
        };
      }
    }

    if (!mediaContent && mediaType !== 'NONE' && imageUrl) {
      const imgUrn = await this.uploadMediaToLinkedIn(
        'images',
        urn,
        imageUrl,
        bearerToken,
        liVersion,
      );
      if (imgUrn) {
        mediaContent = {
          media: { id: imgUrn },
        };
      }
    }

    const payload: any = {
      author: urn,
      commentary: postContent,
      visibility: 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    };
    if (mediaContent) {
      payload.content = mediaContent;
    }

    const response = await fetch('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        'Content-Type': 'application/json',
        'LinkedIn-Version': liVersion,
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify(payload),
    }).catch((err) => {
      throw sendError(err, 'LinkedIn');
    });

    if (!response.ok) {
      const errorData = await response.text();
      throw new Error(
        `LinkedIn API Error: ${response.status} ${response.statusText} - ${errorData}`,
      );
    }

    const postId = response.headers.get('x-restli-id');
    return postId ? `https://www.linkedin.com/feed/update/${postId}` : null;
  }

  private async uploadMediaToLinkedIn(
    kind: 'images' | 'documents',
    ownerUrn: string,
    mediaUrl: string,
    bearerToken: string,
    liVersion: string,
  ): Promise<string | null> {
    try {
      let binaryBuffer: Buffer;
      if (mediaUrl.startsWith('data:')) {
        const base64Part = mediaUrl.split(',')[1];
        binaryBuffer = Buffer.from(base64Part, 'base64');
      } else {
        const fileRes = await this.ssrfGuard.fetch(mediaUrl);
        if (!fileRes.ok) return null;
        binaryBuffer = Buffer.from(await fileRes.arrayBuffer());
      }

      const initRes = await fetch(
        `https://api.linkedin.com/rest/${kind}?action=initializeUpload`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${bearerToken}`,
            'Content-Type': 'application/json',
            'LinkedIn-Version': liVersion,
            'X-Restli-Protocol-Version': '2.0.0',
          },
          body: JSON.stringify({
            initializeUploadRequest: { owner: ownerUrn },
          }),
        },
      );

      if (!initRes.ok) {
        this.logger.warn(
          `LinkedIn ${kind} initializeUpload returned ${initRes.status}; falling back gracefully.`,
        );
        return null;
      }

      const initJson: any = await initRes.json();
      const uploadUrl = initJson?.value?.uploadUrl;
      const assetUrn =
        initJson?.value?.image || initJson?.value?.document || null;
      if (!uploadUrl || !assetUrn) return null;

      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type':
            kind === 'documents' ? 'application/pdf' : 'image/png',
        },
        body: new Uint8Array(binaryBuffer),
      });

      if (!putRes.ok) {
        this.logger.warn(
          `LinkedIn ${kind} PUT upload failed: ${putRes.status}`,
        );
        return null;
      }

      return assetUrn;
    } catch (err: any) {
      this.logger.warn(`LinkedIn ${kind} upload skipped: ${err.message}`);
      return null;
    }
  }
}
