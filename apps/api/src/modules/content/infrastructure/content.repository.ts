import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { ArticleTopic } from '@prisma/client';
import { DraftQualityService } from '../application/draft-quality.service';

@Injectable()
export class ContentRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly qualityService: DraftQualityService,
  ) {}

  async createDraftWithVersions(data: {
    articleId?: string;
    clusterId?: string;
    trendId?: string;
    topicId?: string;
    brandVoiceId?: string;
    targetPlatform: string;
    sourceType?: string;
    topicKey?: ArticleTopic;
    versions: Array<string | { content: string; archetype?: string }>;
    promptKey?: string;
    promptVersion?: string;
    /** Source material, so the quality score can flag numbers not found in it. */
    sourceText?: string;
  }) {
    const defaultArchetypes = [
      'Executive Brief',
      'Framework & Playbook',
      'Shopfloor Contrarian',
    ];
    const normalized = (data.versions || [])
      .map((item, idx) => {
        if (typeof item === 'string') {
          return {
            content: item,
            archetype: defaultArchetypes[idx] || `v${idx + 1}`,
          };
        }
        return {
          content: item.content,
          archetype: item.archetype || defaultArchetypes[idx] || `v${idx + 1}`,
        };
      })
      .filter((v) => v.content && v.content.trim().length > 0);

    if (normalized.length === 0) {
      throw new Error(
        'Cannot create a ContentDraft without at least one valid version.',
      );
    }

    const scoredVersions = normalized.map((item, idx) => {
      const breakdown = this.qualityService.score(item.content, {
        sourceText: data.sourceText,
      });
      return {
        versionNumber: idx + 1,
        content: item.content,
        promptKey: data.promptKey,
        promptVersion: data.promptVersion,
        generatedBy: item.archetype,
        qualityScore: breakdown.totalScore,
        scoreBreakdown: breakdown as any,
      };
    });

    const created = await this.prisma.contentDraft.create({
      data: {
        articleId: data.articleId,
        clusterId: data.clusterId,
        trendId: data.trendId,
        topicId: data.topicId,
        brandVoiceId: data.brandVoiceId,
        targetPlatform: data.targetPlatform,
        sourceType: data.sourceType || 'ARTICLE',
        topicKey: data.topicKey,
        currentVersion: scoredVersions.length,
        versions: {
          create: scoredVersions,
        },
      },
      include: { versions: { orderBy: { versionNumber: 'desc' } } },
    });

    // Default selectedVersionId to the highest-scoring variant
    const best = [...created.versions].sort(
      (a, b) => (b.qualityScore ?? 0) - (a.qualityScore ?? 0),
    )[0];
    if (best) {
      return this.prisma.contentDraft.update({
        where: { id: created.id },
        data: { selectedVersionId: best.id },
        include: { versions: { orderBy: { versionNumber: 'desc' } } },
      });
    }

    return created;
  }

  async findMany(params: {
    skip?: number;
    take?: number;
    status?: any;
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
      include: {
        article: {
          include: {
            source: true,
            analysis: true,
          },
        },
        cluster: {
          include: {
            articles: { include: { source: true } },
          },
        },
        trend: true,
        topic: true,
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
          },
        },
      },
    });
    if (!draft) throw new NotFoundException(`Draft ${id} not found`);
    return draft;
  }

  async updateStatus(id: string, status: any) {
    return this.prisma.contentDraft.update({
      where: { id },
      data: { status },
    });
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

  /** Source text of the article or cluster behind a draft, used by the number check. */
  sourceTextFor(draft: Awaited<ReturnType<ContentRepository['findById']>>) {
    const parts: Array<string | null | undefined> = [
      draft.article?.title,
      draft.article?.analysis?.summary,
      draft.article?.rawText,
      draft.cluster?.synthesisText,
      ...(draft.cluster?.articles || []).map((a) => a.analysis?.summary),
    ];
    return parts
      .filter((p): p is string => !!p && p.trim() !== '')
      .join('\n\n');
  }

  async addVersion(draftId: string, content: string, generatedBy = 'USER') {
    const draft = await this.findById(draftId);
    const nextVersion = (draft.versions[0]?.versionNumber || 0) + 1;
    const breakdown = this.qualityService.score(content, {
      sourceText: this.sourceTextFor(draft),
    });

    return this.prisma.$transaction(async (tx: any) => {
      const createdVersion = await tx.contentVersion.create({
        data: {
          draftId,
          versionNumber: nextVersion,
          content,
          generatedBy,
          qualityScore: breakdown.totalScore,
          scoreBreakdown: breakdown as any,
        },
      });

      return tx.contentDraft.update({
        where: { id: draftId },
        data: {
          currentVersion: nextVersion,
          selectedVersionId: createdVersion.id,
        },
        include: { versions: { orderBy: { versionNumber: 'desc' } } },
      });
    });
  }
}
