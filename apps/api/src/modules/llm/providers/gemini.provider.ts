import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenerativeAI, Schema, SchemaType } from '@google/generative-ai';
import { z } from 'zod';
import Redis from 'ioredis';

export interface LlmOptions {
  model?: string;
  temperature?: number;
  task?: 'fast' | 'writer' | 'critic';
}

/**
 * Converts a Zod schema into a Google Gemini responseSchema, preserving
 * descriptions, enum choices, optionals, nullables, and defaults.
 */
export function zodToGeminiSchema(zodSchema: z.ZodTypeAny): Schema {
  const description = (zodSchema as any).description as string | undefined;
  const attachDesc = (s: Schema): Schema =>
    description ? { ...s, description } : s;

  if (zodSchema instanceof z.ZodOptional) {
    return zodToGeminiSchema(zodSchema.unwrap() as z.ZodTypeAny);
  }
  if (zodSchema instanceof z.ZodNullable) {
    const inner = zodToGeminiSchema(zodSchema.unwrap() as z.ZodTypeAny);
    return attachDesc({ ...inner, nullable: true });
  }
  if (zodSchema instanceof z.ZodDefault) {
    return zodToGeminiSchema((zodSchema._def as any).innerType as z.ZodTypeAny);
  }
  if (zodSchema instanceof z.ZodEnum) {
    const values = ((zodSchema as any).options ||
      (zodSchema._def as any).values ||
      []) as string[];
    return attachDesc({
      type: SchemaType.STRING,
      format: 'enum',
      enum: values,
    });
  }
  if (zodSchema instanceof z.ZodObject) {
    const shape = zodSchema.shape;
    const properties: Record<string, Schema> = {};
    const required: string[] = [];

    for (const [key, val] of Object.entries(shape)) {
      const v = val as z.ZodTypeAny;
      properties[key] = zodToGeminiSchema(v);
      if (!v.isOptional()) {
        required.push(key);
      }
    }

    return attachDesc({
      type: SchemaType.OBJECT,
      properties,
      required,
    });
  }
  if (zodSchema instanceof z.ZodString) {
    return attachDesc({ type: SchemaType.STRING });
  }
  if (zodSchema instanceof z.ZodNumber) {
    return attachDesc({ type: SchemaType.NUMBER });
  }
  if (zodSchema instanceof z.ZodBoolean) {
    return attachDesc({ type: SchemaType.BOOLEAN });
  }
  if (zodSchema instanceof z.ZodArray) {
    const itemSchema = zodToGeminiSchema(zodSchema.element as z.ZodTypeAny);
    return attachDesc({
      type: SchemaType.ARRAY,
      items: itemSchema,
    });
  }

  return attachDesc({ type: SchemaType.STRING });
}

@Injectable()
export class GeminiProvider {
  private readonly logger = new Logger(GeminiProvider.name);
  private genAI: GoogleGenerativeAI;
  private redis: Redis;
  private readonly fastModel: string;
  private readonly smartModel: string;

  constructor(private configService: ConfigService) {
    const apiKey =
      this.configService.get<string>('GEMINI_API_KEY') || 'dummy-key';
    this.genAI = new GoogleGenerativeAI(apiKey);
    this.redis = new Redis(
      this.configService.get<string>('REDIS_URL') || 'redis://localhost:6379',
      { maxRetriesPerRequest: 2, enableReadyCheck: false },
    );
    this.fastModel =
      this.configService.get<string>('GEMINI_MODEL_FAST') ||
      'gemini-3.5-flash-lite';
    this.smartModel =
      this.configService.get<string>('GEMINI_MODEL_SMART') ||
      'gemini-3.5-flash';
  }

  resolveModel(options?: LlmOptions): string {
    if (options?.model) return options.model;
    if (options?.task === 'writer' || options?.task === 'critic') {
      return this.smartModel;
    }
    return this.fastModel;
  }

  async generateStructured<T>(
    prompt: string,
    zodSchema: z.ZodSchema<T>,
    options?: LlmOptions,
  ): Promise<T> {
    const modelName = this.resolveModel(options);
    const schema = zodToGeminiSchema(zodSchema);

    const callWithModel = async (targetModel: string) => {
      const execute = async () => {
        await this.checkRateLimit();
        const model = this.genAI.getGenerativeModel({ model: targetModel });

        const result = await model.generateContent({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: options?.temperature ?? 0.25,
            responseMimeType: 'application/json',
            responseSchema: schema,
          },
        });

        const text = result.response.text();
        const parsed = zodSchema.parse(JSON.parse(text));
        if (
          parsed &&
          typeof parsed === 'object' &&
          result.response.usageMetadata
        ) {
          Object.defineProperty(parsed, 'usageMetadata', {
            value: result.response.usageMetadata,
            enumerable: false,
            configurable: true,
          });
        }
        return parsed;
      };

      return await this.withBackoff(execute);
    };

