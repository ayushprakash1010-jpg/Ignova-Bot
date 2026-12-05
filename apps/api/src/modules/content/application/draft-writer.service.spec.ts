import { Logger } from '@nestjs/common';
import { IGNOVA_TOPICS } from '@ignova/shared-types';
import { DraftQualityService } from './draft-quality.service';
import {
  DraftWriterService,
  buildDraftsSchema,
  buildFactText,
  dominantTopic,
  resolveTopicKey,
} from './draft-writer.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import { HOUSE_STYLE_EXAMPLES } from '../../prompts/templates/writer/house-style-examples';

describe('draft writer helpers', () => {
  it('resolves topic keys case-insensitively and falls back to Manufacturing in India', () => {
    expect(resolveTopicKey('six_sigma')).toBe('SIX_SIGMA');
    expect(resolveTopicKey('GENERAL')).toBe('MANUFACTURING_IN_INDIA');
    expect(resolveTopicKey(undefined)).toBe('MANUFACTURING_IN_INDIA');
  });

  it('picks the most common valid topic, keeping the first one seen on a tie', () => {
    expect(
      dominantTopic(['LEAN_MANUFACTURING', 'SIX_SIGMA', 'SIX_SIGMA', null]),
    ).toBe('SIX_SIGMA');
    expect(dominantTopic(['IOT_IMPLEMENTATION', 'INDUSTRY_4_0'])).toBe(
      'IOT_IMPLEMENTATION',
    );
    expect(dominantTopic([null, undefined, 'GENERAL'])).toBeUndefined();
  });

  it('builds an output schema that only accepts the requested formats', () => {
    const schema = buildDraftsSchema([
      'Executive Brief',
      'Shopfloor Contrarian',
    ]);
    const parse = (archetype: string) =>
      schema.safeParse({ variants: [{ archetype, content: 'Post' }] }).success;

    expect(parse('Executive Brief')).toBe(true);
    expect(parse('Framework & Playbook')).toBe(false);
  });

  it('joins the non-empty parts of the material into the fact text', () => {
    expect(
      buildFactText({
        title: 'Title',
        summary: '   ',
        entities: { companies: ['Tata Motors'] },
        sourceText: 'Body',
      }),
    ).toBe('Title\n\n{"companies":["Tata Motors"]}\n\nBody');
  });
});

