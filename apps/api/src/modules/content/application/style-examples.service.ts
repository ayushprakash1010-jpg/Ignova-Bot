import { Injectable, Logger } from '@nestjs/common';
import { IgnovaTopicKey } from '@ignova/shared-types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { HOUSE_STYLE_EXAMPLES } from '../../prompts/templates/writer/house-style-examples';
import { FOLLOW_REQUEST } from '../../prompts/templates/writer/writing-rules';

const MIN_EXAMPLE_CHARS = 400;
const MAX_EXAMPLE_CHARS = 2200;

/**
 * Picks style references for the writer prompt. Published posts that an
 * editor rewrote by hand are the strongest signal of the voice the team
 * wants, so they come first (same topic preferred). Built-in house examples
 * fill the remaining slots until the team has enough of its own.
 */
@Injectable()
export class StyleExamplesService {
  private readonly logger = new Logger(StyleExamplesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getExamples(
    topicKey: IgnovaTopicKey | undefined,
    limit = 2,
  ): Promise<string[]> {
    const examples: string[] = [];

    try {
      const editedPosts = await this.findEditedPublishedPosts();
      const ordered = [
        ...editedPosts.filter((p) => p.topicKey === topicKey),
        ...editedPosts.filter((p) => p.topicKey !== topicKey),
      ];
      for (const post of ordered) {
        if (examples.length >= limit) break;
        examples.push(post.content);
      }
    } catch (err: any) {
      this.logger.warn(
        `Could not load published style examples: ${err.message}`,
      );
    }

    const house = [
      ...HOUSE_STYLE_EXAMPLES.filter(
        (e) => topicKey && e.topics.includes(topicKey),
      ),
      ...HOUSE_STYLE_EXAMPLES.filter(
        (e) => !topicKey || !e.topics.includes(topicKey),
      ),
    ];
    for (const example of house) {
      if (examples.length >= limit) break;
      examples.push(example.content);
    }

    return examples;
  }

  /** Selected, hand-edited versions of recently published LinkedIn posts. */
  private async findEditedPublishedPosts(): Promise<
    Array<{ topicKey: string | null; content: string }>
  > {
    const drafts = await this.prisma.contentDraft.findMany({
      where: {
        status: 'PUBLISHED',
        targetPlatform: 'LINKEDIN',
        selectedVersionId: { not: null },
      },
      orderBy: { updatedAt: 'desc' },
      take: 15,
      select: { topicKey: true, selectedVersionId: true },
    });
    if (drafts.length === 0) return [];

    const versions = await this.prisma.contentVersion.findMany({
      where: {
        id: { in: drafts.map((d) => d.selectedVersionId as string) },
        generatedBy: 'USER',
      },
      select: { id: true, content: true },
    });
    const contentById = new Map(versions.map((v) => [v.id, v.content]));

    return drafts
      .map((d) => ({
        topicKey: d.topicKey,
        content: this.clean(contentById.get(d.selectedVersionId as string)),
      }))
      .filter(
        (p) =>
          p.content.length >= MIN_EXAMPLE_CHARS &&
          p.content.length <= MAX_EXAMPLE_CHARS,
      );
  }

  /** Drops follow requests so old posts don't teach the model to add them. */
  private clean(content?: string): string {
    return (content || '')
      .split('\n')
      .filter((line) => !FOLLOW_REQUEST.test(line))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
}
