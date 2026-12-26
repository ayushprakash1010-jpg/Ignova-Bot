import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { JOB_NAMES } from '../job-runs/application/job-run.service';
import { InternalCronController } from './internal-cron.controller';

describe('InternalCronController', () => {
  let env: Record<string, string>;
  let jobRuns: { run: jest.Mock; isRunning: jest.Mock };
  let work: Record<string, jest.Mock>;
  let controller: InternalCronController;

  beforeEach(() => {
    env = { CRON_SECRET: 'top-secret' };
    jobRuns = {
      isRunning: jest.fn().mockReturnValue(false),
      run: jest.fn(async (_job, _trigger, job) => ({
        status: 'SUCCEEDED',
        result: await job(),
      })),
    };
    work = Object.fromEntries(
      JOB_NAMES.map((name) => [name, jest.fn().mockResolvedValue({})]),
    );
    controller = new InternalCronController(
      { get: (key: string) => env[key] } as any,
      jobRuns as any,
      { publishDuePosts: work.publish } as any,
      { runNewsHunter: work.hunter } as any,
      { enqueueAllActiveSources: work.crawl } as any,
      { generateDailyPlaybooks: work.playbooks } as any,
      { finalizeClusters: work.clusters } as any,
      { handleCron: work.trends } as any,
      { sendSummary: work.summary } as any,
    );
    (controller as any).logger = { log: jest.fn() };
  });

  it.each(JOB_NAMES)('starts "%s" and records it', async (job) => {
    await expect(
      controller.triggerJob(job, 'top-secret'),
    ).resolves.toMatchObject({ accepted: true, job, status: 'dispatched' });

    expect(work[job]).toHaveBeenCalledTimes(1);
    expect(jobRuns.run.mock.calls[0].slice(0, 2)).toEqual([
      job,
      'EXTERNAL_CRON',
    ]);
  });

  it('does not start a job that is still running', async () => {
    jobRuns.isRunning.mockReturnValue(true);

    await expect(
      controller.triggerJob('crawl', 'top-secret'),
    ).resolves.toMatchObject({ status: 'already_running' });
    expect(jobRuns.run).not.toHaveBeenCalled();
  });

  it('refuses unknown jobs and a missing or wrong secret', async () => {
    await expect(controller.triggerJob('drop', 'top-secret')).rejects.toThrow(
      BadRequestException,
    );
    for (const secret of [undefined, '', 'wrong', 'top-secreT']) {
      await expect(controller.triggerJob('crawl', secret)).rejects.toThrow(
        UnauthorizedException,
      );
    }
    env = {};
    await expect(controller.triggerJob('crawl', '')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(jobRuns.run).not.toHaveBeenCalled();
  });
});
