import { BadRequestException, ConflictException } from '@nestjs/common';
import { SchedulerController } from './scheduler.controller';

function setup(
  opts: {
    webhookConfigured?: boolean;
    linkedInConnected?: boolean;
    draftStatus?: string;
    existingPost?: Record<string, unknown> | null;
  } = {},
) {
  const {
    webhookConfigured = true,
    linkedInConnected = false,
    draftStatus = 'APPROVED',
    existingPost = null,
  } = opts;

  const prisma = {
    contentDraft: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'draft-1',
        status: draftStatus,
        carouselPdfUrl: null,
        customImageUrl: null,
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    scheduledPost: {
      findUnique: jest.fn().mockResolvedValue(existingPost),
      create: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: 'new', ...data }),
        ),
      // 1: the post was still in the status that was read.
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'post-1' }),
    },
    oAuthConnection: {
      findFirst: jest
        .fn()
        .mockResolvedValue(linkedInConnected ? { id: 'conn-1' } : null),
    },
  };
  const calendarService = {
    getRecommendedSlot: jest.fn().mockResolvedValue({
      slot: new Date('2026-12-08T04:30:00.000Z'),
      rationale: 'Tuesday 10:00 IST',
    }),
  };
  const bufferPublisher = {
    isConfigured: jest.fn().mockReturnValue(webhookConfigured),
  };
  const publisherCron = {
    publishDuePosts: jest
      .fn()
      .mockResolvedValue({ processed: 1, published: 1 }),
  };

  const controller = new SchedulerController(
    prisma as any,
    calendarService as any,
    bufferPublisher as any,
    publisherCron as any,
  );
  return { controller, prisma, publisherCron };
}

/** Sets up a controller that finds this post by its id. */
function setupWithPost(post: Record<string, unknown>) {
  const context = setup();
  context.prisma.scheduledPost.findUnique.mockResolvedValue({
    id: 'post-1',
    draftId: 'draft-1',
    publishingChannel: 'buffer',
    publishConfirmed: null,
    ...post,
  });
  return context;
}

const LATER = { scheduledFor: '2026-12-10T05:00:00.000Z' };

