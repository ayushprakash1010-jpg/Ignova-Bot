import { PublisherCron } from './publisher.cron';

const mockRedisSet = jest.fn();
const mockRedisDel = jest.fn();

jest.mock('ioredis', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    set: (...args: unknown[]) => mockRedisSet(...args),
    del: (...args: unknown[]) => mockRedisDel(...args),
  })),
}));

type TestPost = ReturnType<typeof makePost>;

function makePost(overrides: Record<string, unknown> = {}) {
  return {
    id: 'post-1',
    draftId: 'draft-1',
    status: 'QUEUED',
    scheduledFor: new Date(Date.now() - 60_000),
    publishingChannel: 'buffer',
    mediaType: 'IMAGE',
    draft: {
      id: 'draft-1',
      targetPlatform: 'LINKEDIN',
      selectedVersionId: 'v1',
      topicKey: 'SIX_SIGMA',
      customImageUrl: null as string | null,
      carouselPdfUrl: null,
      versions: [
        { id: 'v2', content: 'Newer unselected version' },
        { id: 'v1', content: 'Selected version' },
      ],
      article: { imageUrl: 'https://img.example/cover.png', title: 'Title' },
      topic: null,
    },
    ...overrides,
  };
}

function setup(
  posts: TestPost[],
  opts: { connection?: unknown; currentStatus?: string } = {},
) {
  const prisma = {
    scheduledPost: {
      findMany: jest.fn().mockResolvedValue(posts),
      findUnique: jest.fn().mockImplementation(({ where }) => {
        const post = posts.find((p) => p.id === where.id);
        return Promise.resolve(
          post
            ? {
                status: opts.currentStatus ?? post.status,
                scheduledFor: post.scheduledFor,
              }
            : null,
        );
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    contentDraft: { update: jest.fn().mockResolvedValue({}) },
    oAuthConnection: {
      findFirst: jest.fn().mockResolvedValue(opts.connection ?? null),
    },
  };
  const bufferPublisher = {
    publishToLinkedInCompanyPage: jest.fn().mockResolvedValue({
      url: 'https://www.linkedin.com/feed/update/urn:li:share:1',
      confirmed: true,
    }),
  };
  const config = { get: jest.fn().mockReturnValue(undefined) };
  const emitter = { emit: jest.fn() };
  const encryption = { decrypt: jest.fn() };

  const cron = new PublisherCron(
    prisma as any,
    emitter as any,
    encryption as any,
    config as any,
    bufferPublisher as any,
  );
  return { cron, prisma, bufferPublisher, emitter };
}

describe('PublisherCron.publishDuePosts', () => {
  beforeEach(() => {
    mockRedisSet.mockReset().mockResolvedValue('OK');
    mockRedisDel.mockReset().mockResolvedValue(1);
  });

  it('publishes Company Page posts via Make.com and stores the confirmed URL', async () => {
    const { cron, prisma, bufferPublisher, emitter } = setup([makePost()]);

    const result = await cron.publishDuePosts();

    expect(result).toEqual({ processed: 1, published: 1 });
    expect(bufferPublisher.publishToLinkedInCompanyPage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: 'Selected version',
        // The IGNOVA cover for the post's pillar, never the news site's photo.
        imageUrl: expect.stringMatching(
          /^https:\/\/ignova-bot\.vercel\.app\/api\/og\?title=Title&source=.+&topic=SIX_SIGMA$/,
        ),
        mediaType: 'IMAGE',
        scheduledPostId: 'post-1',
      }),
    );
    expect(prisma.scheduledPost.update).toHaveBeenCalledWith({
      where: { id: 'post-1' },
      data: {
        status: 'PUBLISHED',
        publishedUrl: 'https://www.linkedin.com/feed/update/urn:li:share:1',
        errorMessage: null,
      },
    });
    expect(prisma.contentDraft.update).toHaveBeenCalledWith({
      where: { id: 'draft-1' },
      data: { status: 'PUBLISHED' },
    });
    expect(emitter.emit).toHaveBeenCalledWith('post.published', {
      scheduledPostId: 'post-1',
    });
    expect(mockRedisDel).toHaveBeenCalledWith('cron:publisher:lock');
  });

  it('posts the image made in the editor instead of the IGNOVA cover', async () => {
    const post = makePost();
    post.draft.customImageUrl = 'https://blob.example/ignova-infographic.png';
    const { cron, bufferPublisher } = setup([post]);

    await cron.publishDuePosts();

    expect(bufferPublisher.publishToLinkedInCompanyPage).toHaveBeenCalledWith(
      expect.objectContaining({
        imageUrl: 'https://blob.example/ignova-infographic.png',
      }),
    );
  });

  it('marks a personal-profile post FAILED (never PUBLISHED) when LinkedIn is not connected', async () => {
    const { cron, prisma } = setup([
      makePost({ publishingChannel: 'personal' }),
    ]);

    const result = await cron.publishDuePosts();

    expect(result).toEqual({ processed: 1, published: 0 });
    expect(prisma.scheduledPost.update).toHaveBeenCalledWith({
      where: { id: 'post-1' },
      data: {
        status: 'FAILED',
        errorMessage: expect.stringContaining('not connected'),
      },
    });
    expect(prisma.contentDraft.update).not.toHaveBeenCalled();
  });

  it('marks the post FAILED with the reason when Make.com reports an error', async () => {
    const { cron, prisma, bufferPublisher } = setup([makePost()]);
    bufferPublisher.publishToLinkedInCompanyPage.mockRejectedValue(
      new Error('Make.com reported a failure: Token expired'),
    );

    await cron.publishDuePosts();

    expect(prisma.scheduledPost.update).toHaveBeenCalledWith({
      where: { id: 'post-1' },
      data: {
        status: 'FAILED',
        errorMessage: 'Make.com reported a failure: Token expired',
      },
    });
    expect(mockRedisDel).toHaveBeenCalled();
  });

  it('skips posts that were cancelled after the batch was loaded', async () => {
    const { cron, bufferPublisher, prisma } = setup([makePost()], {
      currentStatus: 'CANCELED',
    });

    const result = await cron.publishDuePosts();

    expect(result.published).toBe(0);
    expect(bufferPublisher.publishToLinkedInCompanyPage).not.toHaveBeenCalled();
    expect(prisma.scheduledPost.update).not.toHaveBeenCalled();
  });

  it('skips the run when another instance holds the lock', async () => {
    mockRedisSet.mockResolvedValue(null);
    const { cron, bufferPublisher } = setup([makePost()]);

    await expect(cron.publishDuePosts()).resolves.toEqual({
      processed: 0,
      published: 0,
    });
    expect(bufferPublisher.publishToLinkedInCompanyPage).not.toHaveBeenCalled();
    expect(mockRedisDel).not.toHaveBeenCalled();
  });

  it('never runs two publish cycles at once in the same process', async () => {
    const { cron, bufferPublisher } = setup([makePost()]);
    let release!: (value: unknown) => void;
    bufferPublisher.publishToLinkedInCompanyPage.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    const first = cron.publishDuePosts();
    // Let the first cycle reach the (pending) webhook call.
    await new Promise((resolve) => setImmediate(resolve));
    const second = await cron.publishDuePosts();

    expect(second).toEqual({ processed: 0, published: 0 });
    release({
      url: 'https://www.linkedin.com/company/1/posts/',
      confirmed: false,
    });
    await expect(first).resolves.toEqual({ processed: 1, published: 1 });
    expect(bufferPublisher.publishToLinkedInCompanyPage).toHaveBeenCalledTimes(
      1,
    );
  });
});
