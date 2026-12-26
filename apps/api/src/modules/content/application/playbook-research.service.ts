import { Injectable, Logger } from '@nestjs/common';
import { PlaybookSubtopic, Prisma } from '@prisma/client';
import { IgnovaTopicKey } from '@ignova/shared-types';
import { z } from 'zod';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { DAY_MS } from '../../../common/utils/ist-time';
import { sanitizeForPrompt } from '../../../common/utils/prompt-sanitizer';
import { LlmService } from '../../llm/llm.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import { ArticleExtractorService } from '../../sources/application/article-extractor.service';
import {
  titleSimilarity,
  titleWords,
} from '../../sources/application/deduplication.engine';
import { GoogleNewsService } from '../../sources/application/google-news.service';
import { HUNTER_SEARCHES } from '../../sources/domain/news-search';
import {
  publisherToCredit,
  resolvePublisher,
} from '../../sources/domain/publisher';
import { isBlockedPublisher } from '../../sources/domain/story-filter';
import { findExactPassage } from '../domain/exact-passage';
import { PLAYBOOK_CATALOG } from '../domain/playbook-catalog';

/** Playbooks are evergreen, so evidence may be up to a year old. */
const WINDOW_DAYS = 365;
const MAX_STORED = 8;
const MAX_NEWS = 20;
/** Articles opened per playbook, and how many of them at once. */
const MAX_READ = 6;
const READ_AT_ONCE = 3;
/** Less text than this is a teaser or a login wall. */
const MIN_ARTICLE_CHARS = 800;
const MAX_ARTICLE_CHARS = 7000;
const MAX_PASSAGES = 5;
/** One passage is a quote, not research. */
const MIN_PASSAGES = 2;
/** The writer's prompt cuts research notes at 3,000 characters. */
const MAX_NOTES_CHARS = 2900;
/** Headlines this alike are the same story from another publisher. */
const SAME_STORY = 0.72;

const NOTES_HEADING =
  'Exact passages from published articles. Use only the facts in them.';

/** The search ran, but it gave nothing that could be used as evidence. */
export class NoEvidenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NoEvidenceError';
  }
}

interface Candidate {
  title: string;
  url: string;
  publisher?: string;
  publishedAt: Date;
  /** Known for stored articles; a news story is opened only when picked. */
  text?: string;
}

interface ReadArticle {
  title: string;
  publisher: string;
  publishedAt: Date;
  text: string;
}

const picksSchema = z.object({
  picks: z
    .array(z.number().int())
    .describe('The numbers of the chosen articles, best first'),
});

const passagesSchema = z.object({
  passages: z.array(
    z.object({
      article: z.number().int().describe('The number of the article'),
      passage: z
        .string()
        .describe('Full sentences, copied exactly from that article'),
    }),
  ),
});

const monthYear = new Intl.DateTimeFormat('en-GB', {
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});

/**
 * Finds what a playbook may be written from: passages copied word for word
 * from real articles, both stored ones and Google News results. The AI only
 * chooses; each passage is looked up in the article before it is used, so
 * nothing it makes up can reach the writer.
 */
@Injectable()
export class PlaybookResearchService {
  private readonly logger = new Logger(PlaybookResearchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly googleNews: GoogleNewsService,
    private readonly extractor: ArticleExtractorService,
    private readonly llm: LlmService,
    private readonly prompts: PromptService,
  ) {}

  /** Research notes for the writer. Throws NoEvidenceError when there is too little. */
  async research(subtopic: PlaybookSubtopic): Promise<string> {
    const candidates = await this.findCandidates(subtopic);
    const picked = await this.choose(subtopic, candidates);
    const articles = await this.read(picked);
    const passages = await this.collectPassages(subtopic, articles);

    const notes = this.writeNotes(passages);
    if (notes.length < MIN_PASSAGES) {
      throw new NoEvidenceError(
        `Not enough evidence: ${notes.length} usable passages in ${articles.length} articles`,
      );
    }
    this.logger.log(
      `Research for "${subtopic.title}": ${notes.length} passages from ${new Set(passages.map((p) => p.article.publisher)).size} publishers`,
    );
    return [NOTES_HEADING, ...notes].join('\n\n');
  }

  /** Stored articles first: they cost no download and passed the relevance check. */
  private async findCandidates(
    subtopic: PlaybookSubtopic,
  ): Promise<Candidate[]> {
    const search = this.searchFor(subtopic);
    const [stored, news] = await Promise.allSettled([
      this.storedArticles(search),
      this.googleNews.search(
        `(${search}) (manufacturing OR factory)`,
        WINDOW_DAYS,
      ),
    ]);
    if (stored.status === 'rejected') throw stored.reason;
    if (news.status === 'rejected') {
      // Stored articles may still be enough.
      this.logger.warn(`Google News search failed: ${news.reason?.message}`);
      if (stored.value.length === 0) {
        throw new Error(
          `Google News could not be searched: ${news.reason?.message}`,
        );
      }
    }

    const candidates: Candidate[] = [...stored.value];
    const known = candidates.map(({ title }) => titleWords(title));
    const stories = news.status === 'fulfilled' ? news.value : [];
    for (const story of stories) {
      if (candidates.length === stored.value.length + MAX_NEWS) break;
      const words = titleWords(story.title);
      if (known.some((title) => titleSimilarity(words, title) >= SAME_STORY)) {
        continue;
      }
      known.push(words);
      candidates.push(story);
    }
    if (candidates.length === 0) {
      throw new NoEvidenceError('No articles were found on this subject');
    }
    return candidates;
  }

