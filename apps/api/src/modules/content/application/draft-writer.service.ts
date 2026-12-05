import { Injectable, Logger } from '@nestjs/common';
import { ArticleTopic } from '@prisma/client';
import { z } from 'zod';
import { IGNOVA_TOPIC_KEYS, IgnovaTopicKey } from '@ignova/shared-types';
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
import { DraftQualityService } from './draft-quality.service';
import { StyleExamplesService } from './style-examples.service';
import { PostVarietyService } from './post-variety.service';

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
  /** First lines of recent posts to avoid. Omit to use the topic's latest drafts. */
  avoidOpenings?: string[];
  temperature?: number;
}

export interface WrittenDrafts {
  topicKey: IgnovaTopicKey;
  promptKey: string;
  promptVersion: string;
  brandVoiceId?: string;
  variants: Array<{ archetype: string; content: string }>;
  /** Everything the posts were grounded on, for the number check when scoring. */
  factText: string;
}

const POLISH_MIN_CHARS = 200;

/** Falls back to Manufacturing in India for unknown or missing topics. */
export function resolveTopicKey(value: unknown): IgnovaTopicKey {
  const key = String(value || '').toUpperCase();
  return (IGNOVA_TOPIC_KEYS as string[]).includes(key)
    ? (key as IgnovaTopicKey)
    : 'MANUFACTURING_IN_INDIA';
}

/** Most common valid topic in a group of articles (ties: first seen), if any. */
export function dominantTopic(
  topics: Array<string | null | undefined>,
): IgnovaTopicKey | undefined {
  const counts = new Map<IgnovaTopicKey, number>();
  for (const topic of topics) {
    if (topic && (IGNOVA_TOPIC_KEYS as string[]).includes(topic)) {
      const key = topic as IgnovaTopicKey;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  let best: IgnovaTopicKey | undefined;
  for (const [key, count] of counts) {
    if (best === undefined || count > (counts.get(best) ?? 0)) best = key;
  }
  return best;
}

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
  });
}

/** Joins the material into one text block used to verify numbers in the posts. */
export function buildFactText(material: WriterMaterial): string {
  return [
    material.title,
    material.summary,
    material.entities ? JSON.stringify(material.entities) : '',
    material.angle,
    material.groundedResearch,
    material.sourceText,
  ]
    .filter((part) => typeof part === 'string' && part.trim())
    .join('\n\n');
}

function buildPolishPrompt(post: string, warnings: string[]): string {
  return `Edit this LinkedIn post for IGNOVA CONSULTING to fix the issues below. Keep its format, structure, angle and every correct fact.

Issues:
${warnings.map((w) => `- ${w}`).join('\n')}

Rules:
- If a number is listed as not appearing in the source, remove it or replace it with qualitative wording. Do not add any new numbers, names or facts.
- Keep the first two lines sharp and specific. Keep it between 900 and 1,600 characters, with short paragraphs separated by blank lines.
- No markdown, no follow/like requests, no "Follow IGNOVA" line. Keep 3 to 5 hashtags on the last line.
- Output only the edited post text.

Post:
<post>
${post}
</post>`;
}

/** Strips code fences and wrapper tags a model sometimes adds around plain text. */
function cleanModelText(text: string): string {
  return (text || '')
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```\s*$/, '')
    .replace(/^<post>\s*|\s*<\/post>$/g, '')
    .trim();
}

/**
 * Writes LinkedIn drafts for one IGNOVA topic. Every generator (articles,
 * clusters, trends, playbooks, custom briefs) goes through here, so they all
 * get the same per-topic prompt, brand voice, editor feedback, style
 * references and quality polish.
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
  ) {}

  async write(request: WriteDraftsRequest): Promise<WrittenDrafts> {
    const topicKey = resolveTopicKey(request.topicKey);
    const promptKey = TOPIC_WRITER_PROMPT_KEYS[topicKey];
    const promptVersion = this.promptService.getActive(promptKey);
    // IgnovaTopicKey values are the ArticleTopic enum values.
    const topic = topicKey as ArticleTopic;

    const [brandVoice, feedback, styleExamples, rotated, avoidOpenings] =
      await Promise.all([
        this.brandVoiceService.getDefault(),
        this.feedbackService.getFeedbackContext('LINKEDIN', 3),
        this.styleExamples.getExamples(topicKey, 2),
        request.formats?.length
          ? undefined
          : this.variety.chooseFormats(topic, request.sourceKind),
        request.avoidOpenings ?? this.variety.recentOpenings(topic),
      ]);
    const formats = this.resolveFormats(
      request.formats?.length ? request.formats : rotated,
    );

    const prompt = this.promptService.render(promptVersion, {
      ...request.material,
      sourceKind: request.sourceKind,
      formats,
      brandVoice: this.brandVoiceService.buildPromptSection(brandVoice),
      feedback,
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
    const variants = (result.variants || []).filter((v) => v.content?.trim());
    const polished = await this.polishWeakVariants(
      variants,
      factText,
      request.contextId,
    );

    return {
      topicKey,
      promptKey,
      promptVersion: promptVersion.version,
      brandVoiceId: brandVoice?.id,
      variants: polished,
      factText,
    };
  }

  private resolveFormats(requested?: readonly string[]): string[] {
    const valid = (requested || []).filter((name) => POST_FORMATS[name]);
    return valid.length > 0 ? [...new Set(valid)] : [...DEFAULT_POST_FORMATS];
  }

  /**
   * One automatic edit pass for variants that score below 70 or contain
   * numbers missing from the source, AI clichés, follow requests or markdown.
   * The edit is kept only if it scores at least as well as the original.
   */
  private async polishWeakVariants(
    variants: Array<{ archetype: string; content: string }>,
    factText: string,
    contextId?: string,
  ): Promise<Array<{ archetype: string; content: string }>> {
    const model = process.env.GEMINI_MODEL_SMART || 'gemini-3.5-flash';

    return Promise.all(
      variants.map(async (variant) => {
        const before = this.qualityService.score(variant.content, {
          sourceText: factText,
        });
        if (!this.qualityService.needsPolish(before)) return variant;

        try {
          const edited = await this.observability.trackRun(
            { runType: 'draft-polish', model, contextId },
            () =>
              this.llm.generateText(
                buildPolishPrompt(variant.content, before.warnings),
                { task: 'writer', temperature: 0.3 },
              ),
          );
          const text = cleanModelText(edited);
          if (text.length < POLISH_MIN_CHARS) return variant;

          const after = this.qualityService.score(text, {
            sourceText: factText,
          });
          return after.totalScore >= before.totalScore
            ? { ...variant, content: text }
            : variant;
        } catch (err: any) {
          this.logger.warn(`Polish pass skipped: ${err.message}`);
          return variant;
        }
      }),
    );
  }
}
