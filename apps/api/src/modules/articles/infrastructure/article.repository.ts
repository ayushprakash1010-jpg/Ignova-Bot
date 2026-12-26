import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { ArticleStatus, ArticleTopic, Prisma } from '@prisma/client';

const LIST_INCLUDE = {
  source: { select: { name: true } },
  analysis: { select: { eventCategory: true, impactScore: true } },
} satisfies Prisma.ArticleInclude;

@Injectable()
export class ArticleRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findMany(params: {
    skip?: number;
    take?: number;
    sourceId?: string;
    status?: ArticleStatus;
    topic?: ArticleTopic;
  }) {
    const { skip = 0, take = 20, sourceId, status, topic } = params;
    const where: any = {};
    if (sourceId) where.sourceId = sourceId;
    if (status) where.status = status;
    if (topic) {
      // Filter by the article's own topic field OR by analysis.eventCategory
      where.OR = [{ topic: topic }, { analysis: { eventCategory: topic } }];
    }

    const [items, total] = await Promise.all([
      this.prisma.article.findMany({
        where,
        skip,
        take,
        orderBy: { publishedAt: 'desc' },
        include: LIST_INCLUDE,
      }),
      this.prisma.article.count({ where }),
    ]);

    return { items, total };
  }

  /** Best matches first, in the same shape as `findMany` returns them. */
  async search(query: string, take = 20) {
    const matches = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "articles"
      WHERE "status" != 'SKIPPED'
      AND to_tsvector('english', title || ' ' || coalesce(raw_text, '')) @@ plainto_tsquery('english', ${query})
      ORDER BY ts_rank(to_tsvector('english', title || ' ' || coalesce(raw_text, '')), plainto_tsquery('english', ${query})) DESC
      LIMIT ${take}
    `;
    const articles = await this.prisma.article.findMany({
      where: { id: { in: matches.map(({ id }) => id) } },
      include: LIST_INCLUDE,
    });
    const byId = new Map(articles.map((article) => [article.id, article]));
    return matches.flatMap(({ id }) => byId.get(id) ?? []);
  }

  async findById(id: string) {
    const article = await this.prisma.article.findUnique({
      where: { id },
      include: { source: true, analysis: true },
    });
    if (!article) throw new NotFoundException(`Article ${id} not found`);
    return article;
  }

  async updateStatus(id: string, status: ArticleStatus) {
    return this.prisma.article.update({
      where: { id },
      data: { status },
    });
  }
}
