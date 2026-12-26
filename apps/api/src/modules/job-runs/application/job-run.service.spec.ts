import { Logger } from '@nestjs/common';
import { JobRunService } from './job-run.service';

describe('JobRunService', () => {
  let jobRun: Record<string, jest.Mock>;
  let service: JobRunService;

  beforeEach(() => {
    for (const level of ['warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }
    jobRun = {
      create: jest.fn().mockResolvedValue({ id: 'run-1' }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    };
    service = new JobRunService({ jobRun } as any);
  });
  afterEach(() => jest.restoreAllMocks());

  const finished = () => jobRun.update.mock.calls.at(-1)![0];

  it('records the start and the result of a run', async () => {
    const outcome = await service.run('hunter', 'SCHEDULED', () =>
      Promise.resolve({ hunted: 3, errors: [] }),
    );

    expect(outcome).toMatchObject({
      status: 'SUCCEEDED',
      result: { hunted: 3 },
    });
    expect(jobRun.create.mock.calls[0][0].data).toMatchObject({
      job: 'hunter',
      trigger: 'SCHEDULED',
      status: 'RUNNING',
    });
    expect(finished()).toMatchObject({
      where: { id: 'run-1' },
      data: { status: 'SUCCEEDED', error: null, finishedAt: expect.any(Date) },
    });
  });

  it('marks a run PARTIAL when some of its work failed', async () => {
    await service.run('hunter', 'SCHEDULED', () =>
      Promise.resolve({ hunted: 1, errors: ['Six Sigma: quota used up'] }),
    );

    expect(finished().data).toMatchObject({
      status: 'PARTIAL',
      error: 'Six Sigma: quota used up',
    });
  });

  it('records a crash and its reason, and does not throw', async () => {
    const outcome = await service.run('playbooks', 'CATCH_UP', () =>
      Promise.reject(new Error('Search is not available')),
    );

    expect(outcome).toEqual({
      status: 'FAILED',
      error: 'Search is not available',
    });
    expect(finished().data.status).toBe('FAILED');
  });

  it('does not start a job that is already running', async () => {
    let finish!: (result: object) => void;
    const first = service.run(
      'publish',
      'SCHEDULED',
      () => new Promise<any>((resolve) => (finish = resolve)),
    );
    await new Promise(setImmediate);

    const work = jest.fn();
    await expect(
      service.run('publish', 'EXTERNAL_CRON', work),
    ).resolves.toEqual({ status: 'SKIPPED' });
    expect(work).not.toHaveBeenCalled();
    expect(service.isRunning('publish')).toBe(true);

    finish({});
    await first;
    expect(service.isRunning('publish')).toBe(false);
  });

  it('still runs the job when the run cannot be recorded', async () => {
    jobRun.create.mockRejectedValue(new Error('database is starting up'));

    await expect(
      service.run('trends', 'SCHEDULED', () => Promise.resolve({ found: 2 })),
    ).resolves.toMatchObject({ status: 'SUCCEEDED', result: { found: 2 } });
  });

  it('marks runs that a restart cut off', async () => {
    await service.onApplicationBootstrap();

    expect(jobRun.updateMany).toHaveBeenCalledWith({
      where: { status: 'RUNNING' },
      data: expect.objectContaining({
        status: 'FAILED',
        error: expect.stringContaining('restarted'),
      }),
    });
  });

  describe('a job that ticks every minute', () => {
    const tick = (work: () => Promise<{ processed: number }>) =>
      service.run('publish', 'SCHEDULED', work, {
        isIdle: ({ processed }) => processed === 0,
      });
    const idle = () => tick(() => Promise.resolve({ processed: 0 }));
    const fail = () => tick(() => Promise.reject(new Error('timeout')));
    const statuses = () =>
      jobRun.create.mock.calls.map(([{ data }]) => data.status);

    it('leaves no record when there was nothing to do', async () => {
      await idle();
      expect(statuses()).toEqual([]);

      await tick(() => Promise.resolve({ processed: 1 }));
      expect(statuses()).toEqual(['SUCCEEDED']);
    });

    it('records a repeated failure once, then its recovery', async () => {
      await fail();
      await fail();
      await idle();
      await idle();

      expect(statuses()).toEqual(['FAILED', 'SUCCEEDED']);
    });
  });
});
