import { BadRequestException } from '@nestjs/common';
import { ContentController } from './content.controller';

function setup(draft: Record<string, unknown> = {}) {
  const repository = {
    findById: jest.fn().mockResolvedValue({
      id: 'draft-1',
      versions: [{ id: 'v1' }],
      scheduledPost: null,
      ...draft,
    }),
    updateStatus: jest
      .fn()
      .mockImplementation((id: string, status: string) =>
        Promise.resolve({ id, status }),
      ),
  };
  const prisma = {
    scheduledPost: { update: jest.fn().mockResolvedValue({}) },
  };
  const eventEmitter = { emit: jest.fn() };

  const controller = new ContentController(
    repository as any,
    {} as any, // feedbackService
    {} as any, // qualityService
    {} as any, // draftWriter
    {} as any, // llm
    {} as any, // observability
    {} as any, // extractor
    prisma as any,
    eventEmitter as any,
  );
  return { controller, repository, prisma, eventEmitter };
}

describe('ContentController.updateStatus', () => {
  it('refuses statuses the scheduler owns, and unknown ones', async () => {
    const { controller, repository } = setup();

    for (const status of ['PUBLISHED', 'SCHEDULED', 'bogus', undefined]) {
      await expect(
        controller.updateStatus('draft-1', { status: status as never }),
      ).rejects.toThrow(BadRequestException);
    }
    expect(repository.findById).not.toHaveBeenCalled();
    expect(repository.updateStatus).not.toHaveBeenCalled();
  });

  it('approves a draft and announces it', async () => {
    const { controller, repository, eventEmitter, prisma } = setup();

    await controller.updateStatus('draft-1', { status: 'APPROVED' });

    expect(repository.updateStatus).toHaveBeenCalledWith('draft-1', 'APPROVED');
    expect(eventEmitter.emit).toHaveBeenCalledWith('draft.approved', {
      draftId: 'draft-1',
    });
    expect(prisma.scheduledPost.update).not.toHaveBeenCalled();
  });

  it('refuses to approve a draft with no versions', async () => {
    const { controller, repository } = setup({ versions: [] });

    await expect(
      controller.updateStatus('draft-1', { status: 'APPROVED' }),
    ).rejects.toThrow('no versions');
    expect(repository.updateStatus).not.toHaveBeenCalled();
  });

  it('refuses any change while the post is queued', async () => {
    const { controller, repository } = setup({
      scheduledPost: { id: 'post-1', status: 'QUEUED' },
    });

    for (const status of ['REJECTED', 'APPROVED', 'ARCHIVED'] as const) {
      await expect(
        controller.updateStatus('draft-1', { status }),
      ).rejects.toThrow('Cancel it in the Calendar');
    }
    expect(repository.updateStatus).not.toHaveBeenCalled();
  });

  it('only archives a published post', async () => {
    const { controller, repository } = setup({
      scheduledPost: { id: 'post-1', status: 'PUBLISHED' },
    });

    await expect(
      controller.updateStatus('draft-1', { status: 'REJECTED' }),
    ).rejects.toThrow('already been published');
    await controller.updateStatus('draft-1', { status: 'ARCHIVED' });

    expect(repository.updateStatus).toHaveBeenCalledTimes(1);
    expect(repository.updateStatus).toHaveBeenCalledWith('draft-1', 'ARCHIVED');
  });

  it('cancels the failed post when its draft is rejected', async () => {
    const { controller, repository, prisma } = setup({
      scheduledPost: { id: 'post-1', status: 'FAILED' },
    });

    await controller.updateStatus('draft-1', { status: 'REJECTED' });

    expect(repository.updateStatus).toHaveBeenCalledWith('draft-1', 'REJECTED');
    expect(prisma.scheduledPost.update).toHaveBeenCalledWith({
      where: { id: 'post-1' },
      data: { status: 'CANCELED' },
    });
  });

  it('keeps the failed post when its draft is approved again', async () => {
    const { controller, repository, prisma } = setup({
      scheduledPost: { id: 'post-1', status: 'FAILED' },
    });

    await controller.updateStatus('draft-1', { status: 'APPROVED' });

    expect(repository.updateStatus).toHaveBeenCalledWith('draft-1', 'APPROVED');
    expect(prisma.scheduledPost.update).not.toHaveBeenCalled();
  });
});
