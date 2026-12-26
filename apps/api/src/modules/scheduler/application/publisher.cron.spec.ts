import { SsrfGuardService } from '../../../common/security/ssrf-guard.service';
import { Logger } from '@nestjs/common';
import { UnknownOutcomeError } from '../domain/send-errors';
import { PublisherCron } from './publisher.cron';

type Row = Record<string, any>;

const MINUTE_MS = 60_000;
const minutesAgo = (n: number) => new Date(Date.now() - n * MINUTE_MS);

function makePost(overrides: Row = {}, draft: Row = {}): Row {
  return {
    id: 'post-1',
    draftId: 'draft-1',
    status: 'QUEUED',
    scheduledFor: minutesAgo(1),
    publishStartedAt: null,
    publishConfirmed: null,
    publishingChannel: 'buffer',
    mediaType: 'IMAGE',
    draft: {
      id: 'draft-1',
      targetPlatform: 'LINKEDIN',
      selectedVersionId: 'v1',
      topicKey: 'SIX_SIGMA',
      coverHeadline: 'Scrap fell from 4% to 2%',
      customImageUrl: null,
      carouselPdfUrl: null,
      versions: [
        { id: 'v2', content: 'Newer unselected version' },
        { id: 'v1', content: 'Selected version' },
      ],
      article: { title: 'Pune plant halves scrap' },
      topic: null,
      cluster: null,
      trend: null,
      ...draft,
    },
    ...overrides,
  };
}

/**
 * A small stand-in for the table that honours the conditions of `updateMany`,
 * because the lock is exactly that condition. (Checked against Postgres too.)
 */
