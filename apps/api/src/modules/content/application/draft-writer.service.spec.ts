import { Logger } from '@nestjs/common';
import { IGNOVA_TOPICS } from '@ignova/shared-types';
import {
  DraftWriterService,
  buildDraftsSchema,
  buildFactText,
} from './draft-writer.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import { HOUSE_STYLE_EXAMPLES } from '../../prompts/templates/writer/house-style-examples';

describe('draft writer helpers', () => {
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

  it('checks facts against the publisher text when there is one', () => {
    expect(
      buildFactText({
        title: 'Title',
        summary: 'Our own summary says 40%.',
        entities: { metrics: ['40%'] },
        originalText: 'The publisher wrote 14%.',
      }),
    ).toBe('The publisher wrote 14%.');
    expect(
      buildFactText({ title: 'Title', summary: '   ', sourceText: 'Body' }),
    ).toBe('Title\n\nBody');
  });
});

describe('DraftWriterService', () => {
  // The IoT house example breaks no rule, so it needs no edit pass.
  const cleanPost = HOUSE_STYLE_EXAMPLES[2].content;
  const flaggedPost = cleanPost.replace(
    'Plenty of them never reach a second line.',
    'About 70% of them never reach a second line.',
  );
  const review = {
    usefulness: 4,
    specificity: 3,
    viewpoint: 4,
    fit: 5,
    voice: 3,
    comment: 'Name the plant.',
  };
  const newsRequest = {
    topicKey: 'IOT_IMPLEMENTATION',
    sourceKind: 'news' as const,
    runType: 'content-generation',
    material: { sourceText: 'A plant connected its presses to the cloud.' },
  };

  let llm: { generateStructured: jest.Mock };
  let observability: { trackRun: jest.Mock };
  let quality: { reviewPosts: jest.Mock };
  let styleExamples: { getExamples: jest.Mock };
  let variety: { chooseFormats: jest.Mock; recentOpenings: jest.Mock };
  let service: DraftWriterService;

  /** What the writer returns, then what the edit pass returns. */
  const modelReturns = (contents: string[], edits?: string[]) => {
    llm.generateStructured.mockResolvedValueOnce({
      variants: contents.map((content) => ({
        archetype: 'Shopfloor Contrarian',
        content,
      })),
    });
    if (edits) {
      llm.generateStructured.mockResolvedValueOnce({
        posts: edits.map((content, i) => ({ post: i + 1, content })),
      });
    }
  };

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    llm = { generateStructured: jest.fn() };
    observability = {
      trackRun: jest.fn((_run: unknown, fn: () => Promise<unknown>) => fn()),
    };
    quality = {
      reviewPosts: jest.fn((posts: string[]) =>
        Promise.resolve(posts.map(() => review)),
      ),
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
      getFeedbackContext: jest.fn().mockResolvedValue('Rule 1: be brief.'),
    };

    service = new DraftWriterService(
      new PromptService(),
      llm as any,
      observability as any,
      brandVoiceService as any,
      feedbackService as any,
      quality as any,
      styleExamples as any,
      variety as any,
      {
        forTopic: jest.fn().mockResolvedValue('The opening was weak.'),
      } as any,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('tells the writer about corrections and rejected drafts', async () => {
    modelReturns([cleanPost]);

    await service.write(newsRequest);

    expect(llm.generateStructured.mock.calls[0][0]).toContain(
      'Rule 1: be brief.\n\nThe opening was weak.',
    );
  });

  it('writes with the topic prompt, then has the posts reviewed', async () => {
    modelReturns([cleanPost, '   ']);

    const result = await service.write({
      ...newsRequest,
      contextId: 'article-1',
      material: { ...newsRequest.material, title: 'Pilot goes live' },
    });

    expect(result).toMatchObject({
      topicKey: 'IOT_IMPLEMENTATION',
      promptKey: 'writer-iot-implementation',
      promptVersion: 'v2',
      brandVoiceId: 'voice-1',
      factText:
        'Pilot goes live\n\nA plant connected its presses to the cloud.',
      variants: [
        {
          archetype: 'Shopfloor Contrarian',
          content: cleanPost,
          quality: { issues: [], review },
        },
      ],
    });
    // One call to write; a clean post needs no edit pass.
    expect(llm.generateStructured).toHaveBeenCalledTimes(1);
    expect(quality.reviewPosts).toHaveBeenCalledWith([cleanPost], {
      topicKey: 'IOT_IMPLEMENTATION',
      sourceText: result.factText,
      contextId: 'article-1',
    });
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

  it('fixes every flagged post in one edit pass and leaves clean ones alone', async () => {
    const otherFlagged = flaggedPost.replace('70%', '85%');
    modelReturns(
      [flaggedPost, cleanPost, otherFlagged],
      ['```\n' + cleanPost + '\n```', cleanPost],
    );

    const result = await service.write(newsRequest);

    expect(llm.generateStructured).toHaveBeenCalledTimes(2);
    const [prompt] = llm.generateStructured.mock.calls[1];
    expect(prompt).toContain('Not in the source, so check or remove: 70%.');
    expect(prompt).toContain('Not in the source, so check or remove: 85%.');
    expect(prompt.match(/<post>/g)).toHaveLength(2);
    expect(result.variants.map((v) => v.content)).toEqual([
      cleanPost,
      cleanPost,
      cleanPost,
    ]);
    expect(result.variants.every((v) => v.quality.issues.length === 0)).toBe(
      true,
    );
  });

  it.each([
    [
      'the edit drops most of the post',
      () => modelReturns([flaggedPost], ['Too short.']),
    ],
    [
      'the edit adds more problems',
      () =>
        modelReturns(
          [flaggedPost],
          [`${flaggedPost}\n\nIt saved ₹9 crore, 95% of cost.`],
        ),
    ],
    [
      'the edit pass fails',
      () => {
        modelReturns([flaggedPost]);
        llm.generateStructured.mockRejectedValueOnce(
          new Error('quota exceeded'),
        );
      },
    ],
  ])('keeps the original, still flagged, when %s', async (_case, arrange) => {
    arrange();

    const result = await service.write(newsRequest);

    expect(result.variants[0].content).toBe(flaggedPost);
    expect(result.variants[0].quality.issues).toEqual([
      {
        level: 'fix',
        message: 'Not in the source, so check or remove: 70%.',
      },
    ]);
  });

  it('keeps the posts, unscored, when the AI review fails', async () => {
    modelReturns([cleanPost]);
    quality.reviewPosts.mockRejectedValue(new Error('quota exceeded'));

    const result = await service.write(newsRequest);

    expect(result.variants[0].quality).toEqual({ issues: [], review: null });
  });

  it('keeps a cover headline only when its numbers are in the source', async () => {
    const headlineFrom = async (coverHeadline: string) => {
      llm.generateStructured.mockResolvedValue({ variants: [], coverHeadline });
      const { coverHeadline: kept } = await service.write({
        ...newsRequest,
        material: { sourceText: 'Scrap fell from 4% to 2% at the Pune plant.' },
      });
      return kept;
    };

    await expect(headlineFrom('"Scrap fell to 2%."')).resolves.toBe(
      'Scrap fell to 2%',
    );
    await expect(headlineFrom('Scrap fell by 70%')).resolves.toBeUndefined();
  });

  it('passes on why the writer turned a story down', async () => {
    llm.generateStructured.mockResolvedValue({
      variants: [],
      skipReason: ' A stock market story. ',
    });

    const result = await service.write(newsRequest);

    expect(result.variants).toEqual([]);
    expect(result.skipReason).toBe('A stock market story.');
  });

  it('ignores a skip reason that comes with posts', async () => {
    llm.generateStructured.mockResolvedValue({
      variants: [{ archetype: 'Shopfloor Contrarian', content: cleanPost }],
      skipReason: 'n/a',
    });

    const result = await service.write(newsRequest);

    expect(result.variants).toHaveLength(1);
    expect(result.skipReason).toBeUndefined();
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
    expect(variety.recentOpenings).toHaveBeenCalledWith();

    const [prompt, schema] = llm.generateStructured.mock.calls[0];
    const accepts = (archetype: string) =>
      schema.safeParse({ variants: [{ archetype, content: 'Post' }] }).success;
    expect(accepts('Mini Case Study')).toBe(true);
    expect(accepts('Framework & Playbook')).toBe(false);
    expect(prompt).toContain('2. "Mini Case Study"');
    expect(prompt).toContain(
      '- Indian plants are adding shifts faster than they add supervisors.',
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
