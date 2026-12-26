import { Logger } from '@nestjs/common';
import { SOURCE_CATALOG } from '../../domain/source-catalog';
import { CrawlSchedulerService } from '../crawl-scheduler.service';
import { SyncCatalogUseCase } from './sync-catalog.use-case';

describe('SyncCatalogUseCase', () => {
  it('crawls new sources and sources with a new address at once', async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const [moved, unchanged] = SOURCE_CATALOG;
    const row = {
      type: 'RSS',
      status: 'ACTIVE',
      crawlFrequency: 'DAILY',
      config: null,
    };
    const scores = ({ trustScore }: { trustScore: number }) => ({
      authorityScore: trustScore,
      compositeScore: trustScore,
    });
    const rows: any[] = [
      { ...moved, ...scores(moved), ...row, id: 'moved', url: 'https://old.x' },
      { ...unchanged, ...scores(unchanged), ...row, id: 'unchanged' },
    ];
    const prisma = {
      source: {
        findMany: () => Promise.resolve(rows.map((r) => ({ ...r }))),
        create: ({ data }: any) =>
          Promise.resolve(rows.push({ ...row, ...data, id: data.name })),
        update: ({ where, data }: any) =>
          Promise.resolve(
            Object.assign(
              rows.find(({ id }) => id === where.id),
              data,
            ),
          ),
      },
    };
    const queue = {
      add: jest.fn(),
      upsertJobScheduler: jest.fn(),
      getJobSchedulers: () => Promise.resolve([]),
      getJobs: () => Promise.resolve([]),
    };
    // Both were crawled a moment ago, one of them at its old address.
    const attempts = new Map([
      ['moved', new Date()],
      ['unchanged', new Date()],
    ]);
    const scheduler = new CrawlSchedulerService(
      queue as any,
      {
        findAll: () => Promise.resolve({ items: rows }),
        findLastCrawlAttempts: () => Promise.resolve(attempts),
      } as any,
      { get: () => 'false' } as any,
    );

    const result = await new SyncCatalogUseCase(
      prisma as any,
      scheduler,
    ).execute();

    const crawled = queue.add.mock.calls.map(([, data]) => data.sourceId);
    expect(result.added).toHaveLength(SOURCE_CATALOG.length - 2);
    expect([...crawled].sort()).toEqual([...result.added, 'moved'].sort());
    jest.restoreAllMocks();
  });
});
