import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { Logger } from '@nestjs/common';
import { IGNOVA_TOPIC_KEYS } from '@ignova/shared-types';
import { DailySummaryCron } from './daily-summary.cron';

describe('DailySummaryCron', () => {
  let env: Record<string, string>;
  let jobRuns: { run: jest.Mock };
  let cron: DailySummaryCron;
  let server: Server;
  let answer: number;
  let received: any[];
  let url: string;

  beforeAll((done) => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        received.push(JSON.parse(body));
        res.writeHead(answer).end('secret details');
      });
    }).listen(0, '127.0.0.1', done);
  });
  afterAll((done) => {
    server.closeAllConnections();
    server.close(done);
  });

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    received = [];
    answer = 200;
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook-id`;
    env = {};
    jobRuns = { run: jest.fn((_job, _trigger, work) => work()) };
    cron = new DailySummaryCron(
      { get: (key: string) => env[key] } as any,
      jobRuns as any,
      {
        getStatus: jest.fn().mockResolvedValue({
          problems: [{ area: 'job', message: 'The feed crawl failed.' }],
        }),
      } as any,
      {
        getActivity: jest.fn().mockResolvedValue({
          published: [],
          queued: [],
          failedPosts: 0,
          newDrafts: IGNOVA_TOPIC_KEYS.map((topic) => ({ topic, count: 0 })),
          waitingDrafts: 0,
          topicsWithoutPost: [],
          rejectReasons: [],
          weakSources: [],
        }),
      } as any,
    );
  });
  afterEach(() => jest.restoreAllMocks());

  it('needs no webhook: the text is kept with the run', async () => {
    await expect(cron.sendSummary()).resolves.toEqual({
      sent: false,
      text: expect.stringContaining('- The feed crawl failed.'),
      errors: [],
    });
  });

  it('posts the subject, text and numbers to the webhook', async () => {
    env.HEALTH_SUMMARY_WEBHOOK_URL = ` ${url} `;

    await expect(cron.sendSummary()).resolves.toMatchObject({
      sent: true,
      errors: [],
    });
    expect(received).toEqual([
      expect.objectContaining({
        subject: 'Ignova Bot: 1 thing needs attention',
        text: expect.stringContaining('NEEDS ATTENTION'),
        problems: ['The feed crawl failed.'],
        activity: expect.objectContaining({ waitingDrafts: 0 }),
      }),
    ]);
  });

  it('reports a failed delivery without giving the address away', async () => {
    env.HEALTH_SUMMARY_WEBHOOK_URL = url;
    answer = 410;
    const refused = await cron.sendSummary();
    env.HEALTH_SUMMARY_WEBHOOK_URL = 'not a url/hook-id';
    const unreachable = await cron.sendSummary();

    expect(refused.errors).toEqual([expect.stringContaining('HTTP 410')]);
    expect(unreachable.errors).toEqual([
      expect.stringContaining('could not be reached'),
    ]);
    for (const { sent, errors } of [refused, unreachable]) {
      expect(sent).toBe(false);
      expect(errors.join()).not.toMatch(/hook-id|secret details/);
    }
  });

  it('never sends to the webhook that posts to LinkedIn', async () => {
    env.HEALTH_SUMMARY_WEBHOOK_URL = url;
    env.COMPANY_PAGE_WEBHOOK_URL = url;

    await expect(cron.sendSummary()).resolves.toMatchObject({
      sent: false,
      errors: [expect.stringContaining('posts to LinkedIn')],
    });
    expect(received).toEqual([]);
  });

  it('leaves the timing to cron-job.org in external mode', async () => {
    await cron.scheduledSummary();
    expect(jobRuns.run).toHaveBeenCalledWith(
      'summary',
      'SCHEDULED',
      expect.any(Function),
    );

    jobRuns.run.mockClear();
    env.USE_EXTERNAL_CRON = 'true';
    await cron.scheduledSummary();
    expect(jobRuns.run).not.toHaveBeenCalled();
  });
});