    try {
      return await callWithModel(modelName);
    } catch (e: any) {
      const isTransient =
        e?.status === 503 ||
        e?.status === 429 ||
        e?.message?.includes('503') ||
        e?.message?.includes('429');
      if (isTransient && modelName !== this.fastModel) {
        this.logger.warn(
          `Gemini "${modelName}" failed (${e.status || 'transient'}). Falling back to "${this.fastModel}"...`,
        );
        return await callWithModel(this.fastModel);
      }
      throw e;
    }
  }

  async generateText(prompt: string, options?: LlmOptions): Promise<string> {
    const modelName = this.resolveModel(options);

    const callWithModel = async (targetModel: string) => {
      const execute = async () => {
        await this.checkRateLimit();
        const model = this.genAI.getGenerativeModel({ model: targetModel });

        const result = await model.generateContent({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: options?.temperature ?? 0.7,
          },
        });

        return result.response.text();
      };

      return this.withBackoff(execute);
    };

    try {
      return await callWithModel(modelName);
    } catch (e: any) {
      const is503 = e?.status === 503 || e?.message?.includes('503');
      if (is503 && modelName !== this.fastModel) {
        this.logger.warn(
          `Gemini "${modelName}" hit 503. Falling back to "${this.fastModel}"...`,
        );
        return await callWithModel(this.fastModel);
      }
      throw e;
    }
  }

  /**
   * Uses Gemini Google Search Grounding (free tier) to pull real-world Indian
   * manufacturing or operational-excellence examples and benchmarks.
   * Falls back cleanly to standard text generation if grounding is unsupported on the key.
   */
  async generateGroundedResearch(
    prompt: string,
    options?: LlmOptions,
  ): Promise<string> {
    const modelName = options?.model || this.smartModel;
    try {
      const execute = async () => {
        await this.checkRateLimit();
        const model = this.genAI.getGenerativeModel({
          model: modelName,
          tools: [{ googleSearch: {} } as any],
        });
        const result = await model.generateContent({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: options?.temperature ?? 0.3,
          },
        });
        return result.response.text();
      };
      return await this.withBackoff(execute, 2);
    } catch (err: any) {
      this.logger.warn(
        `Google Search Grounding unavailable (${err.message}); falling back to ungrounded synthesis.`,
      );
      return this.generateText(prompt, options);
    }
  }

  async embed(text: string): Promise<number[]> {
    const execute = async () => {
      await this.checkRateLimit();
      const model = this.genAI.getGenerativeModel({
        model: 'gemini-embedding-001',
      });
      const result = await model.embedContent(text);
      return result.embedding.values;
    };

    return this.withBackoff(execute);
  }

  private async checkRateLimit(): Promise<void> {
    const limit = Number(this.configService.get('GEMINI_RPM_LIMIT')) || 12;
    const currentMinute = Math.floor(Date.now() / 60000);
    const key = `gemini:rpm:${currentMinute}`;

    try {
      const count = await this.redis.incr(key);
      if (count === 1) {
        await this.redis.expire(key, 60);
      }

      if (count > limit) {
        const msUntilNextMinute = 60000 - (Date.now() % 60000) + 250;
        this.logger.warn(
          `Gemini RPM limit reached (${limit} RPM). Waiting ${msUntilNextMinute}ms`,
        );
        await new Promise((resolve) => setTimeout(resolve, msUntilNextMinute));
        return this.checkRateLimit();
      }
    } catch (err: any) {
      // Never block AI calls if Redis rate-counter is momentarily unavailable
      this.logger.debug(`Redis RPM check skipped: ${err.message}`);
    }
  }

  private async withBackoff<T>(
    fn: () => Promise<T>,
    maxRetries = 3,
  ): Promise<T> {
    let retries = 0;
    while (true) {
      try {
        return await fn();
      } catch (error: any) {
        if (retries >= maxRetries) throw error;

        const status = error?.status || error?.response?.status;
        const msg = String(error?.message || '');
        if (
          status === 429 ||
          status === 503 ||
          msg.includes('429') ||
          msg.includes('503') ||
          msg.includes('fetch failed') ||
          msg.includes('ECONNRESET') ||
          msg.includes('ETIMEDOUT')
        ) {
          retries++;
          const delay = Math.pow(2, retries) * 1500;
          this.logger.warn(
            `Gemini transient error (${status || 'network/429/503'}). Retrying in ${delay}ms (${retries}/${maxRetries})...`,
          );
          await new Promise((resolve) => setTimeout(resolve, delay));
        } else {
          throw error;
        }
      }
    }
  }
}
