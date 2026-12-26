import { Logger } from '@nestjs/common';
import { JobCatchUpService } from './job-catch-up.service';

describe('JobCatchUpService', () => {
  // Due in the morning, Indian time: hunter 8:45, playbooks 9:00, summary 10:00.
  const at = (istTime: string) => new Date(`2026-12-25T${istTime}:00+05:30`);

  let env: Record<string, string>;
  let runs: Record<string, string[]>;
  let jobRuns: { run: jest.Mock };
  let prisma: any;
  let service: JobCatchUpService;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    env = { NODE_ENV: 'production', USE_EXTERNAL_CRON: 'false' };
    runs = {};
    jobRuns = { run: jest.fn((_job, _trigger, work) => work()) };
    prisma = {
      jobRun: {
        findMany: jest.fn(({ where }: any) =>
          Promise.resolve(
            (runs[where.job] ?? []).map((status) => ({ status })),
          ),
        ),
      },
    };
    service = new JobCatchUpService(
      { get: (key: string) => env[key] } as any,
      prisma,
      jobRuns as any,
      { runNewsHunter: jest.fn().mockResolvedValue({}) } as any,
      { generateDailyPlaybooks: jest.fn().mockResolvedValue({}) } as any,
      { sendSummary: jest.fn().mockResolvedValue({}) } as any,
    );
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('runs the daily jobs in order when the API slept through their time', async () => {
    await expect(service.catchUp(at('11:30'))).resolves.toEqual([
      'hunter',
      'playbooks',
      'summary',
    ]);
    expect(jobRuns.run).toHaveBeenCalledWith(
      'hunter',
      'CATCH_UP',
      expect.any(Function),
    );
    // Only runs since this morning's due time count, not yesterday's.
    expect(prisma.jobRun.findMany.mock.calls[0][0].where.startedAt.gte).toEqual(
      at('08:45'),
    );
  });

  it('leaves jobs that are not due yet', async () => {
    await expect(service.catchUp(at('08:30'))).resolves.toEqual([]);
    await expect(service.catchUp(at('08:50'))).resolves.toEqual(['hunter']);
    await expect(service.catchUp(at('09:30'))).resolves.toEqual([
      'hunter',
      'playbooks',
    ]);
  });

  it.each(['SUCCEEDED', 'PARTIAL', 'RUNNING'])(
    'does not repeat a run that is %s',
    async (status) => {
      runs = { hunter: [status], playbooks: [status], summary: [status] };
      await expect(service.catchUp(at('11:30'))).resolves.toEqual([]);
    },
  );

  it('tries a failed job once more, then stops for the day', async () => {
    runs = {
      hunter: ['FAILED'],
      playbooks: ['FAILED', 'FAILED'],
      summary: ['SUCCEEDED'],
    };
    await expect(service.catchUp(at('11:30'))).resolves.toEqual(['hunter']);
  });

  it.each([
    ['in production with internal scheduling', {}, 1],
    [
      'but not when cron-job.org triggers the jobs',
      { USE_EXTERNAL_CRON: 'true' },
      0,
    ],
    ['and not on a developer machine', { NODE_ENV: 'development' }, 0],
  ])('checks after boot %s', (_when, overrides, times) => {
    jest.useFakeTimers();
    Object.assign(env, overrides);
    const catchUp = jest.spyOn(service, 'catchUp').mockResolvedValue([]);

    service.onApplicationBootstrap();
    jest.advanceTimersByTime(5 * 60 * 1000);
    expect(catchUp).toHaveBeenCalledTimes(times);
  });
});
