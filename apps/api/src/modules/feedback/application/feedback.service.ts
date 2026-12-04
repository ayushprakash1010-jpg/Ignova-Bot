import { Injectable, Logger } from '@nestjs/common';
import { FeedbackRepository } from '../infrastructure/feedback.repository';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DomainEvents } from '@ignova/shared-types';
import { LlmService } from '../../llm/llm.service';

@Injectable()
export class FeedbackService {
  private readonly logger = new Logger(FeedbackService.name);

  constructor(
    private readonly repository: FeedbackRepository,
    private readonly eventEmitter: EventEmitter2,
    private readonly llm: LlmService,
  ) {}

  async captureFeedback(
    originalText: string,
    editedText: string,
    category?: string,
    draftId?: string,
  ) {
    let diffSummary = 'Editor refined hook, tone, or operational specificity.';
    try {
      if (
        originalText &&
        editedText &&
        originalText.trim() !== editedText.trim()
      ) {
        const prompt = `Compare the ORIGINAL LinkedIn draft vs the HUMAN EDITED version for IGNOVA CONSULTING.
Output ONE crisp, actionable style rule (under 25 words) explaining what the editor prefers so future drafts follow this rule.

ORIGINAL:
${originalText.slice(0, 1200)}

EDITED:
${editedText.slice(0, 1200)}`;
        const summary = await this.llm.generateText(prompt, {
          task: 'fast',
          temperature: 0.2,
        });
        if (summary && summary.trim().length > 8) {
          diffSummary = summary.trim().slice(0, 240);
        }
      }
    } catch (err: any) {
      this.logger.debug(`Feedback diff distillation skipped: ${err.message}`);
    }

    const feedback = await this.repository.create({
      originalText,
      editedText,
      category,
      draftId,
      diffSummary,
    });

    this.logger.log(`Feedback captured: ${feedback.id}`);
    this.eventEmitter.emit(DomainEvents.FEEDBACK_CAPTURED, {
      feedbackId: feedback.id,
    });

    return feedback;
  }

  async getFeedbackContext(
    category?: string,
    limit: number = 3,
  ): Promise<string> {
    const examples = await this.repository.findMany({ category, take: limit });

    if (examples.length === 0) return '';

    let context = 'LEARN FROM THESE PAST HUMAN EDITOR CORRECTIONS:\n\n';
    examples.forEach((ex: any, i: number) => {
      context += `Rule ${i + 1}: ${ex.diffSummary || 'Prefer human-edited phrasing.'}\n`;
      context += `Avoid: ${ex.originalText.slice(0, 240)}\n`;
      context += `Prefer: ${ex.editedText.slice(0, 240)}\n\n`;
    });

    return context.trim();
  }
}
