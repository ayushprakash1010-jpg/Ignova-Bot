import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../../../infrastructure/database/prisma.service';

/** The words of a headline that matter when comparing it with another. */
export function titleWords(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter((word) => word.length > 2),
  );
}

/** Shared words as a share of all words in the two headlines, from 0 to 1. */
export function titleSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let shared = 0;
  for (const word of a) {
    if (b.has(word)) shared++;
  }
  return shared / (a.size + b.size - shared);
}

@Injectable()
export class DeduplicationEngine {
  constructor(private readonly prisma: PrismaService) {}

  generateHash(url: string, title: string, rawText?: string): string {
    const normalize = (str: string) =>
      str
        .toLowerCase()
        .replace(/<[^>]*>?/gm, '')
        .replace(/\s+/g, ' ')
        .trim();
    const content = `${normalize(url)}||${normalize(title)}||${rawText ? normalize(rawText) : ''}`;
    return createHash('sha256').update(content).digest('hex');
  }

  async isDuplicate(hash: string): Promise<boolean> {
    const existing = await this.prisma.article.findUnique({
      where: { contentHash: hash },
      select: { id: true },
    });
    return !!existing;
  }

  /** The same link is the same article, even if a feed has reworded its headline. */
  async isKnownUrl(url: string): Promise<boolean> {
    const existing = await this.prisma.article.findFirst({
      where: { externalUrl: url },
      select: { id: true },
    });
    return !!existing;
  }

  async isSyntacticDuplicate(
    title: string,
    threshold: number = 0.75,
  ): Promise<boolean> {
    const recentDate = new Date();
    recentDate.setHours(recentDate.getHours() - 72); // Look back 3 days

    const recentArticles = await this.prisma.article.findMany({
      where: { discoveredAt: { gte: recentDate } },
      select: { title: true },
    });

    const words = titleWords(title);
    return recentArticles.some(
      (article) =>
        titleSimilarity(words, titleWords(article.title)) >= threshold,
    );
  }
}
