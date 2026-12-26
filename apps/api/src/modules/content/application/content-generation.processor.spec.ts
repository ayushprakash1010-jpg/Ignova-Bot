import { Logger } from '@nestjs/common';
import {
  ContentGenerationProcessor,
  selectDailySlot,
} from './content-generation.processor';

const LONG_TEXT =
  'The plant added a second shift and a new press line. '.repeat(20);

describe('ContentGenerationProcessor', () => {
  let prisma: any;
  let draftWriter: { write: jest.Mock };
  let contentRepository: { createDraftWithVersions: jest.Mock };
  let processor: ContentGenerationProcessor;

  const articleWith = (overrides: Record<string, unknown> = {}) => ({
    id: 'article-1',
    title: 'New press line',
    author: 'A Reporter',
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
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    prisma = {
      article: {
        findUnique: jest.fn().mockResolvedValue(articleWith()),
        update: jest.fn().mockResolvedValue({}),
      },
      contentDraft: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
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
          // Facts are checked against the publisher's words, not our summary.
          originalText: `New press line\n\n${LONG_TEXT}`,
        }),
      }),
    );
    expect(contentRepository.createDraftWithVersions).toHaveBeenCalledWith({
      articleId: 'article-1',
      sourceType: 'ARTICLE',
      written: expect.objectContaining({ topicKey: 'LEAN_MANUFACTURING' }),
    });
    expect(prisma.article.update).toHaveBeenCalledWith({
      where: { id: 'article-1' },
      data: { status: 'CONTENT_GENERATED' },
    });
  });

  it('never credits our own feed names', async () => {
    prisma.article.findUnique.mockResolvedValue(
      articleWith({
        externalUrl: 'https://news.google.com/rss/articles/abc',
        source: { name: 'Lean Manufacturing & Kaizen — GNews', url: 'x' },
      }),
    );

    await run();

    const { material } = draftWriter.write.mock.calls[0][0];
    expect(material.sourceName).toBeUndefined();
  });

  it('takes a story the writer turned down out of the inbox', async () => {
    draftWriter.write.mockResolvedValue({
      variants: [],
      skipReason: 'A stock market story.',
      factText: '',
    });

    await run();

    expect(contentRepository.createDraftWithVersions).not.toHaveBeenCalled();
    expect(prisma.article.update).toHaveBeenCalledWith({
      where: { id: 'article-1' },
      data: { status: 'SKIPPED' },
    });
  });

  it('leaves the article alone when the writer returned nothing without a reason', async () => {
    draftWriter.write.mockResolvedValue({ variants: [], factText: '' });

    await run();

    expect(contentRepository.createDraftWithVersions).not.toHaveBeenCalled();
    expect(prisma.article.update).not.toHaveBeenCalled();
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

  it('holds excess lower-impact articles in ANALYZED when daily cap is full with stronger drafts', async () => {
    prisma.article.findUnique.mockResolvedValue(
      articleWith({
        topic: 'IOT_IMPLEMENTATION',
        analysis: { ...articleWith().analysis, impactScore: 8.2 },
      }),
    );
    prisma.contentDraft.findMany.mockResolvedValue(
      Array.from({ length: 8 }, (_, i) => ({
        id: `d-${i}`,
        status: 'DRAFT',
        topicKey: i < 4 ? 'INDUSTRY_4_0' : 'LEAN_MANUFACTURING',
        article: { analysis: { impactScore: 8.6 } },
      })),
    );

    await run();

    expect(draftWriter.write).not.toHaveBeenCalled();
    expect(prisma.article.update).not.toHaveBeenCalled();
  });

  it('replaces the weakest unreviewed draft when a higher-impact article arrives after the cap', async () => {
    prisma.article.findUnique.mockResolvedValue(
      articleWith({
        topic: 'IOT_IMPLEMENTATION',
        analysis: { ...articleWith().analysis, impactScore: 9.1 },
      }),
    );
    prisma.contentDraft.findMany.mockResolvedValue([
      {
        id: 'approved-low',
        status: 'APPROVED',
        topicKey: 'INDUSTRY_4_0',
        article: { analysis: { impactScore: 7.5 } },
      },
      {
        id: 'weakest-draft',
        status: 'DRAFT',
        topicKey: 'INDUSTRY_4_0',
        article: { analysis: { impactScore: 8.2 } },
      },
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `strong-${i}`,
        status: 'DRAFT',
        topicKey: 'LEAN_MANUFACTURING',
        article: { analysis: { impactScore: 8.8 } },
      })),
    ]);

    await run();

    expect(draftWriter.write).toHaveBeenCalledTimes(1);
    expect(prisma.contentDraft.update).toHaveBeenCalledWith({
      where: { id: 'weakest-draft' },
      data: { status: 'ARCHIVED' },
    });
  });

  it('allows Tier-1 (>= 9.0) overflow when existing daily drafts are already approved', async () => {
    prisma.article.findUnique.mockResolvedValue(
      articleWith({
        topic: 'IOT_IMPLEMENTATION',
        analysis: { ...articleWith().analysis, impactScore: 9.2 },
      }),
    );
    prisma.contentDraft.findMany.mockResolvedValue(
      Array.from({ length: 8 }, (_, i) => ({
        id: `approved-${i}`,
        status: 'APPROVED',
        topicKey: 'INDUSTRY_4_0',
        article: { analysis: { impactScore: 8.3 } },
      })),
    );

    await run();

    expect(draftWriter.write).toHaveBeenCalledTimes(1);
    expect(prisma.contentDraft.update).not.toHaveBeenCalled();
  });
});

describe('selectDailySlot', () => {
  it('enforces per-pillar quota while allowing higher-scored articles to replace weaker ones in-pillar', () => {
    const drafts = [
      {
        id: 'm1',
        status: 'DRAFT',
        topicKey: 'MANUFACTURING_IN_INDIA',
        impactScore: 8.2,
      },
      {
        id: 'm2',
        status: 'DRAFT',
        topicKey: 'MANUFACTURING_IN_INDIA',
        impactScore: 8.6,
      },
      {
        id: 'm3',
        status: 'DRAFT',
        topicKey: 'MANUFACTURING_IN_INDIA',
        impactScore: 8.8,
      },
    ];

    expect(
      selectDailySlot({
        impactScore: 8.2,
        topicKey: 'MANUFACTURING_IN_INDIA',
        todaysDrafts: drafts,
        maxDaily: 8,
        maxPerPillar: 3,
        tier1OverrideScore: 9.0,
      }),
    ).toEqual({ allow: false, reason: 'pillar_cap_reached' });

    expect(
      selectDailySlot({
        impactScore: 9.1,
        topicKey: 'MANUFACTURING_IN_INDIA',
        todaysDrafts: drafts,
        maxDaily: 8,
        maxPerPillar: 3,
        tier1OverrideScore: 9.0,
      }),
    ).toEqual({
      allow: true,
      replaceDraftId: 'm1',
      reason: 'replace_weaker_in_pillar',
    });
  });
});
