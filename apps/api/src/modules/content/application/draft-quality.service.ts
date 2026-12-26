import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  IgnovaTopicKey,
  PostIssue,
  PostQuality,
  PostReview,
} from '@ignova/shared-types';
import { LlmService } from '../../llm/llm.service';
import { ObservabilityService } from '../../observability/observability.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import { checkPost } from '../domain/post-checks';
import {
  ContentRepository,
  DraftDetail,
} from '../infrastructure/content.repository';
import { PostVarietyService } from './post-variety.service';
import { resolveTopicKey } from '../domain/topics';

const REVIEW_PROMPT_KEY = 'post-review';

const score = (what: string) =>
  z.number().describe(`${what}, a whole number from 1 (poor) to 5 (excellent)`);

const reviewsSchema = z.object({
  reviews: z
    .array(
      z.object({
        post: z.number().describe('The number of the post'),
        comment: z
          .string()
          .describe('The one change that would improve the post most'),
        usefulness: score('What a plant head can do or decide after reading'),
        specificity: score('How much rests on named facts and figures'),
        viewpoint: score('Whether the post takes a position'),
        fit: score('How honestly the story connects to plant operations'),
        voice: score('Whether it sounds like a person who worked in plants'),
      }),
    )
    .describe('One review per post, in order'),
});

const toScale = (value: number) => Math.min(5, Math.max(1, Math.round(value)));

export interface ReviewRequest {
  topicKey: IgnovaTopicKey;
  sourceText?: string;
  /** Draft, article or cluster id, for the AI call log. */
  contextId?: string;
}

/**
 * Tells editors what is wrong with a post (fixed rules, free) and how good it
 * is (one AI call). The two are kept apart: a post can break no rule and still
 * say nothing.
 */
@Injectable()
export class DraftQualityService {
  constructor(
    private readonly promptService: PromptService,
    private readonly llm: LlmService,
    private readonly observability: ObservabilityService,
    private readonly variety: PostVarietyService,
    private readonly repository: ContentRepository,
  ) {}

  /** Checks edited text against the facts its draft was written from. */
  async check(draft: DraftDetail, content: string): Promise<PostIssue[]> {
    return checkPost(content, {
      sourceText: this.repository.sourceTextFor(draft),
      recentOpenings: await this.variety.recentOpenings(draft.id),
    });
  }

  /**
   * Checks and scores one text of an existing draft. If a saved version has the
   * same text, the result is stored on it. Throws when the AI call fails.
   */
  async reviewDraftText(
    draft: DraftDetail,
    content: string,
  ): Promise<PostQuality> {
    const [issues, [review]] = await Promise.all([
      this.check(draft, content),
      this.reviewPosts([content], {
        topicKey: resolveTopicKey(draft.topicKey ?? draft.article?.topic),
        sourceText: this.repository.sourceTextFor(draft),
        contextId: draft.id,
      }),
    ]);
    if (!review) throw new Error('The AI reviewer returned no score.');

    const quality: PostQuality = { issues, review };
    const saved = draft.versions.find(
      (version) => version.content.trim() === content.trim(),
    );
    if (saved) await this.repository.saveQuality(saved.id, quality);
    return quality;
  }

  /** Scores posts written from the same source in one call, in order. */
  async reviewPosts(
    posts: string[],
    { topicKey, sourceText, contextId }: ReviewRequest,
  ): Promise<Array<PostReview | null>> {
    if (posts.length === 0) return [];
    const prompt = this.promptService.getActive(REVIEW_PROMPT_KEY);
    const { reviews } = await this.observability.trackRun(
      {
        runType: REVIEW_PROMPT_KEY,
        promptKey: REVIEW_PROMPT_KEY,
        promptVersion: prompt.version,
        model: process.env.GEMINI_MODEL_SMART || 'gemini-3.5-flash',
        contextId,
      },
      () =>
        this.llm.generateStructured(
          this.promptService.render(prompt, { topicKey, sourceText, posts }),
          reviewsSchema,
          { task: 'critic', temperature: 0.1 },
        ),
    );

    return posts.map((_, index) => {
      const review = reviews.find((r) => r.post === index + 1);
      return review
        ? {
            comment: review.comment.trim(),
            usefulness: toScale(review.usefulness),
            specificity: toScale(review.specificity),
            viewpoint: toScale(review.viewpoint),
            fit: toScale(review.fit),
            voice: toScale(review.voice),
          }
        : null;
    });
  }
}
