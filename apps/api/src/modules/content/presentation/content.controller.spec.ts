import { BadRequestException } from '@nestjs/common';
import { REQUEST_TIMEOUT_KEY } from '../../../common/decorators/request-timeout.decorator';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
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
    addVersion: jest.fn().mockResolvedValue({ id: 'draft-1' }),
    createDraftWithVersions: jest.fn().mockResolvedValue({ id: 'draft-9' }),
    sourceTextFor: jest.fn().mockReturnValue('Scrap fell to 2%.'),
    updateCustomImage: jest.fn().mockResolvedValue({ id: 'draft-1' }),
  };
  const quality = {
    check: jest.fn().mockResolvedValue([]),
    reviewDraftText: jest.fn(),
  };
  const draftWriter = { write: jest.fn() };
  const llm = { generateText: jest.fn() };
  const observability = {
    trackRun: jest.fn((_run: unknown, fn: () => Promise<unknown>) => fn()),
  };
  const extractor = { extractFromUrl: jest.fn() };
  const prisma = {
    scheduledPost: { update: jest.fn().mockResolvedValue({}) },
    contentTopic: { create: jest.fn().mockResolvedValue({ id: 'topic-1' }) },
  };
  const eventEmitter = { emit: jest.fn() };
  const infographics = {
    canMake: jest.fn().mockReturnValue(true),
    create: jest.fn(),
  };

  const controller = new ContentController(
    repository as any,
    {} as any, // feedbackService
    quality as any,
    draftWriter as any,
    llm as any,
    new PromptService(),
    observability as any,
    extractor as any,
    prisma as any,
    eventEmitter as any,
    infographics as any,
  );
  return {
    controller,
    repository,
    quality,
    draftWriter,
    llm,
    extractor,
    prisma,
    eventEmitter,
  };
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

  it.each([
    ['QUEUED', 'Cancel it in the Calendar'],
    ['PUBLISHING', 'being published right now'],
  ])('refuses any change while the post is %s', async (postStatus, message) => {
    const { controller, repository } = setup({
      scheduledPost: { id: 'post-1', status: postStatus },
    });

    for (const status of ['REJECTED', 'APPROVED', 'ARCHIVED'] as const) {
      await expect(
        controller.updateStatus('draft-1', { status }),
      ).rejects.toThrow(message);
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

describe('ContentController text endpoints', () => {
  it('saves an edit with fresh checks and without the old AI score', async () => {
    const { controller, repository, quality } = setup();
    const issues = [{ level: 'fix', message: 'Check 70%.' }];
    quality.check.mockResolvedValue(issues);

    await controller.addVersion('draft-1', { content: 'Edited text' });

    expect(repository.addVersion).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'draft-1' }),
      {
        content: 'Edited text',
        generatedBy: 'USER',
        quality: { issues, review: null },
      },
    );
    await expect(
      controller.addVersion('draft-1', { content: '  ' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rewrites from the saved source and checks the result against it', async () => {
    const { controller, llm, quality } = setup();
    llm.generateText.mockResolvedValue('```\nSharper text\n```');

    const result = await controller.rewriteDraft('draft-1', {
      content: 'Old text',
      mode: 'sharpen-hook',
    });

    const [prompt] = llm.generateText.mock.calls[0];
    expect(prompt).toContain('<source>\nScrap fell to 2%.\n</source>');
    expect(prompt).toContain('Rewrite only the first two lines');
    expect(quality.check).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'draft-1' }),
      'Sharper text',
    );
    expect(result).toEqual({
      content: 'Sharper text',
      quality: { issues: [], review: null },
    });
  });

  it('credits the publisher of the article behind a custom post', async () => {
    const { controller, extractor, draftWriter, repository } = setup();
    extractor.extractFromUrl.mockResolvedValue({
      title: 'New line in Pune',
      fullText: 'The plant added a line.',
      resolvedUrl: 'https://manufacturing.economictimes.indiatimes.com/a',
      siteName: 'ETManufacturing.in',
    });
    const written = { variants: [{ archetype: 'A', content: 'Post' }] };
    draftWriter.write.mockResolvedValue(written);

    await controller.generateCustomDraft({
      title: '',
      topicKey: 'LEAN_MANUFACTURING',
      url: 'https://example.com/a',
    });

    expect(draftWriter.write).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceKind: 'custom',
        material: expect.objectContaining({
          title: 'New line in Pune',
          sourceName: 'ET Manufacturing',
        }),
      }),
    );
    expect(repository.createDraftWithVersions).toHaveBeenCalledWith({
      topicId: 'topic-1',
      sourceType: 'CUSTOM',
      written,
    });
  });

  it('gives the endpoints that wait for AI more than 30 seconds', () => {
    for (const method of [
      'reviewDraft',
      'rewriteDraft',
      'generateCustomDraft',
      'createInfographic',
    ] as const) {
      expect(
        Reflect.getMetadata(
          REQUEST_TIMEOUT_KEY,
          ContentController.prototype[method],
        ),
      ).toBeGreaterThan(30000);
    }
  });
});

describe('ContentController images', () => {
  const COVER =
    'https://ignova-bot.vercel.app/api/og?title=Scrap%20fell%20to%202%25&topic=SIX_SIGMA';
  const draft = { topicKey: 'SIX_SIGMA', coverHeadline: 'Scrap fell to 2%' };

  it('tells the studio which image will be posted', async () => {
    const { controller } = setup(draft);

    await expect(controller.getDraft('draft-1')).resolves.toMatchObject({
      coverUrl: COVER,
      imageUrl: COVER,
      canMakeInfographic: true,
    });

    const custom = 'https://blob.example/a.png';
    const chosen = setup({ ...draft, customImageUrl: custom });
    await expect(chosen.controller.getDraft('draft-1')).resolves.toMatchObject({
      coverUrl: COVER,
      imageUrl: custom,
    });
  });

  it('stores a shuffled cover as a full https address', async () => {
    const { controller, repository } = setup();

    await controller.updateImage('draft-1', {
      customImageUrl: '/api/og?title=Kaizen&seed=7',
    });

    expect(repository.updateCustomImage).toHaveBeenCalledWith(
      'draft-1',
      'https://ignova-bot.vercel.app/api/og?title=Kaizen&seed=7',
    );
  });

  it.each(['data:image/png;base64,AAAA', 'http://img.example/a.png'])(
    'refuses %s, which Make.com cannot download',
    async (customImageUrl) => {
      const { controller, repository } = setup();

      await expect(
        controller.updateImage('draft-1', { customImageUrl }),
      ).rejects.toThrow('public https:// address');
      expect(repository.updateCustomImage).not.toHaveBeenCalled();
    },
  );

  it('goes back to the cover when the image is cleared', async () => {
    const { controller, repository } = setup();

    await controller.updateImage('draft-1', { customImageUrl: null });

    expect(repository.updateCustomImage).toHaveBeenCalledWith('draft-1', null);
  });
});