function setup(posts: Row[], env: Record<string, string> = {}) {
  const matches = (row: Row, where: Row) =>
    (!where.id || row.id === where.id) &&
    (!where.status || row.status === where.status) &&
    (!where.scheduledFor || row.scheduledFor <= where.scheduledFor.lte) &&
    (!where.publishStartedAt ||
      row.publishStartedAt < where.publishStartedAt.lt);

  const prisma: any = {
    scheduledPost: {
      findMany: jest.fn(({ where }) =>
        Promise.resolve(
          posts
            .filter((row) => where.OR.some((w: Row) => matches(row, w)))
            .map((row) => ({ ...row })),
        ),
      ),
      updateMany: jest.fn(({ where, data }) => {
        const hits = posts.filter((row) => matches(row, where));
        hits.forEach((row) => Object.assign(row, data));
        return Promise.resolve({ count: hits.length });
      }),
      update: jest.fn(({ where, data }) => {
        Object.assign(
          posts.find((row) => row.id === where.id)!,
          data,
        );
        return Promise.resolve({});
      }),
    },
    contentDraft: { update: jest.fn().mockResolvedValue({}) },
    oAuthConnection: { findFirst: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn((work: Promise<unknown>[]) => Promise.all(work)),
  };
  const webhook = {
    publishToLinkedInCompanyPage: jest.fn().mockResolvedValue({
      url: 'https://www.linkedin.com/feed/update/urn:li:share:1',
      confirmed: true,
    }),
  };
  const jobRuns = {
    run: jest.fn((_job: string, _trigger: string, work: () => unknown) =>
      work(),
    ),
  };
  const emitter = { emit: jest.fn() };
  const makeCron = () =>
    new PublisherCron(
      prisma,
      emitter as any,
      { decrypt: jest.fn() } as any,
      { get: (key: string) => env[key] } as any,
      webhook as any,
      jobRuns as any,
      new SsrfGuardService(),
    );
  return { cron: makeCron(), makeCron, prisma, webhook, jobRuns, emitter };
}

describe('PublisherCron', () => {
  beforeEach(() => {
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }
  });
  afterEach(() => jest.restoreAllMocks());

  it('publishes the selected version with the IGNOVA cover', async () => {
    const post = makePost();
    const { cron, webhook, prisma, emitter } = setup([post]);

    await expect(cron.publishDuePosts()).resolves.toEqual({
      processed: 1,
      published: 1,
    });

    expect(webhook.publishToLinkedInCompanyPage).toHaveBeenCalledWith({
      content: 'Selected version',
      imageUrl: `https://ignova-bot.vercel.app/api/og?title=${encodeURIComponent('Scrap fell from 4% to 2%')}&topic=SIX_SIGMA`,
      carouselPdfUrl: null,
      mediaType: 'IMAGE',
      title: 'Pune plant halves scrap',
      scheduledPostId: 'post-1',
    });
    expect(post).toMatchObject({
      status: 'PUBLISHED',
      publishedUrl: 'https://www.linkedin.com/feed/update/urn:li:share:1',
      publishConfirmed: true,
      errorMessage: null,
    });
    expect(prisma.contentDraft.update).toHaveBeenCalledWith({
      where: { id: 'draft-1' },
      data: { status: 'PUBLISHED' },
    });
    expect(emitter.emit).toHaveBeenCalledWith('post.published', {
      scheduledPostId: 'post-1',
    });
  });

  it.each([
    [
      'an uploaded image as it is',
      'https://blob.example/ignova-infographic.png',
      'https://blob.example/ignova-infographic.png',
    ],
    [
      'a shuffled cover saved as a path, as a full URL',
      '/api/og?title=Kaizen&seed=7',
      'https://ignova-bot.vercel.app/api/og?title=Kaizen&seed=7',
    ],
  ])('sends %s', async (_what, customImageUrl, expected) => {
    const { cron, webhook } = setup([makePost({}, { customImageUrl })]);

    await cron.publishDuePosts();

    const [[payload]] = webhook.publishToLinkedInCompanyPage.mock.calls;
    expect(payload.imageUrl).toBe(expected);
  });

  it('keeps a post apart when Make.com only said "Accepted"', async () => {
    const post = makePost();
    const { cron, webhook } = setup([post]);
    webhook.publishToLinkedInCompanyPage.mockResolvedValue({
      url: 'https://www.linkedin.com/company/145446950/posts/',
      confirmed: false,
    });

    await cron.publishDuePosts();

    expect(post).toMatchObject({
      status: 'PUBLISHED',
      publishConfirmed: false,
    });
  });

  describe('publishing a post once', () => {
    it('lets only one of several runs send it', async () => {
      const post = makePost();
      const { makeCron, webhook } = setup([post]);
      let answer!: (value: unknown) => void;
      webhook.publishToLinkedInCompanyPage.mockReturnValue(
        new Promise((resolve) => (answer = resolve)),
      );

      // Two instances, and a tick and a manual retry on one of them.
      const one = makeCron();
      const runs = [
        one.publishDuePosts(),
        one.publishDuePosts(),
        makeCron().publishDuePosts(),
      ];
      await new Promise((resolve) => setImmediate(resolve));
      expect(post.status).toBe('PUBLISHING');
      answer({ url: 'https://www.linkedin.com/x', confirmed: true });

      const results = await Promise.all(runs);
      expect(results.map((r) => r.published)).toEqual([1, 0, 0]);
      expect(webhook.publishToLinkedInCompanyPage).toHaveBeenCalledTimes(1);
    });

    it('skips a post that was cancelled after the list was read', async () => {
      const post = makePost();
      const { cron, prisma, webhook } = setup([post]);
      prisma.scheduledPost.findMany.mockImplementation(() => {
        const read = [{ ...post }];
        post.status = 'CANCELED';
        return Promise.resolve(read);
      });

      await cron.publishDuePosts();

      expect(webhook.publishToLinkedInCompanyPage).not.toHaveBeenCalled();
      expect(post.status).toBe('CANCELED');
    });

    it('never sends a post again when saving the result failed', async () => {
      const post = makePost();
      const { cron, prisma, webhook } = setup([post]);
      prisma.$transaction.mockRejectedValue(new Error('database is away'));
      // The two updates inside the failed transaction are rolled back.
      prisma.scheduledPost.update.mockResolvedValue({});

      await expect(cron.publishDuePosts()).resolves.toMatchObject({
        published: 0,
      });
      await cron.publishDuePosts();

      expect(post.status).toBe('PUBLISHING');
      expect(webhook.publishToLinkedInCompanyPage).toHaveBeenCalledTimes(1);
    });

    it('asks a person about a post that a restart cut off', async () => {
      const cutOff = makePost({
        status: 'PUBLISHING',
        publishStartedAt: minutesAgo(11),
      });
      const stillSending = makePost({
        id: 'post-2',
        status: 'PUBLISHING',
        publishStartedAt: minutesAgo(2),
      });
      const { cron, webhook } = setup([cutOff, stillSending]);

      await cron.publishDuePosts();

      expect(webhook.publishToLinkedInCompanyPage).not.toHaveBeenCalled();
      expect(cutOff).toMatchObject({
        status: 'FAILED',
        publishConfirmed: false,
        errorMessage: expect.stringContaining('check LinkedIn'),
      });
      expect(stillSending.status).toBe('PUBLISHING');
    });
  });

  describe('failures', () => {
    it.each([
      [
        'known, when Make.com reports an error',
        new Error('Make.com reported a failure: Token expired'),
        null,
      ],
      [
        'unknown, when no answer came back',
        new UnknownOutcomeError('Make.com did not answer in time.'),
        false,
      ],
    ])('marks the outcome %s', async (_what, error, publishConfirmed) => {
      const post = makePost();
      const { cron, webhook, prisma } = setup([post]);
      webhook.publishToLinkedInCompanyPage.mockRejectedValue(error);

      await cron.publishDuePosts();

      expect(post).toMatchObject({
        status: 'FAILED',
        errorMessage: error.message,
        publishConfirmed,
      });
      expect(prisma.contentDraft.update).not.toHaveBeenCalled();
    });

    it('fails a personal-profile post when LinkedIn is not connected', async () => {
      const post = makePost({ publishingChannel: 'personal' });
      const { cron } = setup([post]);

      await cron.publishDuePosts();

      expect(post).toMatchObject({
        status: 'FAILED',
        errorMessage: expect.stringContaining('not connected'),
        publishConfirmed: null,
      });
    });

    it('goes on with the next post after a failure', async () => {
      const second = makePost({ id: 'post-2', draftId: 'draft-2' });
      const { cron, webhook } = setup([makePost(), second]);
      webhook.publishToLinkedInCompanyPage.mockRejectedValueOnce(
        new Error('Image too large'),
      );

      await expect(cron.publishDuePosts()).resolves.toEqual({
        processed: 2,
        published: 1,
      });
      expect(second.status).toBe('PUBLISHED');
    });
  });

  describe('the every-minute tick', () => {
    it('runs through the job log, which skips ticks with nothing due', async () => {
      const { cron, jobRuns } = setup([]);

      await cron.handleCron();

      const [job, trigger, , options] = jobRuns.run.mock.calls[0] as any;
      expect([job, trigger]).toEqual(['publish', 'SCHEDULED']);
      expect(options.isIdle({ processed: 0 })).toBe(true);
      expect(options.isIdle({ processed: 1 })).toBe(false);
    });

    it('does nothing when cron-job.org triggers publishing', async () => {
      const { cron, jobRuns } = setup([makePost()], {
        USE_EXTERNAL_CRON: 'true',
      });

      await cron.handleCron();

      expect(jobRuns.run).not.toHaveBeenCalled();
    });
  });
});
