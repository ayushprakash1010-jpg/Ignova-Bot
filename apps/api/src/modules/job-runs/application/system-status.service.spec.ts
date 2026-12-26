import { Logger } from '@nestjs/common';
import { SystemStatusService } from './system-status.service';

const HOUR_MS = 60 * 60 * 1000;

describe('SystemStatusService', () => {
  const now = new Date('2026-12-25T06:00:00Z');
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR_MS);
  const run = (job: string, status: string, hours: number, error?: string) => ({
    job,
    status,
    trigger: 'SCHEDULED',
    startedAt: hoursAgo(hours),
    finishedAt: hoursAgo(hours),
    error: error ?? null,
  });

  let runs: ReturnType<typeof run>[];
  let crawls: object[];
  let queues: Array<{
    name: string;
    getJobCounts: jest.Mock;
    getFailed: jest.Mock;
  }>;
  let service: SystemStatusService;

  const messages = async () =>
    (await service.getStatus(now)).problems.map(({ message }) => message);

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    runs = [run('hunter', 'SUCCEEDED', 3), run('playbooks', 'SUCCEEDED', 3)];
    crawls = [];
    queues = ['crawl', 'analysis', 'embedding', 'generation'].map((name) => ({
      name: `${name}-queue`,
      getJobCounts: jest.fn().mockResolvedValue({ waiting: 1, failed: 0 }),
      getFailed: jest.fn().mockResolvedValue([]),
    }));
    service = new SystemStatusService(
      {
        jobRun: { findMany: () => Promise.resolve(runs) },
        sourceCrawlHistory: { findMany: () => Promise.resolve(crawls) },
      } as any,
      ...(queues as unknown as [any, any, any, any]),
    );
  });
  afterEach(() => jest.restoreAllMocks());

  it('reports no problems when everything ran', async () => {
    await expect(messages()).resolves.toEqual([]);
  });

  it('says when a job failed and why, in Indian time', async () => {
    runs = [run('playbooks', 'FAILED', 3, 'Search is not available'), ...runs];

    await expect(messages()).resolves.toEqual([
      'The playbook writer failed on 25 Dec, 8:30 am IST: Search is not available',
    ]);
  });

  it('forgets a failure once a later run worked', async () => {
    runs = [run('hunter', 'SUCCEEDED', 1), run('hunter', 'FAILED', 2)];

    const { jobs, problems } = await service.getStatus(now);
    expect(problems).toEqual([]);
    expect(jobs[0].lastSucceededAt).toEqual(hoursAgo(1));
  });

  it('notices a daily job that has stopped running', async () => {
    runs = [run('hunter', 'SUCCEEDED', 30), run('trends', 'SUCCEEDED', 30)];

    await expect(messages()).resolves.toEqual([
      expect.stringMatching(
        /^The news hunter should run every day but has not/,
      ),
    ]);
  });

  it('counts only recent queue failures', async () => {
    queues[1].getJobCounts.mockResolvedValue({ failed: 2 });
    queues[1].getFailed.mockResolvedValue([
      {
        finishedOn: hoursAgo(2).getTime(),
        failedReason:
          '[GoogleGenerativeAI Error]: Error fetching from https://example.com/v1: [429] Quota used up. [{"@type":"x"}]',
      },
      { finishedOn: hoursAgo(50).getTime(), failedReason: 'Old problem' },
    ]);

    await expect(messages()).resolves.toEqual([
      '1 article analysis task failed in the last 24 hours. Latest reason: Gemini: [429] Quota used up.',
    ]);
  });

  it('says so when Redis is down instead of failing', async () => {
    queues[0].getJobCounts.mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(messages()).resolves.toEqual([
      expect.stringContaining('The job queue (Redis) is not answering'),
    ]);
    await expect(service.getPublicSummary(now)).resolves.toMatchObject({
      queues: null,
    });
  });

  it('names sources whose last crawl failed', async () => {
    const crawl = (name: string, errors: number, articlesFound: number) => ({
      errors,
      articlesFound,
      source: { id: name, name, lastError: 'HTTP 404' },
    });
    crawls = [crawl('ET Auto', 1, 0), crawl('Quality Digest', 1, 12)];

    await expect(messages()).resolves.toEqual([
      '1 source could not be read on the last crawl: ET Auto.',
    ]);
  });

  it('keeps error text out of the public summary', async () => {
    runs = [run('publish', 'FAILED', 1, 'redis://user:secret@host refused')];

    const summary = await service.getPublicSummary(now);
    expect(summary.jobs).toEqual({
      publish: {
        status: 'FAILED',
        startedAt: hoursAgo(1),
        finishedAt: hoursAgo(1),
      },
    });
    expect(JSON.stringify(summary)).not.toContain('secret');
  });
});
