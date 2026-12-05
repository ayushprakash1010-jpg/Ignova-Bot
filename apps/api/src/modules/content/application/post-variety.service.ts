import { Injectable, Logger } from '@nestjs/common';
import { ArticleTopic } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  DEFAULT_POST_FORMATS,
  POST_FORMATS,
  WriterSourceKind,
} from '../../prompts/templates/writer/post-formats';

/** Variants written per draft. */
export const FORMATS_PER_DRAFT = 3;
/** Recent drafts whose opening lines the writer is told to avoid. */
const OPENINGS_TO_AVOID = 6;
/** Formats unused for longer than this count as never used. */
const ROTATION_WINDOW_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The formats for the next draft: those that suit the source, least recently
 * used first (never used before anything used; ties keep catalog order),
 * returned in catalog order so the editor always lists them the same way.
 */
export function pickFormats(
  sourceKind: WriterSourceKind,
  lastUsed: ReadonlyMap<string, Date>,
  count = FORMATS_PER_DRAFT,
): string[] {
  const catalog = Object.keys(POST_FORMATS);
  const suitable = catalog.filter((name) =>
    POST_FORMATS[name].suits.includes(sourceKind),
  );
  const chosen = new Set(
    [...suitable]
      .sort(
        (a, b) =>
          (lastUsed.get(a)?.getTime() ?? 0) - (lastUsed.get(b)?.getTime() ?? 0),
      )
      .slice(0, count),
  );
  return catalog.filter((name) => chosen.has(name));
}

/** First non-empty line of a post, cut to a prompt-friendly length. */
export function openingLine(post: string, maxLength = 200): string {
  const first =
    (post || '')
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean) ?? '';
  return first.length > maxLength ? `${first.slice(0, maxLength - 1)}…` : first;
}

/**
 * Keeps a topic's posts from all looking alike: rotates the post formats and
 * collects recent opening lines for the writer to avoid. Both are best-effort;
 * a database error falls back to the defaults instead of failing generation.
 */
@Injectable()
export class PostVarietyService {
  private readonly logger = new Logger(PostVarietyService.name);

  constructor(private readonly prisma: PrismaService) {}

  async chooseFormats(
    topicKey: ArticleTopic,
    sourceKind: WriterSourceKind,
  ): Promise<string[]> {
    try {
      const rows = await this.prisma.contentVersion.groupBy({
        by: ['generatedBy'],
        where: {
          generatedBy: { in: Object.keys(POST_FORMATS) },
          createdAt: {
            gte: new Date(Date.now() - ROTATION_WINDOW_DAYS * DAY_MS),
          },
          draft: { topicKey },
        },
        _max: { createdAt: true },
      });
      const lastUsed = new Map<string, Date>();
      for (const row of rows) {
        if (row._max.createdAt)
          lastUsed.set(row.generatedBy, row._max.createdAt);
      }
      return pickFormats(sourceKind, lastUsed);
    } catch (err: any) {
      this.logger.warn(`Format rotation skipped: ${err.message}`);
      return [...DEFAULT_POST_FORMATS];
    }
  }

  /** Opening lines of the latest drafts on a topic (the version that publishes). */
  async recentOpenings(
    topicKey: ArticleTopic,
    limit = OPENINGS_TO_AVOID,
  ): Promise<string[]> {
    try {
      const drafts = await this.prisma.contentDraft.findMany({
        where: { topicKey, status: { notIn: ['REJECTED', 'ARCHIVED'] } },
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: {
          selectedVersionId: true,
          versions: {
            select: { id: true, content: true },
            orderBy: { versionNumber: 'desc' },
          },
        },
      });
      const openings = drafts
        .map((draft) => {
          const version =
            draft.versions.find((v) => v.id === draft.selectedVersionId) ??
            draft.versions[0];
          return version ? openingLine(version.content) : '';
        })
        .filter(Boolean);
      return [...new Set(openings)];
    } catch (err: any) {
      this.logger.warn(`Recent openings skipped: ${err.message}`);
      return [];
    }
  }
}
