import { Logger } from '@nestjs/common';
import { DAY_MS } from '../../../common/utils/ist-time';
import { DiscoveryWorker } from './discovery.worker';

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

describe('DiscoveryWorker', () => {
  const source = {
    id: 's1',
    name: 'Quality Digest',
    status: 'ACTIVE',
    type: 'RSS',
    url: 'https://feed.example/rss',
    tags: ['MANUFACTURING_IN_INDIA'],
  };

  let sourceRepository: Record<string, jest.Mock>;
  let adapter: { fetch: jest.Mock };
  let dedup: Record<string, jest.Mock>;
  let extractor: { extractFromUrl: jest.Mock };
  let analysisQueue: { add: jest.Mock };
  let prisma: any;
  let worker: DiscoveryWorker;

  const crawl = (job: object = {}) =>
    worker.process({
      data: { sourceId: 's1', trigger: 'SCHEDULED' },
      attemptsMade: 0,
      opts: { attempts: 2 },
      ...job,
    } as any);
  const saved = () =>
    prisma.article.create.mock.calls.map(([{ data }]: any) => data);
  const history = () =>
    sourceRepository.recordCrawlHistory.mock.calls.at(-1)![0];

  beforeEach(() => {
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }
    sourceRepository = {
      findById: jest.fn().mockResolvedValue(source),
      recordCrawlHistory: jest.fn(),
      incrementArticleCount: jest.fn(),
    };
    adapter = { fetch: jest.fn() };
    dedup = {
      generateHash: jest.fn((url: string, title: string) => `${url}|${title}`),
      isDuplicate: jest.fn().mockResolvedValue(false),
      isKnownUrl: jest.fn().mockResolvedValue(false),
      isSyntacticDuplicate: jest.fn().mockResolvedValue(false),
    };
    extractor = {
      extractFromUrl: jest.fn((url: string) =>
        Promise.resolve({
          resolvedUrl: url,
          fullText: 'The line now changes over in nine minutes. '.repeat(10),
          siteName: 'Feed Example',
        }),
      ),
    };
    analysisQueue = { add: jest.fn() };
    prisma = {
      article: { create: jest.fn().mockResolvedValue({ id: 'a1' }) },
      source: { update: jest.fn().mockResolvedValue({}) },
    };

    worker = new DiscoveryWorker(
      sourceRepository as any,
      { getAdapter: () => adapter } as any,
      dedup as any,
      extractor as any,
      analysisQueue as any,
      prisma,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('saves a new story with its full text and publisher, and queues the analysis', async () => {
    adapter.fetch.mockResolvedValue([
      { title: 'Plant cuts changeover', url: 'https://feed.example/1' },
    ]);
    await crawl();

    expect(saved()).toEqual([
      expect.objectContaining({
        title: 'Plant cuts changeover',
        publisher: 'Feed Example',
        rawText: expect.stringContaining('nine minutes'),
        topic: 'MANUFACTURING_IN_INDIA',
        imageUrl: expect.stringMatching(/^https:\/\/.+\/api\/og\?/),
      }),
    ]);
    expect(analysisQueue.add).toHaveBeenCalledWith('analyze-article', {
      articleId: 'a1',
    });
    expect(history()).toMatchObject({ articlesFound: 1, articlesNew: 1 });
  });

  it('skips videos, old stories and blocked publishers before opening them', async () => {
    adapter.fetch.mockResolvedValue([
      {
        title: 'Old',
        url: 'https://feed.example/old',
        publishedAt: daysAgo(20),
      },
      { title: 'Clip', url: 'https://feed.example/videoshow/1.cms' },
      {
        title: 'Release',
        url: 'https://news.google.com/rss/articles/x',
        publisherUrl: 'https://www.openpr.com',
      },
      {
        title: 'Fresh',
        url: 'https://feed.example/new',
        publishedAt: daysAgo(2),
      },
    ]);
    await crawl();

    expect(saved().map(({ title }: any) => title)).toEqual(['Fresh']);
    expect(extractor.extractFromUrl).toHaveBeenCalledTimes(1);
    expect(history()).toMatchObject({ articlesFound: 4, articlesNew: 1 });
  });

  it('accepts older stories from a lean or Six Sigma source', async () => {
    sourceRepository.findById.mockResolvedValue({
      ...source,
      tags: ['SIX_SIGMA'],
    });
    adapter.fetch.mockResolvedValue([
      {
        title: 'A Cpk case',
        url: 'https://feed.example/cpk',
        publishedAt: daysAgo(45),
      },
    ]);
    await crawl();

    expect(saved()).toHaveLength(1);
  });

  it('does not save a story whose link is known, even with a new headline', async () => {
    dedup.isKnownUrl.mockResolvedValue(true);
    adapter.fetch.mockResolvedValue([
      { title: 'Reworded headline', url: 'https://feed.example/1' },
    ]);
    await crawl();

    expect(saved()).toEqual([]);
    expect(extractor.extractFromUrl).not.toHaveBeenCalled();
    expect(history()).toMatchObject({ articlesNew: 0, articlesDedup: 1 });
  });

  it('drops a Google News link that leads to a known or blocked page', async () => {
    adapter.fetch.mockResolvedValue([
      { title: 'One', url: 'https://news.google.com/rss/articles/1' },
      { title: 'Two', url: 'https://news.google.com/rss/articles/2' },
    ]);
    extractor.extractFromUrl
      .mockResolvedValueOnce({ resolvedUrl: 'https://feed.example/known' })
      .mockResolvedValueOnce({ resolvedUrl: 'https://www.einnews.com/pr/2' });
    dedup.isKnownUrl.mockImplementation((url: string) =>
      Promise.resolve(url === 'https://feed.example/known'),
    );
    await crawl();

    expect(saved()).toEqual([]);
  });

  it('clears the last error after a good crawl', async () => {
    adapter.fetch.mockResolvedValue([]);
    await crawl();

    expect(prisma.source.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { lastCrawledAt: expect.any(Date), errorCount: 0, lastError: null },
    });
  });

  it('records why a feed could not be read, and counts a crawl once however often it is retried', async () => {
    adapter.fetch.mockRejectedValue(new Error('Nothing at this address'));

    await expect(crawl({ attemptsMade: 0 })).rejects.toThrow('Nothing at');
    expect(prisma.source.update).toHaveBeenLastCalledWith({
      where: { id: 's1' },
      data: { lastError: 'Nothing at this address' },
    });

    await expect(crawl({ attemptsMade: 1 })).rejects.toThrow('Nothing at');
    expect(prisma.source.update).toHaveBeenLastCalledWith({
      where: { id: 's1' },
      data: {
        errorCount: { increment: 1 },
        lastError: 'Nothing at this address',
      },
    });
    expect(history()).toMatchObject({ errors: 1, articlesFound: 0 });
  });

  it('does nothing for a paused source', async () => {
    sourceRepository.findById.mockResolvedValue({
      ...source,
      status: 'PAUSED',
    });
    await crawl();

    expect(adapter.fetch).not.toHaveBeenCalled();
  });
});
