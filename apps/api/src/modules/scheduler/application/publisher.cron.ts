import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TokenEncryptionService } from '../../../common/encryption/token-encryption.service';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { BufferPublisherService } from './buffer-publisher.service';
import { IGNOVA_BRAND } from '@ignova/shared-types';

@Injectable()
export class PublisherCron {
  private readonly logger = new Logger(PublisherCron.name);
  private redis: Redis;

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly encryption: TokenEncryptionService,
    private readonly configService: ConfigService,
    private readonly bufferPublisher: BufferPublisherService,
  ) {
    this.redis = new Redis(
      this.configService.get<string>('REDIS_URL') || 'redis://localhost:6379',
      { maxRetriesPerRequest: 2, enableReadyCheck: false },
    );
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async handleCron() {
    if (this.configService.get<string>('USE_EXTERNAL_CRON') === 'true') {
      return;
    }
    await this.publishDuePosts();
  }

  /**
   * Postgres-first due check: avoids burning Upstash Redis commands when 0 posts are due.
   */
  async publishDuePosts(): Promise<{ processed: number; published: number }> {
    const now = new Date();
    const readyPosts = await this.prisma.scheduledPost.findMany({
      where: {
        status: 'QUEUED',
        scheduledFor: { lte: now },
      },
      include: {
        draft: {
          include: {
            versions: { orderBy: { versionNumber: 'desc' } },
            article: { select: { imageUrl: true, title: true } },
            topic: { select: { name: true } },
          },
        },
      },
    });

    if (readyPosts.length === 0) {
      return { processed: 0, published: 0 };
    }

    const lockKey = 'cron:publisher:lock';
    try {
      const acquired = await this.redis.set(
        lockKey,
        'locked',
        'PX',
        55000,
        'NX',
      );
      if (!acquired) {
        this.logger.warn('Publisher lock held; skipping duplicate tick.');
        return { processed: 0, published: 0 };
      }
    } catch (redisErr: any) {
      this.logger.warn(`Redis lock check skipped: ${redisErr.message}`);
    }

    let publishedCount = 0;

    for (const post of readyPosts) {
      this.logger.log(`Publishing post ${post.id} (Draft: ${post.draftId})`);
      try {
        const chosenVersion =
          post.draft.versions.find(
            (v) => v.id === (post.draft as any).selectedVersionId,
          ) || post.draft.versions[0];
        const postContent = chosenVersion?.content || '';
        if (!postContent) {
          throw new Error('Draft has no publishable text content.');
        }

        const frontendUrl =
          this.configService.get<string>('FRONTEND_URL') ||
          'https://ignova-bot.vercel.app';
        const fallbackTitle =
          post.draft.article?.title ||
          post.draft.topic?.name ||
          IGNOVA_BRAND.subTagline;

        const resolvedImageUrl =
          (post.draft as any).customImageUrl ||
          post.draft.article?.imageUrl ||
          `${frontendUrl}/api/og?title=${encodeURIComponent(fallbackTitle)}&source=${encodeURIComponent(IGNOVA_BRAND.name)}`;
        const carouselPdfUrl = (post.draft as any).carouselPdfUrl || null;

        let publishedUrl = `https://linkedin.com/posts/ignova-${post.id}`;

        if (post.draft.targetPlatform === 'LINKEDIN') {
          const channel = (post as any).publishingChannel || 'personal';

          if (channel === 'buffer') {
            publishedUrl =
              (await this.bufferPublisher.publishToLinkedInCompanyPage(
                postContent,
                resolvedImageUrl,
                carouselPdfUrl,
              )) || publishedUrl;
          } else {
            publishedUrl = await this.publishToPersonalLinkedIn(
              postContent,
              resolvedImageUrl,
              carouselPdfUrl,
              (post as any).mediaType,
              fallbackTitle,
              publishedUrl,
            );
          }
        }

        await this.prisma.scheduledPost.update({
          where: { id: post.id },
          data: { status: 'PUBLISHED', publishedUrl },
        });
        await this.prisma.contentDraft.update({
          where: { id: post.draftId },
          data: { status: 'PUBLISHED' },
        });

        this.eventEmitter.emit('post.published', { scheduledPostId: post.id });
        publishedCount++;
      } catch (err: any) {
        this.logger.error(`Failed to publish post ${post.id}: ${err.message}`);
        await this.prisma.scheduledPost.update({
          where: { id: post.id },
          data: { status: 'FAILED', errorMessage: err.message },
        });
      }
    }

    return { processed: readyPosts.length, published: publishedCount };
  }

  private async publishToPersonalLinkedIn(
    postContent: string,
    imageUrl: string | null,
    carouselPdfUrl: string | null,
    mediaType: string | null | undefined,
    title: string,
    defaultUrl: string,
  ): Promise<string> {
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
      this.logger.warn(
        'No LinkedIn personal connection found. Marking published in studio mode.',
      );
      return defaultUrl;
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
    });

    if (!response.ok) {
      const errorData = await response.text();
      throw new Error(
        `LinkedIn API Error: ${response.status} ${response.statusText} - ${errorData}`,
      );
    }

    const postId = response.headers.get('x-restli-id');
    return postId
      ? `https://www.linkedin.com/feed/update/${postId}`
      : defaultUrl;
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
        const fileRes = await fetch(mediaUrl);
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
