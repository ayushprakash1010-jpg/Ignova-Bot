import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { z } from 'zod';
import {
  InfographicContent,
  MIN_INFOGRAPHIC_STATS,
} from '@ignova/shared-types';
import { LlmService } from '../../llm/llm.service';
import { ObservabilityService } from '../../observability/observability.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import { publishersToCredit } from '../../sources/domain/publisher';
import {
  ContentRepository,
  DraftDetail,
} from '../infrastructure/content.repository';
import { coverTitle } from '../domain/cover';
import { countFigures, keepSourcedContent } from '../domain/infographic';
import { resolveTopicKey } from '../domain/topics';

const INFOGRAPHIC_PROMPT_KEY = 'infographic';

const infographicSchema = z.object({
  headline: z.string().describe('At most 9 words'),
  stats: z
    .array(
      z.object({
        value: z
          .string()
          .describe('The figure exactly as the source writes it'),
        label: z.string().describe('What it measures, at most 7 words'),
      }),
    )
    .describe('2 to 4 figures from the source, the most important first'),
  points: z
    .array(
      z.object({
        title: z.string().describe('At most 4 words'),
        detail: z.string().describe('One sentence of at most 14 words'),
      }),
    )
    .describe('Exactly 3 points from the source'),
  takeaway: z.string().describe('One sentence of at most 16 words'),
});

/**
 * Chooses the words for a draft's infographic. The web app only draws them, so
 * the figures are checked here, next to the source they must come from.
 */
@Injectable()
export class InfographicService {
  constructor(
    private readonly promptService: PromptService,
    private readonly llm: LlmService,
    private readonly observability: ObservabilityService,
    private readonly repository: ContentRepository,
  ) {}

  /** False when the source has too few figures, so the studio can say so. */
  canMake(draft: DraftDetail): boolean {
    return (
      countFigures(this.repository.sourceTextFor(draft)) >=
      MIN_INFOGRAPHIC_STATS
    );
  }

  async create(draft: DraftDetail): Promise<InfographicContent> {
    if (!this.canMake(draft)) {
      throw new UnprocessableEntityException(
        `The source of this draft has fewer than ${MIN_INFOGRAPHIC_STATS} figures, so there is nothing to put on an infographic. Use the cover instead.`,
      );
    }

    const sourceText = this.repository.sourceTextFor(draft);
    const title = coverTitle(draft);
    const prompt = this.promptService.getActive(INFOGRAPHIC_PROMPT_KEY);
    const written = await this.observability.trackRun(
      {
        runType: INFOGRAPHIC_PROMPT_KEY,
        promptKey: INFOGRAPHIC_PROMPT_KEY,
        promptVersion: prompt.version,
        model: process.env.GEMINI_MODEL_SMART || 'gemini-3.5-flash',
        contextId: draft.id,
      },
      () =>
        this.llm.generateStructured(
          this.promptService.render(prompt, {
            topicKey: resolveTopicKey(draft.topicKey ?? draft.article?.topic),
            title,
            sourceText,
          }),
          infographicSchema,
          { task: 'writer', temperature: 0.2 },
        ),
    );

    const content = keepSourcedContent(written, sourceText);
    if (content.stats.length < MIN_INFOGRAPHIC_STATS) {
      throw new UnprocessableEntityException(
        'The AI did not find enough figures it could back up with the source. Try again, or use the cover.',
      );
    }
    return {
      ...content,
      headline: content.headline || title,
      source: publishersToCredit(
        draft.article ? [draft.article] : (draft.cluster?.articles ?? []),
      ).join(', '),
    };
  }
}
