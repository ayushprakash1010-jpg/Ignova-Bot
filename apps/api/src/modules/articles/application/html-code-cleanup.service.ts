import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { webBaseUrl } from '../../../common/utils/cover-url';
import { decodeEntities } from '../../../common/utils/decode-entities';

/** A cover address holds its headline, so it has the same codes, URL-encoded. */
function cleanCover(imageUrl: string): string {
  if (!imageUrl.includes('/api/og?')) return imageUrl;
  const url = new URL(imageUrl, webBaseUrl());
  const headline = url.searchParams.get('title') ?? '';
  const clean = decodeEntities(headline);
  if (clean === headline) return imageUrl;
  url.searchParams.set('title', clean);
  return url.toString();
}

/**
 * Corrects articles stored before titles were decoded on arrival, such as
 * "India&#039;s", and the covers made from those titles. Runs at every start;
 * once all are corrected it finds nothing.
 *
 * `contentHash` keeps its old value. Known articles are also recognised by
 * their address, so none is imported again.
 */
@Injectable()
export class HtmlCodeCleanupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(HtmlCodeCleanupService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    try {
      const articles = await this.cleanArticles();
      const covers = await this.cleanDraftCovers();
      if (articles + covers > 0) {
        this.logger.log(
          `Replaced HTML codes in ${articles} articles and ${covers} draft covers`,
        );
      }
    } catch (err: any) {
      this.logger.error(`HTML codes were not replaced: ${err.message}`);
    }
  }

  private async cleanArticles(): Promise<number> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        title: string;
        publisher: string | null;
        rawText: string | null;
        imageUrl: string | null;
      }>
    >`
      SELECT id, title, publisher, raw_text AS "rawText", image_url AS "imageUrl"
      FROM "articles"
      WHERE title ~ '&#?[A-Za-z0-9]+;' OR publisher ~ '&#?[A-Za-z0-9]+;'`;

    let cleaned = 0;
    for (const { id, title, publisher, rawText, imageUrl } of rows) {
      const data = {
        title: decodeEntities(title).trim(),
        publisher: publisher && decodeEntities(publisher).trim(),
        rawText: rawText && decodeEntities(rawText),
        imageUrl: imageUrl && cleanCover(imageUrl),
      };
      // "R&D;" looks like a code but isn't one.
      if (data.title === title && data.publisher === publisher) continue;
      await this.prisma.article.update({ where: { id }, data });
      cleaned++;
    }
    return cleaned;
  }

  /** Covers chosen in the studio, on drafts that are still to be posted. */
  private async cleanDraftCovers(): Promise<number> {
    const drafts = await this.prisma.contentDraft.findMany({
      where: {
        status: { notIn: ['PUBLISHED', 'ARCHIVED', 'REJECTED'] },
        customImageUrl: { contains: '/api/og?' },
        AND: { customImageUrl: { contains: '%3B' } },
      },
      select: { id: true, customImageUrl: true },
    });

    let cleaned = 0;
    for (const { id, customImageUrl } of drafts) {
      const cover = cleanCover(customImageUrl!);
      if (cover === customImageUrl) continue;
      await this.prisma.contentDraft.update({
        where: { id },
        data: { customImageUrl: cover },
      });
      cleaned++;
    }
    return cleaned;
  }
}
