import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GeminiProvider,
  GroundedResearch,
  LlmOptions,
} from './providers/gemini.provider';
import { OpenAiProvider } from './providers/openai.provider';
import { z } from 'zod';

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private provider: 'gemini' | 'openai' = 'gemini';
  private hasOpenAiKey = false;

  constructor(
    private configService: ConfigService,
    private geminiProvider: GeminiProvider,
    private openaiProvider: OpenAiProvider,
  ) {
    this.provider =
      (this.configService.get<string>('PREFERRED_LLM_PROVIDER') as
        'gemini' | 'openai') || 'gemini';
    const openAiKey = this.configService.get<string>('OPENAI_API_KEY') || '';
    this.hasOpenAiKey =
      openAiKey.trim().length > 10 && openAiKey !== 'dummy-key';
    this.logger.log(
      `Initialized LlmService (primary=${this.provider}, openaiConfigured=${this.hasOpenAiKey})`,
    );
  }

  async generateStructured<T>(
    prompt: string,
    zodSchema: z.ZodSchema<T>,
    options?: LlmOptions,
  ): Promise<T> {
    if (this.provider === 'openai' && this.hasOpenAiKey) {
      try {
        return await this.openaiProvider.generateStructured(
          prompt,
          zodSchema,
          options,
        );
      } catch (err: any) {
        this.logger.warn(
          `OpenAI call failed (${err.message}); falling back to Gemini.`,
        );
      }
    }
    return this.geminiProvider.generateStructured(prompt, zodSchema, options);
  }

  async generateText(prompt: string, options?: LlmOptions): Promise<string> {
    if (this.provider === 'openai' && this.hasOpenAiKey) {
      try {
        return await this.openaiProvider.generateText(prompt, options);
      } catch (err: any) {
        this.logger.warn(
          `OpenAI text call failed (${err.message}); falling back to Gemini.`,
        );
      }
    }
    return this.geminiProvider.generateText(prompt, options);
  }

  /** Throws when Google Search is unavailable or finds nothing; never guesses. */
  async generateGroundedResearch(
    prompt: string,
    options?: LlmOptions,
  ): Promise<GroundedResearch> {
    return this.geminiProvider.generateGroundedResearch(prompt, options);
  }

  async embed(text: string): Promise<number[]> {
    return this.geminiProvider.embed(text);
  }
}
