import { Injectable, NotFoundException } from '@nestjs/common';
import { ArticleTopic, ContentStatus, Prisma } from '@prisma/client';
import { PostQuality, RejectReason, reviewScore } from '@ignova/shared-types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import type { WrittenDrafts } from '../application/draft-writer.service';
import { qualityRank } from '../domain/draft-rank';

export type DraftDetail = Awaited<ReturnType<ContentRepository['findById']>>;

/** The columns that hold a version's quality. */
function qualityColumns(quality: PostQuality) {
  return {
    qualityScore: quality.review ? reviewScore(quality.review) : null,
    scoreBreakdown: quality as unknown as Prisma.InputJsonValue,
  };
}

/** Index of the post to show first: fewest serious problems, then best score. */
function bestVariant(variants: WrittenDrafts['variants']): number {
  return variants.reduce(
    (best, { quality }, i) =>
      qualityRank(quality) > qualityRank(variants[best].quality) ? i : best,
    0,
  );
}

@Injectable()
export class ContentRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Saves what the writer produced, with the best post selected. */
  async createDraftWithVersions({
    written,
    ...source
  }: {
    written: WrittenDrafts;
    sourceType: 'ARTICLE' | 'CLUSTER' | 'TREND' | 'PLAYBOOK' | 'CUSTOM';
    articleId?: string;
    clusterId?: string;
    trendId?: string;
    topicId?: string;
  }) {
    const { variants } = written;
    if (variants.length === 0) {
      throw new Error('Cannot create a draft without at least one post.');
    }

    const created = await this.prisma.contentDraft.create({
      data: {
        ...source,
        brandVoiceId: written.brandVoiceId,
        targetPlatform: 'LINKEDIN',
        topicKey: written.topicKey,
        sourceNotes: written.factText || null,
        coverHeadline: written.coverHeadline,
        currentVersion: variants.length,
        versions: {
          create: variants.map(({ archetype, content, quality }, i) => ({
            versionNumber: i + 1,
            content,
            promptKey: written.promptKey,
            promptVersion: written.promptVersion,
            generatedBy: archetype,
            ...qualityColumns(quality),
          })),
        },
      },
      include: { versions: true },
    });

    const best = created.versions.find(
      (version) => version.versionNumber === bestVariant(variants) + 1,
    );
    return this.prisma.contentDraft.update({
      where: { id: created.id },
      data: { selectedVersionId: best?.id },
      include: { versions: { orderBy: { versionNumber: 'desc' } } },
    });
  }

  async findMany(params: {
    skip?: number;
    take?: number;
    status?: ContentStatus;
    articleId?: string;
    topicKey?: ArticleTopic;
    sourceType?: string;
  }) {
    const {
      skip = 0,
      take = 20,
      status,
      articleId,
      topicKey,
      sourceType,
    } = params;
    const where: any = {};
    if (status) where.status = status;
    if (articleId) where.articleId = articleId;
    if (topicKey) where.topicKey = topicKey;
    if (sourceType) where.sourceType = sourceType;

    return this.prisma.contentDraft.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      // Long, and only the studio needs it.
      omit: { sourceNotes: true },
      include: {
        article: {
          select: {
            title: true,
            imageUrl: true,
            topic: true,
            source: { select: { name: true } },
            analysis: { select: { impactScore: true } },
          },
        },
        cluster: {
          select: {
            theme: true,
            articles: {
              select: { id: true, source: { select: { name: true } } },
            },
          },
        },
        trend: { select: { name: true } },
        topic: { select: { name: true } },
        versions: { orderBy: { versionNumber: 'desc' } },
      },
    });
  }

  async findById(id: string) {
    const draft = await this.prisma.contentDraft.findUnique({
      where: { id },
      include: {
        versions: { orderBy: { versionNumber: 'desc' } },
        article: { include: { analysis: true, source: true } },
        cluster: {
          include: { articles: { include: { analysis: true, source: true } } },
        },
        trend: true,
        topic: true,
        scheduledPost: {
          select: {
            id: true,
            status: true,
            scheduledFor: true,
            publishedUrl: true,
            errorMessage: true,
            publishingChannel: true,
            publishConfirmed: true,
          },
        },
      },
    });
    if (!draft) throw new NotFoundException(`Draft ${id} not found`);
    return draft;
  }

  async updateStatus(
    id: string,
    status: ContentStatus,
    rejection: { reason?: RejectReason; note?: string } = {},
  ) {
    const isRejected = status === 'REJECTED';
    return this.prisma.contentDraft.update({
      where: { id },
      data: {
        status,
        rejectReason: isRejected ? (rejection.reason ?? null) : null,
        rejectNote: isRejected ? rejection.note?.trim() || null : null,
        rejectedAt: isRejected ? new Date() : null,
      },
    });
  }

  /** The draft below this one in the queue. After the last comes the first. */
  async findNextId(
    id: string,
    filters: { status: ContentStatus; topicKey?: ArticleTopic },
  ): Promise<string | null> {
    const current = await this.prisma.contentDraft.findUnique({
      where: { id },
      select: { createdAt: true },
    });
    if (!current) throw new NotFoundException(`Draft ${id} not found`);
    const find = (createdAt?: Prisma.DateTimeFilter) =>
      this.prisma.contentDraft.findFirst({
        where: { ...filters, id: { not: id }, createdAt },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
    const next = (await find({ lt: current.createdAt })) ?? (await find());
    return next?.id ?? null;
  }

  async selectVersion(draftId: string, versionId: string) {
    const draft = await this.findById(draftId);
    const exists = draft.versions.some((v) => v.id === versionId);
    if (!exists) {
      throw new NotFoundException(
        `Version ${versionId} does not belong to draft ${draftId}`,
      );
    }
    return this.prisma.contentDraft.update({
      where: { id: draftId },
      data: { selectedVersionId: versionId },
      include: { versions: { orderBy: { versionNumber: 'desc' } } },
    });
  }

  async updateCustomImage(draftId: string, customImageUrl: string | null) {
    await this.findById(draftId);
    return this.prisma.contentDraft.update({
      where: { id: draftId },
      data: { customImageUrl },
      include: {
        versions: { orderBy: { versionNumber: 'desc' } },
        article: { include: { analysis: true } },
      },
    });
  }

  async updateCarouselPdf(draftId: string, carouselPdfUrl: string | null) {
    await this.findById(draftId);
    return this.prisma.contentDraft.update({
      where: { id: draftId },
      data: { carouselPdfUrl },
      include: {
        versions: { orderBy: { versionNumber: 'desc' } },
        article: { include: { analysis: true } },
      },
    });
  }

  /**
   * What a draft was written from, to check edits against. Drafts saved before
   * the notes were kept fall back to their article or story.
   */
  sourceTextFor(draft: DraftDetail): string {
    if (draft.sourceNotes) return draft.sourceNotes;
    const articles = draft.article
      ? [draft.article]
      : (draft.cluster?.articles ?? []);
    return articles
      .flatMap((article) => [article.title, article.rawText])
      .filter((part) => part?.trim())
      .join('\n\n');
  }

  async addVersion(
    draft: DraftDetail,
    version: { content: string; generatedBy: string; quality: PostQuality },
  ) {
    const versionNumber = (draft.versions[0]?.versionNumber || 0) + 1;

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.contentVersion.create({
        data: {
          draftId: draft.id,
          versionNumber,
          content: version.content,
          generatedBy: version.generatedBy,
          ...qualityColumns(version.quality),
        },
      });

      return tx.contentDraft.update({
        where: { id: draft.id },
        data: {
          currentVersion: versionNumber,
          selectedVersionId: created.id,
        },
        include: { versions: { orderBy: { versionNumber: 'desc' } } },
      });
    });
  }

  async saveQuality(versionId: string, quality: PostQuality) {
    await this.prisma.contentVersion.update({
      where: { id: versionId },
      data: qualityColumns(quality),
    });
  }
}