describe('SchedulerController', () => {
  describe('schedulePost', () => {
    it('defaults to the Company Page when the webhook is configured', async () => {
      const { controller, prisma } = setup();

      await controller.schedulePost({ draftId: 'draft-1' });

      expect(prisma.scheduledPost.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          draftId: 'draft-1',
          publishingChannel: 'buffer',
          status: 'QUEUED',
          mediaType: 'IMAGE',
        }),
      });
      expect(prisma.contentDraft.update).toHaveBeenCalledWith({
        where: { id: 'draft-1' },
        data: { status: 'SCHEDULED' },
      });
    });

    it('rejects the personal profile when LinkedIn is not connected', async () => {
      const { controller, prisma } = setup({ linkedInConnected: false });

      await expect(
        controller.schedulePost({
          draftId: 'draft-1',
          publishingChannel: 'personal',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.scheduledPost.create).not.toHaveBeenCalled();
    });

    it('rejects the Company Page when the webhook is not configured', async () => {
      const { controller } = setup({ webhookConfigured: false });

      await expect(
        controller.schedulePost({
          draftId: 'draft-1',
          publishingChannel: 'buffer',
        }),
      ).rejects.toThrow('COMPANY_PAGE_WEBHOOK_URL');
    });

    it('re-uses the row of a previously cancelled schedule instead of crashing', async () => {
      const { controller, prisma } = setup({
        existingPost: { id: 'post-1', status: 'CANCELED' },
      });

      await controller.schedulePost({
        draftId: 'draft-1',
        scheduledFor: '2026-12-09T05:00:00.000Z',
      });

      expect(prisma.scheduledPost.create).not.toHaveBeenCalled();
      expect(prisma.scheduledPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', status: 'CANCELED' },
        data: expect.objectContaining({
          status: 'QUEUED',
          scheduledFor: new Date('2026-12-09T05:00:00.000Z'),
          errorMessage: null,
          publishedUrl: null,
          publishConfirmed: null,
        }),
      });
    });

    it.each(['QUEUED', 'PUBLISHING'])(
      'refuses to double-schedule a draft that is %s',
      async (status) => {
        const { controller } = setup({ existingPost: { id: 'p', status } });
        await expect(
          controller.schedulePost({ draftId: 'draft-1' }),
        ).rejects.toThrow('already scheduled');
      },
    );

    it('rejects invalid dates and unapproved drafts', async () => {
      await expect(
        setup().controller.schedulePost({
          draftId: 'draft-1',
          scheduledFor: 'not-a-date',
        }),
      ).rejects.toThrow('valid ISO date-time');

      await expect(
        setup({ draftStatus: 'DRAFT' }).controller.schedulePost({
          draftId: 'draft-1',
        }),
      ).rejects.toThrow('Only approved drafts');
    });
  });

  describe('retryPost', () => {
    it('re-queues a failed post now and starts a publish run', async () => {
      const { controller, prisma, publisherCron } = setupWithPost({
        status: 'FAILED',
        publishingChannel: 'personal',
      });

      await controller.retryPost('post-1', { publishingChannel: 'buffer' });

      expect(prisma.scheduledPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', status: 'FAILED' },
        data: expect.objectContaining({
          status: 'QUEUED',
          errorMessage: null,
          publishingChannel: 'buffer',
          scheduledFor: expect.any(Date),
        }),
      });
      expect(publisherCron.publishDuePosts).toHaveBeenCalled();
    });

    it('only retries failed posts', async () => {
      const { controller } = setupWithPost({ status: 'PUBLISHED' });
      await expect(controller.retryPost('post-1', {})).rejects.toThrow(
        'Only failed posts',
      );
    });

    it('does not start a second publish run for a second click', async () => {
      const { controller, prisma, publisherCron } = setupWithPost({
        status: 'FAILED',
      });
      // The first click already moved the post on.
      prisma.scheduledPost.updateMany.mockResolvedValue({ count: 0 });

      await expect(controller.retryPost('post-1')).rejects.toThrow(
        ConflictException,
      );
      expect(publisherCron.publishDuePosts).not.toHaveBeenCalled();
      expect(prisma.contentDraft.update).not.toHaveBeenCalled();
    });
  });

  describe('a failed post that may be on LinkedIn', () => {
    const unknown = { status: 'FAILED', publishConfirmed: false };

    it.each([
      ['retry', (c: SchedulerController) => c.retryPost('post-1')],
      [
        'reschedule',
        (c: SchedulerController) => c.reschedulePost('post-1', LATER),
      ],
      ['cancel', (c: SchedulerController) => c.cancelScheduledPost('post-1')],
    ])('blocks %s until someone has looked', async (_action, act) => {
      const { controller, prisma } = setupWithPost(unknown);

      await expect(act(controller)).rejects.toThrow(
        'may already be on LinkedIn',
      );
      expect(prisma.scheduledPost.updateMany).not.toHaveBeenCalled();
    });

    it('closes it as published when it is there', async () => {
      const { controller, prisma } = setupWithPost(unknown);

      await controller.confirmOutcome('post-1', { live: true });

      expect(prisma.scheduledPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', status: 'FAILED' },
        data: {
          status: 'PUBLISHED',
          publishConfirmed: true,
          errorMessage: null,
        },
      });
      expect(prisma.contentDraft.update).toHaveBeenCalledWith({
        where: { id: 'draft-1' },
        data: { status: 'PUBLISHED' },
      });
    });

    it('allows sending again when it is not there, also after "Accepted"', async () => {
      for (const status of ['FAILED', 'PUBLISHED']) {
        const { controller, prisma } = setupWithPost({
          status,
          publishConfirmed: false,
        });

        await controller.confirmOutcome('post-1', { live: false });

        expect(prisma.scheduledPost.updateMany).toHaveBeenCalledWith({
          where: { id: 'post-1', status },
          data: expect.objectContaining({
            status: 'FAILED',
            publishConfirmed: null,
          }),
        });
      }
    });

    it('has nothing to confirm when the outcome is known', async () => {
      for (const post of [
        { status: 'PUBLISHED', publishConfirmed: true },
        { status: 'FAILED', publishConfirmed: null },
        { status: 'QUEUED', publishConfirmed: null },
      ]) {
        const { controller } = setupWithPost(post);
        await expect(
          controller.confirmOutcome('post-1', { live: false }),
        ).rejects.toThrow(BadRequestException);
      }
    });
  });

  describe('reschedulePost', () => {
    it('puts a failed post back in the queue', async () => {
      const { controller, prisma } = setupWithPost({ status: 'FAILED' });

      await controller.reschedulePost('post-1', LATER);

      expect(prisma.scheduledPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', status: 'FAILED' },
        data: {
          scheduledFor: new Date(LATER.scheduledFor),
          status: 'QUEUED',
          errorMessage: null,
        },
      });
    });

    it.each(['PUBLISHED', 'PUBLISHING', 'CANCELED'])(
      'does not reschedule a post that is %s',
      async (status) => {
        const { controller } = setupWithPost({ status });
        await expect(
          controller.reschedulePost('post-1', LATER),
        ).rejects.toThrow('Only queued or failed posts');
      },
    );
  });

  describe('cancelScheduledPost', () => {
    it.each([
      ['PUBLISHED', 'cannot be cancelled'],
      ['PUBLISHING', 'no longer be cancelled'],
    ])('refuses to cancel a post that is %s', async (status, message) => {
      const { controller, prisma } = setupWithPost({ status });
      await expect(controller.cancelScheduledPost('post-1')).rejects.toThrow(
        message,
      );
      expect(prisma.contentDraft.update).not.toHaveBeenCalled();
    });

    it('leaves the draft alone when a publish run got to the post first', async () => {
      const { controller, prisma } = setupWithPost({ status: 'QUEUED' });
      prisma.scheduledPost.updateMany.mockResolvedValue({ count: 0 });

      await expect(controller.cancelScheduledPost('post-1')).rejects.toThrow(
        'has just changed',
      );
      expect(prisma.contentDraft.update).not.toHaveBeenCalled();
    });
  });

  describe('getCalendarView', () => {
    it('shows the version that publishes, grouped by UTC date', async () => {
      const { controller, prisma } = setup();
      const version = (id: string) => ({ id, content: `text ${id}` });
      (prisma.scheduledPost as any).findMany = jest.fn().mockResolvedValue([
        {
          id: 'post-1',
          scheduledFor: new Date('2026-12-08T04:30:00.000Z'),
          draft: {
            selectedVersionId: 'v1',
            versions: [version('v3'), version('v2'), version('v1')],
          },
        },
        {
          id: 'post-2',
          scheduledFor: new Date('2026-12-08T11:00:00.000Z'),
          draft: {
            selectedVersionId: null,
            versions: [version('v2'), version('v1')],
          },
        },
        {
          id: 'post-3',
          scheduledFor: new Date('2026-12-09T04:30:00.000Z'),
          draft: { selectedVersionId: 'gone', versions: [] },
        },
      ]);

      const calendar = await controller.getCalendarView();

      expect(Object.keys(calendar)).toEqual(['2026-12-08', '2026-12-09']);
      const [first, second] = calendar['2026-12-08'];
      // The selected version, else the newest; never all of them.
      expect(first.draft.versions.map((v: any) => v.id)).toEqual(['v1']);
      expect(second.draft.versions.map((v: any) => v.id)).toEqual(['v2']);
      expect(calendar['2026-12-09'][0].draft.versions).toEqual([]);
    });
  });
});
