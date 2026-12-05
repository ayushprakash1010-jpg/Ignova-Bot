import { Logger } from '@nestjs/common';
import {
  ContentGenerationProcessor,
  publisherFor,
} from './content-generation.processor';

const LONG_TEXT =
  'The plant added a second shift and a new press line. '.repeat(20);

describe('publisherFor', () => {
  it('credits the configured source for crawled articles', () => {
    expect(
      publisherFor({
        externalUrl: 'https://www.livemint.com/x',
        source: { name: 'Mint — Industry' },
        author: 'A Reporter',
        isAiHunted: false,
      }),
    ).toBe('Mint — Industry');
  });

  it('credits the stored publisher, then the hostname, for hunted articles', () => {
    const hunted = {
      externalUrl: 'https://www.economictimes.indiatimes.com/x',
      source: { name: 'Ignova AI Hunter' },
      isAiHunted: true,
    };

    expect(publisherFor({ ...hunted, author: 'The Economic Times' })).toBe(
      'The Economic Times',
    );
    expect(publisherFor({ ...hunted, author: null })).toBe(
      'economictimes.indiatimes.com',
    );
  });
});

describe('ContentGenerationProcessor', () => {
  let prisma: any;
  let draftWriter: { write: jest.Mock };
  let contentRepository: { createDraftWithVersions: jest.Mock };
  let processor: ContentGenerationProcessor;

  const articleWith = (overrides: Record<string, unknown> = {}) => ({
    id: 'article-1',
    title: 'New press line',
    author: 'The Economic Times',
    externalUrl: 'https://economictimes.indiatimes.com/press-line',
    rawText: LONG_TEXT,
    status: 'CLUSTERED',
    topic: 'LEAN_MANUFACTURING',
    source: {
      name: 'Ignova AI Hunter',
      url: 'https://news.google.com/ignova-hunter',
    },
    analysis: {
      impactScore: 9,
      summary: 'Summary',
      entities: {},
      eventCategory: 'LEAN_MANUFACTURING',
    },
    ...overrides,
  });

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    prisma = {
      article: {
        findUnique: jest.fn().mockResolvedValue(articleWith()),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    draftWriter = {
      write: jest.fn().mockResolvedValue({
        topicKey: 'LEAN_MANUFACTURING',
        promptKey: 'writer-lean-manufacturing',
        promptVersion: 'v1',
        variants: [{ archetype: 'Executive Brief', content: 'Post' }],
        factText: 'facts',
      }),
    };
    contentRepository = {
      createDraftWithVersions: jest.fn().mockResolvedValue({ id: 'draft-1' }),
    };
    const settingsCache = {
      get: jest.fn((_key: string, fallback: string) =>
        Promise.resolve(fallback),
      ),
    };

    processor = new ContentGenerationProcessor(
      prisma,
      contentRepository as any,
      draftWriter as any,
      { emit: jest.fn() } as any,
      settingsCache as any,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  const run = () =>
    processor.process({ data: { articleId: 'article-1' } } as any);

  it('writes from a full article and credits its publisher', async () => {
    await run();

    expect(draftWriter.write).toHaveBeenCalledWith(
      expect.objectContaining({
        topicKey: 'LEAN_MANUFACTURING',
        material: expect.objectContaining({
          sourceName: 'The Economic Times',
          sourceText: LONG_TEXT,
        }),
      }),
    );
    expect(prisma.article.update).toHaveBeenCalledWith({
      where: { id: 'article-1' },
      data: { status: 'CONTENT_GENERATED' },
    });
  });

  it('skips an article that is only a headline and teaser', async () => {
    prisma.article.findUnique.mockResolvedValue(
      articleWith({ rawText: 'New press line\n\nA short teaser.' }),
    );

    await run();

    expect(draftWriter.write).not.toHaveBeenCalled();
    expect(prisma.article.update).toHaveBeenCalledWith({
      where: { id: 'article-1' },
      data: { status: 'SKIPPED' },
    });
  });

  it('leaves low-impact articles alone without marking them skipped', async () => {
    prisma.article.findUnique.mockResolvedValue(
      articleWith({
        rawText: 'Short',
        analysis: { ...articleWith().analysis, impactScore: 2 },
      }),
    );

    await run();

    expect(draftWriter.write).not.toHaveBeenCalled();
    expect(prisma.article.update).not.toHaveBeenCalled();
  });
});
