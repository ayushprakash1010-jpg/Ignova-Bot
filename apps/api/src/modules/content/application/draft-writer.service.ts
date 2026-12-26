import { Injectable, Logger } from '@nestjs/common';
import { ArticleTopic } from '@prisma/client';
import { z } from 'zod';
import { IgnovaTopicKey, PostIssue, PostQuality } from '@ignova/shared-types';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import { TOPIC_WRITER_PROMPT_KEYS } from '../../prompts/infrastructure/prompt-registry';
import {
  DEFAULT_POST_FORMATS,
  POST_FORMATS,
  WriterSourceKind,
} from '../../prompts/templates/writer/post-formats';
import { LlmService } from '../../llm/llm.service';
import { ObservabilityService } from '../../observability/observability.service';
import { BrandVoiceService } from '../../brand-intelligence/application/brand-voice.service';
import { FeedbackService } from '../../feedback/application/feedback.service';
import { PostCheckContext, checkPost, countFixes } from '../domain/post-checks';
import { cleanCoverHeadline } from '../domain/cover';
import { resolveTopicKey } from '../domain/topics';
import { DraftQualityService } from './draft-quality.service';
import { StyleExamplesService } from './style-examples.service';
import { PostVarietyService } from './post-variety.service';
import { RejectLessonsService } from './reject-lessons.service';

/** What a post is written from. Every field is optional; give what the source has. */
export interface WriterMaterial {
  title?: string;
  sourceName?: string;
  summary?: string;
  entities?: unknown;
  sourceText?: string;
  angle?: string;
  targetAudience?: string;
  groundedResearch?: string;
  /**
   * The publishers' own text, when the fields above include a model's summary
   * of it. Facts in the posts are checked against this instead.
   */
  originalText?: string;
}

export interface WriteDraftsRequest {
  topicKey?: string | null;
  sourceKind: WriterSourceKind;
  material: WriterMaterial;
  /** AgentRun.runType for observability, e.g. "content-generation". */
  runType: string;
  /** AgentRun.contextId (a UUID) such as the article or cluster id. */
  contextId?: string;
  /**
   * Format names from POST_FORMATS. Omit to rotate through the formats that
   * suit the source; unknown names fall back to the standard three.
   */
  formats?: readonly string[];
  /** First lines of recent posts to avoid. Omit to use the latest drafts. */
  avoidOpenings?: string[];
  temperature?: number;
}

export interface WrittenDrafts {
  topicKey: IgnovaTopicKey;
  promptKey: string;
  promptVersion: string;
  brandVoiceId?: string;
  variants: WrittenPost[];
  /** For the cover image. Missing when the writer's headline can't be used. */
  coverHeadline?: string;
  /** Why the writer turned the story down, when `variants` is empty. */
  skipReason?: string;
  /** Everything the posts were written from. Saved with the draft. */
  factText: string;
}

export interface WrittenPost {
  archetype: string;
  content: string;
  quality: PostQuality;
}

interface CheckedPost {
  archetype: string;
  content: string;
  issues: PostIssue[];
}

const POLISH_PROMPT_KEY = 'draft-polish';

const polishedPostsSchema = z.object({
  posts: z.array(
    z.object({
      post: z.number().describe('The number of the post'),
      content: z.string().describe('The complete edited post'),
    }),
  ),
});

/** zod schema for the writer's JSON output, limited to the requested formats. */
export function buildDraftsSchema(formats: readonly string[]) {
  const [first, ...rest] = formats;
  return z.object({
    variants: z
      .array(
        z.object({
          archetype: z
            .enum([first, ...rest] as [string, ...string[]])
            .describe(
              `Post format, exactly one of: ${formats.map((f) => `"${f}"`).join(', ')}`,
            ),
          content: z
            .string()
            .describe('The complete LinkedIn post, ready to publish'),
        }),
      )
      .describe(
        `Exactly ${formats.length} posts, one per format, in this order: ${formats.join(', ')}`,
      ),
    coverHeadline: z
      .string()
      .optional()
      .describe('Headline for the cover image, at most 8 words'),
    skipReason: z
      .string()
      .optional()
      .describe('Only when no posts are returned: why the story does not fit'),
  });
}

/** The facts a post may use: what the numbers in it are checked against. */
export function buildFactText(material: WriterMaterial): string {
  if (material.originalText?.trim()) return material.originalText.trim();
  return [
    material.title,
    material.summary,
    material.angle,
    material.groundedResearch,
    material.sourceText,
  ]
    .filter((part) => part?.trim())
    .join('\n\n');
}

