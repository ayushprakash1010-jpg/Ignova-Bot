import { BadRequestException } from '@nestjs/common';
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
        article: { imageUrl: 'https://img.example/cover.png' },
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
      update: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: 'post-1', ...data }),
        ),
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
      expect(prisma.scheduledPost.update).toHaveBeenCalledWith({
        where: { id: 'post-1' },
        data: expect.objectContaining({
          status: 'QUEUED',
          scheduledFor: new Date('2026-12-09T05:00:00.000Z'),
          errorMessage: null,
          publishedUrl: null,
        }),
      });
    });

    it('refuses to double-schedule a queued draft', async () => {
      const { controller } = setup({
        existingPost: { id: 'post-1', status: 'QUEUED' },
      });
      await expect(
        controller.schedulePost({ draftId: 'draft-1' }),
      ).rejects.toThrow('already scheduled');
    });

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
      const { controller, prisma, publisherCron } = setup();
      prisma.scheduledPost.findUnique.mockResolvedValue({
        id: 'post-1',
        draftId: 'draft-1',
        status: 'FAILED',
        publishingChannel: 'personal',
      });

      await controller.retryPost('post-1', { publishingChannel: 'buffer' });

      expect(prisma.scheduledPost.update).toHaveBeenCalledWith({
        where: { id: 'post-1' },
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
      const { controller, prisma } = setup();
      prisma.scheduledPost.findUnique.mockResolvedValue({
        id: 'post-1',
        status: 'PUBLISHED',
      });
      await expect(controller.retryPost('post-1', {})).rejects.toThrow(
        'Only failed posts',
      );
    });
  });

  describe('reschedulePost', () => {
    it('puts a failed post back in the queue', async () => {
      const { controller, prisma } = setup();
      prisma.scheduledPost.findUnique.mockResolvedValue({
        id: 'post-1',
        status: 'FAILED',
      });

      await controller.reschedulePost('post-1', {
        scheduledFor: '2026-12-10T05:00:00.000Z',
      });

      expect(prisma.scheduledPost.update).toHaveBeenCalledWith({
        where: { id: 'post-1' },
        data: {
          scheduledFor: new Date('2026-12-10T05:00:00.000Z'),
          status: 'QUEUED',
          errorMessage: null,
        },
      });
    });

    it('does not reschedule published posts', async () => {
      const { controller, prisma } = setup();
      prisma.scheduledPost.findUnique.mockResolvedValue({
        id: 'post-1',
        status: 'PUBLISHED',
      });
      await expect(
        controller.reschedulePost('post-1', {
          scheduledFor: '2026-12-10T05:00:00.000Z',
        }),
      ).rejects.toThrow('Only queued or failed posts');
    });
  });

  describe('cancelScheduledPost', () => {
    it('refuses to cancel a published post', async () => {
      const { controller, prisma } = setup();
      prisma.scheduledPost.findUnique.mockResolvedValue({
        id: 'post-1',
        draftId: 'draft-1',
        status: 'PUBLISHED',
      });
      await expect(controller.cancelScheduledPost('post-1')).rejects.toThrow(
        'cannot be cancelled',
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