  /** The catalogue's terms, or the topic's own for a subject someone added. */
  private searchFor({ topic, title }: PlaybookSubtopic): string {
    const entry = PLAYBOOK_CATALOG.find(
      (candidate) => candidate.topic === topic && candidate.title === title,
    );
    return entry?.search ?? HUNTER_SEARCHES[topic as IgnovaTopicKey];
  }

  private async storedArticles(search: string): Promise<Candidate[]> {
    const words = Prisma.sql`to_tsvector('english', title || ' ' || raw_text)`;
    const query = Prisma.sql`websearch_to_tsquery('english', ${search})`;
    const matches = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "articles"
      WHERE "status" <> 'SKIPPED'
        AND length(raw_text) >= ${MIN_ARTICLE_CHARS}
        AND coalesce(published_at, discovered_at) >= ${new Date(Date.now() - WINDOW_DAYS * DAY_MS)}
        AND ${words} @@ ${query}
      ORDER BY ts_rank(${words}, ${query}) DESC
      LIMIT ${MAX_STORED}`;
    if (matches.length === 0) return [];

    const articles = await this.prisma.article.findMany({
      where: { id: { in: matches.map(({ id }) => id) } },
      include: { source: { select: { url: true } } },
    });
    return articles.map((article) => ({
      title: article.title,
      url: article.externalUrl,
      publisher: publisherToCredit(article) ?? undefined,
      publishedAt: article.publishedAt ?? article.discoveredAt,
      text: article.rawText ?? undefined,
    }));
  }

  private async choose(
    subtopic: PlaybookSubtopic,
    candidates: Candidate[],
  ): Promise<Candidate[]> {
    const { picks } = await this.llm.generateStructured(
      this.prompts.render(this.prompts.getActive('playbook-sources'), {
        ...this.subjectOf(subtopic),
        maxPicks: MAX_READ,
        candidates: candidates.map(({ title, publisher, publishedAt }) => ({
          title,
          publisher,
          date: monthYear.format(publishedAt),
        })),
      }),
      picksSchema,
      { task: 'fast', temperature: 0.1 },
    );
    return [...new Set(picks)]
      .map((number) => candidates[number - 1])
      .filter(Boolean)
      .slice(0, MAX_READ);
  }

  /** The picked articles that can be read and credited. */
  private async read(candidates: Candidate[]): Promise<ReadArticle[]> {
    const articles: ReadArticle[] = [];
    // A few at a time: Render's free plan has 512 MB of memory.
    for (let i = 0; i < candidates.length; i += READ_AT_ONCE) {
      const batch = await Promise.all(
        candidates.slice(i, i + READ_AT_ONCE).map((c) => this.readOne(c)),
      );
      articles.push(...batch.filter((article) => article !== null));
    }
    return articles;
  }

  private async readOne(candidate: Candidate): Promise<ReadArticle | null> {
    let { text, publisher } = candidate;
    if (!text) {
      const page = await this.extractor.extractFromUrl(candidate.url);
      if (isBlockedPublisher(page.resolvedUrl)) return null;
      text = page.fullText;
      publisher = resolvePublisher({
        url: page.resolvedUrl,
        feedPublisher: candidate.publisher,
        siteName: page.siteName,
      });
    }
    if (!text || text.length < MIN_ARTICLE_CHARS || !publisher) return null;
    return {
      title: cleanForPrompt(candidate.title, 300),
      publisher: cleanForPrompt(publisher, 80),
      publishedAt: candidate.publishedAt,
      text: cleanForPrompt(text, MAX_ARTICLE_CHARS),
    };
  }

  private async collectPassages(
    subtopic: PlaybookSubtopic,
    articles: ReadArticle[],
  ): Promise<Array<{ article: ReadArticle; text: string }>> {
    if (articles.length === 0) return [];
    const { passages } = await this.llm.generateStructured(
      this.prompts.render(this.prompts.getActive('playbook-evidence'), {
        ...this.subjectOf(subtopic),
        maxPassages: MAX_PASSAGES,
        articles,
      }),
      passagesSchema,
      { task: 'fast', temperature: 0 },
    );

    const found: Array<{ article: ReadArticle; text: string }> = [];
    for (const { article: number, passage } of passages) {
      const article = articles[number - 1];
      const text = article && findExactPassage(passage, article.text);
      if (!text) {
        this.logger.warn(
          `Dropped a passage that is not in article ${number}: "${passage.slice(0, 80)}"`,
        );
      } else if (!found.some((other) => other.text === text)) {
        found.push({ article, text });
      }
    }
    return found.slice(0, MAX_PASSAGES);
  }

  /** One entry per passage, as many as the writer's prompt has room for. */
  private writeNotes(
    passages: Array<{ article: ReadArticle; text: string }>,
  ): string[] {
    const notes: string[] = [];
    let length = NOTES_HEADING.length;
    for (const { article, text } of passages) {
      const note = `"${text}"\nPublisher: ${article.publisher}, ${monthYear.format(article.publishedAt)}. Article: ${article.title}`;
      length += note.length + 2;
      if (length > MAX_NOTES_CHARS) break;
      notes.push(note);
    }
    return notes;
  }

  private subjectOf({ topic, title, angle }: PlaybookSubtopic) {
    return { topicKey: topic as IgnovaTopicKey, title, angle };
  }
}

/** Sanitised, and without tags that could close the prompt's <article> block. */
function cleanForPrompt(text: string, maxLength: number): string {
  return sanitizeForPrompt(text, maxLength).replace(
    /<\/?\s*article\b[^>]*>/gi,
    '',
  );
}