/** Strips code fences and wrapper tags a model sometimes adds around plain text. */
export function cleanModelText(text: string): string {
  return (text || '')
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```\s*$/, '')
    .replace(/^<post>\s*|\s*<\/post>$/g, '')
    .trim();
}

/** Fewer serious problems wins; then fewer problems of any kind. */
function isCleaner(after: PostIssue[], before: PostIssue[]): boolean {
  const difference = countFixes(before) - countFixes(after);
  return difference > 0 || (difference === 0 && after.length < before.length);
}

/**
 * Writes LinkedIn drafts for one IGNOVA topic. Every generator (articles,
 * clusters, trends, playbooks, custom briefs) goes through here, so they all
 * get the same per-topic prompt, brand voice, editor feedback, style
 * references, format check and AI review.
 */
@Injectable()
export class DraftWriterService {
  private readonly logger = new Logger(DraftWriterService.name);

  constructor(
    private readonly promptService: PromptService,
    private readonly llm: LlmService,
    private readonly observability: ObservabilityService,
    private readonly brandVoiceService: BrandVoiceService,
    private readonly feedbackService: FeedbackService,
    private readonly qualityService: DraftQualityService,
    private readonly styleExamples: StyleExamplesService,
    private readonly variety: PostVarietyService,
    private readonly rejectLessons: RejectLessonsService,
  ) {}

  async write(request: WriteDraftsRequest): Promise<WrittenDrafts> {
    const topicKey = resolveTopicKey(request.topicKey);
    const promptKey = TOPIC_WRITER_PROMPT_KEYS[topicKey];
    const promptVersion = this.promptService.getActive(promptKey);
    // IgnovaTopicKey values are the ArticleTopic enum values.
    const topic = topicKey as ArticleTopic;

    const [
      brandVoice,
      corrections,
      rejections,
      styleExamples,
      rotated,
      avoidOpenings,
    ] = await Promise.all([
      this.brandVoiceService.getDefault(),
      this.feedbackService.getFeedbackContext('LINKEDIN', 3),
      this.rejectLessons.forTopic(topic),
      this.styleExamples.getExamples(topicKey, 2),
      request.formats?.length
        ? undefined
        : this.variety.chooseFormats(topic, request.sourceKind),
      request.avoidOpenings ?? this.variety.recentOpenings(),
    ]);
    const formats = this.resolveFormats(
      request.formats?.length ? request.formats : rotated,
    );

    const prompt = this.promptService.render(promptVersion, {
      ...request.material,
      sourceKind: request.sourceKind,
      formats,
      brandVoice: this.brandVoiceService.buildPromptSection(brandVoice),
      feedback: [corrections, rejections].filter(Boolean).join('\n\n'),
      styleExamples,
      avoidOpenings,
    });

    const model = process.env.GEMINI_MODEL_SMART || 'gemini-3.5-flash';
    const result = await this.observability.trackRun(
      {
        runType: request.runType,
        promptKey,
        promptVersion: promptVersion.version,
        model,
        contextId: request.contextId,
      },
      () =>
        this.llm.generateStructured(prompt, buildDraftsSchema(formats), {
          task: 'writer',
          temperature: request.temperature ?? 0.45,
        }),
    );

    const factText = buildFactText(request.material);
    const context = { sourceText: factText, recentOpenings: avoidOpenings };
    const checked = (result.variants || [])
      .filter((v) => v.content?.trim())
      .map((v) => ({ ...v, issues: checkPost(v.content, context) }));
    const polished = await this.polish(checked, context, request.contextId);
    const reviews = await this.review(polished, {
      topicKey,
      sourceText: factText,
      contextId: request.contextId,
    });

    return {
      topicKey,
      promptKey,
      promptVersion: promptVersion.version,
      brandVoiceId: brandVoice?.id,
      variants: polished.map(({ archetype, content, issues }, i) => ({
        archetype,
        content,
        quality: { issues, review: reviews[i] ?? null },
      })),
      coverHeadline: cleanCoverHeadline(result.coverHeadline, factText),
      skipReason:
        polished.length === 0
          ? result.skipReason?.trim() || undefined
          : undefined,
      factText,
    };
  }

  private resolveFormats(requested?: readonly string[]): string[] {
    const valid = (requested || []).filter((name) => POST_FORMATS[name]);
    return valid.length > 0 ? [...new Set(valid)] : [...DEFAULT_POST_FORMATS];
  }

  /**
   * One edit pass, in a single call, over the posts the format check found
   * problems in. An edit is kept only if it leaves fewer problems.
   */
  private async polish(
    posts: CheckedPost[],
    context: PostCheckContext,
    contextId?: string,
  ): Promise<CheckedPost[]> {
    const flagged = posts.filter((post) => post.issues.length > 0);
    if (flagged.length === 0) return posts;

    try {
      const prompt = this.promptService.getActive(POLISH_PROMPT_KEY);
      const { posts: edits } = await this.observability.trackRun(
        {
          runType: POLISH_PROMPT_KEY,
          promptKey: POLISH_PROMPT_KEY,
          promptVersion: prompt.version,
          model: process.env.GEMINI_MODEL_SMART || 'gemini-3.5-flash',
          contextId,
        },
        () =>
          this.llm.generateStructured(
            this.promptService.render(prompt, {
              posts: flagged.map(({ content, issues }) => ({
                content,
                issues: issues.map((issue) => issue.message),
              })),
            }),
            polishedPostsSchema,
            { task: 'writer', temperature: 0.3 },
          ),
      );

      return posts.map((post) => {
        const number = flagged.indexOf(post) + 1;
        const edit = edits.find((e) => number > 0 && e.post === number);
        const content = cleanModelText(edit?.content ?? '');
        // A model that drops half the post would also drop its problems.
        if (content.length < post.content.length / 2) return post;
        const issues = checkPost(content, context);
        return isCleaner(issues, post.issues)
          ? { ...post, content, issues }
          : post;
      });
    } catch (err: any) {
      this.logger.warn(`Polish pass skipped: ${err.message}`);
      return posts;
    }
  }

  /** A failed review leaves the posts unscored; it never blocks the draft. */
  private async review(
    posts: CheckedPost[],
    request: Parameters<DraftQualityService['reviewPosts']>[1],
  ): ReturnType<DraftQualityService['reviewPosts']> {
    try {
      return await this.qualityService.reviewPosts(
        posts.map((post) => post.content),
        request,
      );
    } catch (err: any) {
      this.logger.warn(`AI review skipped: ${err.message}`);
      return [];
    }
  }
}
