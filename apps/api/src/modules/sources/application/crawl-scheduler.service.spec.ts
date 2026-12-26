import { Logger } from '@nestjs/common';
import {
  CrawlSchedulerService,
  crawlJobId,
  crawlSchedulerId,
} from './crawl-scheduler.service';

const HOUR_MS = 60 * 60 * 1000;

describe('crawl job ids', () => {
  const id = '3f0c7c1e-0a53-4b7e-9d53-0d3f4d1c9a11';
  const now = new Date('2026-12-25T00:10:00Z');

  // BullMQ refuses a custom id with a colon: "Custom Id cannot contain :".
  it('never contain a colon, whichever way the crawl was started', () => {
    expect(crawlSchedulerId(id)).not.toContain(':');
    for (const trigger of ['EXTERNAL_CRON', 'CATCH_UP', 'MANUAL'] as const) {
      expect(crawlJobId(trigger, id, now)).not.toContain(':');
    }
  });

  it('repeat within the hour, so a second trigger adds no second crawl', () => {
    const first = crawlJobId('EXTERNAL_CRON', id, now);
    const later = (ms: number) =>
      crawlJobId('EXTERNAL_CRON', id, new Date(now.getTime() + ms));

    expect(later(10 * 60 * 1000)).toBe(first);
    expect(later(HOUR_MS)).not.toBe(first);
    expect(crawlJobId('EXTERNAL_CRON', 'another', now)).not.toBe(first);
  });
});

describe('CrawlSchedulerService', () => {
  const source = (id: string, crawlFrequency = 'DAILY', overrides = {}) => ({
    id,
    crawlFrequency,
    url: `https://feed.example/${id}`,
    ...overrides,
  });

  let env: Record<string, string>;
  let sources: ReturnType<typeof source>[];
  let lastAttempts: Map<string, Date>;
  let queue: Record<string, jest.Mock>;
  let service: CrawlSchedulerService;

  const queued = () => queue.add.mock.calls.map(([, data]) => data.sourceId);

  beforeEach(() => {
    for (const level of ['log', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }
    env = { USE_EXTERNAL_CRON: 'false' };
    sources = [];
    lastAttempts = new Map();
    queue = {
      add: jest.fn(),
      upsertJobScheduler: jest.fn(),
      removeJobScheduler: jest.fn(),
      getJobSchedulers: jest.fn().mockResolvedValue([]),
      getJobs: jest.fn().mockResolvedValue([]),
    };
    service = new CrawlSchedulerService(
      queue as any,
      {
        findAll: () => Promise.resolve({ items: sources }),
        findLastCrawlAttempts: () => Promise.resolve(lastAttempts),
      } as any,
      { get: (key: string) => env[key] } as any,
    );
  });
  afterEach(() => jest.restoreAllMocks());

  describe('internal scheduling (USE_EXTERNAL_CRON=false)', () => {
    it('schedules every active source on Indian time', async () => {
      sources = [
        source('daily'),
        source('weekly', 'WEEKLY'),
        source('hourly', 'HOURLY'),
        source('by-hand', 'MANUAL'),
        source('hunter', 'DAILY', {
          url: 'https://news.google.com/ignova-hunter',
        }),
      ];
      await service.syncAllSchedules();

      expect(
        queue.upsertJobScheduler.mock.calls.map(([key, repeat]) => [
          key,
          repeat,
        ]),
      ).toEqual([
        [
          'crawl-scheduled-daily',
          { pattern: '30 5 * * *', tz: 'Asia/Kolkata' },
        ],
        [
          'crawl-scheduled-weekly',
          { pattern: '30 5 * * 0', tz: 'Asia/Kolkata' },
        ],
        [
          'crawl-scheduled-hourly',
          { pattern: '0 * * * *', tz: 'Asia/Kolkata' },
        ],
      ]);
    });

    it('removes schedules and queued crawls of sources that are gone, and old-style schedules', async () => {
      sources = [source('kept')];
      queue.getJobSchedulers.mockResolvedValue([
        { key: 'crawl-scheduled-kept' },
        { key: 'crawl-scheduled-paused' },
        { key: '9f86d081884c7d659a2feaa0c55ad015' },
      ]);
      const jobs = ['kept', 'paused'].map((sourceId) => ({
        data: { sourceId },
        remove: jest.fn(),
      }));
      queue.getJobs.mockResolvedValue(jobs);
      await service.syncAllSchedules();

      expect(queue.removeJobScheduler.mock.calls.flat()).toEqual([
        'crawl-scheduled-paused',
        '9f86d081884c7d659a2feaa0c55ad015',
      ]);
      expect(jobs[0].remove).not.toHaveBeenCalled();
      expect(jobs[1].remove).toHaveBeenCalled();
    });

    it('unschedules a paused source by the same id it was scheduled with', async () => {
      await service.scheduleSource('s1', 'DAILY');
      await service.unscheduleSource('s1');

      expect(queue.removeJobScheduler).toHaveBeenCalledWith(
        queue.upsertJobScheduler.mock.calls[0][0],
      );
    });

    it('queues the crawls that were due while the API was asleep', async () => {
      // 5:30 am in India is 00:00 UTC.
      const now = new Date('2026-12-25T02:00:00Z');
      sources = [source('missed'), source('done'), source('new')];
      lastAttempts = new Map([
        ['missed', new Date('2026-12-24T00:01:00Z')],
        ['done', new Date('2026-12-25T00:01:00Z')],
      ]);

      await expect(service.enqueueMissedCrawls(now)).resolves.toBe(2);
      expect(queued()).toEqual(['missed', 'new']);
      expect(queue.add.mock.calls[0][1].trigger).toBe('CATCH_UP');
    });

    it('waits for the due time before calling a crawl missed', async () => {
      sources = [source('daily')];
      lastAttempts = new Map([['daily', new Date('2026-12-24T00:01:00Z')]]);

      await expect(
        service.enqueueMissedCrawls(new Date('2026-12-24T23:59:00Z')),
      ).resolves.toBe(0);
    });

    it('sets up schedules and catches up at boot', async () => {
      sources = [source('daily')];
      await service.onApplicationBootstrap();

      expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);
      expect(queued()).toEqual(['daily']);
    });

    it('lets the API start when Redis is down', async () => {
      queue.getJobSchedulers.mockRejectedValue(new Error('ECONNREFUSED'));
      await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
    });
  });

  describe('external scheduling (USE_EXTERNAL_CRON=true)', () => {
    beforeEach(() => {
      env.USE_EXTERNAL_CRON = 'true';
      sources = [source('a'), source('b', 'WEEKLY'), source('c', 'MANUAL')];
    });

    it('removes the internal schedules at boot and queues nothing', async () => {
      queue.getJobSchedulers.mockResolvedValue([{ key: 'crawl-scheduled-a' }]);
      await service.onApplicationBootstrap();
      await service.scheduleSource('a', 'DAILY');

      expect(queue.removeJobScheduler).toHaveBeenCalledWith(
        'crawl-scheduled-a',
      );
      expect(queue.upsertJobScheduler).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('queues one crawl per active source when triggered', async () => {
      await expect(service.enqueueAllActiveSources()).resolves.toBe(2);

      expect(queued()).toEqual(['a', 'b']);
      for (const [, data, options] of queue.add.mock.calls) {
        expect(data.trigger).toBe('EXTERNAL_CRON');
        expect(options.jobId).toMatch(/^crawl-EXTERNAL_CRON-[ab]-\d+$/);
      }
    });
  });
});