describe('DraftWriterService', () => {
  // The IoT house example passes the quality gate, so it needs no polish.
  const strongPost = HOUSE_STYLE_EXAMPLES[2].content;
  const weakPost = strongPost.replace(
    'Plenty of them never reach a second line.',
    'About 70% of them never reach a second line.',
  );
  const newsRequest = {
    topicKey: 'IOT_IMPLEMENTATION',
    sourceKind: 'news' as const,
    runType: 'content-generation',
    material: { sourceText: 'A plant connected its presses to the cloud.' },
  };

  let llm: { generateStructured: jest.Mock; generateText: jest.Mock };
  let observability: { trackRun: jest.Mock };
  let styleExamples: { getExamples: jest.Mock };
  let variety: { chooseFormats: jest.Mock; recentOpenings: jest.Mock };
  let service: DraftWriterService;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    llm = { generateStructured: jest.fn(), generateText: jest.fn() };
    observability = {
      trackRun: jest.fn((_run: unknown, fn: () => Promise<unknown>) => fn()),
    };
    styleExamples = {
      getExamples: jest.fn().mockResolvedValue(['Example post.']),
    };
    variety = {
      chooseFormats: jest
        .fn()
        .mockResolvedValue([
          'Executive Brief',
          'Framework & Playbook',
          'Shopfloor Contrarian',
        ]),
      recentOpenings: jest.fn().mockResolvedValue([]),
    };
    const brandVoiceService = {
      getDefault: jest.fn().mockResolvedValue({ id: 'voice-1' }),
      buildPromptSection: jest
        .fn()
        .mockReturnValue('Tone: direct and practical.'),
    };
    const feedbackService = {
      getFeedbackContext: jest.fn().mockResolvedValue(''),
    };

    service = new DraftWriterService(
      new PromptService(),
      llm as any,
      observability as any,
      brandVoiceService as any,
      feedbackService as any,
      new DraftQualityService(),
      styleExamples as any,
      variety as any,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('writes with the topic prompt and keeps drafts that pass the quality gate', async () => {
    llm.generateStructured.mockResolvedValue({
      variants: [
        { archetype: 'Shopfloor Contrarian', content: strongPost },
        { archetype: 'Executive Brief', content: '   ' },
      ],
    });

    const result = await service.write({
      ...newsRequest,
      contextId: 'article-1',
      material: { ...newsRequest.material, title: 'Pilot goes live' },
    });

    expect(result).toMatchObject({
      topicKey: 'IOT_IMPLEMENTATION',
      promptKey: 'writer-iot-implementation',
      promptVersion: 'v1',
      brandVoiceId: 'voice-1',
      factText:
        'Pilot goes live\n\nA plant connected its presses to the cloud.',
    });
    expect(result.variants).toEqual([
      { archetype: 'Shopfloor Contrarian', content: strongPost },
    ]);
    expect(llm.generateText).not.toHaveBeenCalled();
    expect(styleExamples.getExamples).toHaveBeenCalledWith(
      'IOT_IMPLEMENTATION',
      2,
    );

    const [prompt, , options] = llm.generateStructured.mock.calls[0];
    expect(prompt).toContain(
      `## Topic: ${IGNOVA_TOPICS.IOT_IMPLEMENTATION.label}`,
    );
    expect(prompt).toContain('Tone: direct and practical.');
    expect(prompt).toContain('<example>\nExample post.\n</example>');
    expect(options).toEqual({ task: 'writer', temperature: 0.45 });
    expect(observability.trackRun).toHaveBeenCalledWith(
      expect.objectContaining({
        runType: 'content-generation',
        promptKey: 'writer-iot-implementation',
        contextId: 'article-1',
      }),
      expect.any(Function),
    );
  });

  it('polishes a draft with a figure missing from the source and keeps the better edit', async () => {
    llm.generateStructured.mockResolvedValue({
      variants: [{ archetype: 'Shopfloor Contrarian', content: weakPost }],
    });
    llm.generateText.mockResolvedValue('```\n' + strongPost + '\n```');

    const result = await service.write(newsRequest);

    expect(llm.generateText).toHaveBeenCalledTimes(1);
    expect(llm.generateText.mock.calls[0][0]).toContain(
      "they don't appear in it: 70%",
    );
    expect(observability.trackRun).toHaveBeenCalledWith(
      expect.objectContaining({ runType: 'draft-polish' }),
      expect.any(Function),
    );
    expect(result.variants[0].content).toBe(strongPost);
  });

  it.each([
    [
      'the edit is too short',
      () => llm.generateText.mockResolvedValue('Too short.'),
    ],
    [
      'the edit scores worse',
      () =>
        llm.generateText.mockResolvedValue(
          "Exciting news! In today's fast-paced world this is a game-changer. ".repeat(
            4,
          ),
        ),
    ],
    [
      'the polish call fails',
      () => llm.generateText.mockRejectedValue(new Error('quota exceeded')),
    ],
  ])('keeps the original draft when %s', async (_case, arrange) => {
    llm.generateStructured.mockResolvedValue({
      variants: [{ archetype: 'Shopfloor Contrarian', content: weakPost }],
    });
    arrange();

    const result = await service.write(newsRequest);

    expect(llm.generateText).toHaveBeenCalledTimes(1);
    expect(result.variants[0].content).toBe(weakPost);
  });

  it('falls back to the default topic and formats for unknown values', async () => {
    llm.generateStructured.mockResolvedValue({ variants: [] });

    const result = await service.write({
      topicKey: 'GENERAL',
      sourceKind: 'custom',
      runType: 'custom-generation',
      formats: ['Not A Format'],
      temperature: 0.5,
      material: {},
    });

    expect(result.topicKey).toBe('MANUFACTURING_IN_INDIA');
    expect(result.promptKey).toBe('writer-manufacturing-india');
    expect(result.variants).toEqual([]);
    // An explicit (even if invalid) request is not rotated.
    expect(variety.chooseFormats).not.toHaveBeenCalled();

    const [, schema, options] = llm.generateStructured.mock.calls[0];
    expect(
      schema.safeParse({
        variants: [{ archetype: 'Framework & Playbook', content: 'Post' }],
      }).success,
    ).toBe(true);
    expect(options).toEqual({ task: 'writer', temperature: 0.5 });
  });

  it('rotates formats and avoids recent openings when the caller gives none', async () => {
    variety.chooseFormats.mockResolvedValue([
      'Executive Brief',
      'Mini Case Study',
      'Leadership Reflection',
    ]);
    variety.recentOpenings.mockResolvedValue([
      'Indian plants are adding shifts faster than they add supervisors.',
    ]);
    llm.generateStructured.mockResolvedValue({ variants: [] });

    await service.write({ ...newsRequest, formats: [] });

    expect(variety.chooseFormats).toHaveBeenCalledWith(
      'IOT_IMPLEMENTATION',
      'news',
    );
    expect(variety.recentOpenings).toHaveBeenCalledWith('IOT_IMPLEMENTATION');

    const [prompt, schema] = llm.generateStructured.mock.calls[0];
    const accepts = (archetype: string) =>
      schema.safeParse({ variants: [{ archetype, content: 'Post' }] }).success;
    expect(accepts('Mini Case Study')).toBe(true);
    expect(accepts('Framework & Playbook')).toBe(false);
    expect(prompt).toContain('2. "Mini Case Study"');
    expect(prompt).toContain(
      '## Openings already used\nRecent posts started like this. Open differently.\n- Indian plants are adding shifts faster than they add supervisors.',
    );
  });

  it('uses the formats and openings a caller passes instead of looking them up', async () => {
    llm.generateStructured.mockResolvedValue({ variants: [] });

    await service.write({
      ...newsRequest,
      formats: ['Shopfloor Contrarian'],
      avoidOpenings: ['Downtime is a leadership problem.'],
    });

    expect(variety.chooseFormats).not.toHaveBeenCalled();
    expect(variety.recentOpenings).not.toHaveBeenCalled();
    const [prompt] = llm.generateStructured.mock.calls[0];
    expect(prompt).toContain('- Downtime is a leadership problem.');
    expect(prompt).toContain('1. "Shopfloor Contrarian"');
    expect(prompt).not.toContain('2. "');
  });
});
