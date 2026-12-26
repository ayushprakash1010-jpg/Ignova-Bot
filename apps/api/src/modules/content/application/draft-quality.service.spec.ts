import { DraftQualityService } from './draft-quality.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';

const review = (post: number, score: number, comment = 'Name the plant.') => ({
  post,
  comment,
  usefulness: score,
  specificity: score,
  viewpoint: score,
  fit: score,
  voice: score,
});

const draft = (overrides = {}) =>
  ({
    id: 'draft-1',
    topicKey: 'SIX_SIGMA',
    versions: [
      { id: 'v2', content: 'Second version' },
      { id: 'v1', content: 'First version\n' },
    ],
    ...overrides,
  }) as any;

describe('DraftQualityService', () => {
  let llm: { generateStructured: jest.Mock };
  let observability: { trackRun: jest.Mock };
  let variety: { recentOpenings: jest.Mock };
  let repository: { sourceTextFor: jest.Mock; saveQuality: jest.Mock };
  let service: DraftQualityService;

  beforeEach(() => {
    llm = { generateStructured: jest.fn() };
    observability = {
      trackRun: jest.fn((_run: unknown, fn: () => Promise<unknown>) => fn()),
    };
    variety = { recentOpenings: jest.fn().mockResolvedValue([]) };
    repository = {
      sourceTextFor: jest.fn().mockReturnValue('Scrap fell to 2%.'),
      saveQuality: jest.fn().mockResolvedValue(undefined),
    };
    service = new DraftQualityService(
      new PromptService(),
      llm as any,
      observability as any,
      variety as any,
      repository as any,
    );
  });

  describe('reviewPosts', () => {
    it('scores every post of a draft in one call, in the order given', async () => {
      llm.generateStructured.mockResolvedValue({
        reviews: [review(2, 4), review(1, 2, 'Cut the first line.')],
      });

      const reviews = await service.reviewPosts(['Post A', 'Post B'], {
        topicKey: 'SIX_SIGMA',
        sourceText: 'Scrap fell to 2%.',
        contextId: 'article-1',
      });

      expect(reviews).toEqual([
        expect.objectContaining({
          usefulness: 2,
          comment: 'Cut the first line.',
        }),
        expect.objectContaining({ usefulness: 4 }),
      ]);
      expect(llm.generateStructured).toHaveBeenCalledTimes(1);
      const [prompt, , options] = llm.generateStructured.mock.calls[0];
      expect(prompt).toContain('Topic of these posts: Six Sigma.');
      expect(prompt).toContain('<source>\nScrap fell to 2%.\n</source>');
      expect(prompt).toContain('Post 1\n<post>\nPost A\n</post>');
      expect(prompt).toContain('Post 2\n<post>\nPost B\n</post>');
      expect(options).toEqual({ task: 'critic', temperature: 0.1 });
      expect(observability.trackRun).toHaveBeenCalledWith(
        expect.objectContaining({
          runType: 'post-review',
          promptVersion: 'v1',
          contextId: 'article-1',
        }),
        expect.any(Function),
      );
    });

    it('keeps scores on the 1 to 5 scale and leaves a missed post unscored', async () => {
      llm.generateStructured.mockResolvedValue({
        reviews: [{ ...review(1, 3), usefulness: 9, voice: 0, fit: 3.6 }],
      });

      const reviews = await service.reviewPosts(['A', 'B'], {
        topicKey: 'SIX_SIGMA',
      });

      expect(reviews[0]).toMatchObject({ usefulness: 5, voice: 1, fit: 4 });
      expect(reviews[1]).toBeNull();
    });

    it('spends no call when there is nothing to score', async () => {
      await expect(
        service.reviewPosts([], { topicKey: 'SIX_SIGMA' }),
      ).resolves.toEqual([]);
      expect(llm.generateStructured).not.toHaveBeenCalled();
    });
  });

  describe('reviewDraftText', () => {
    it('stores the result on the saved version with the same text', async () => {
      llm.generateStructured.mockResolvedValue({ reviews: [review(1, 3)] });

      const quality = await service.reviewDraftText(draft(), 'First version');

      expect(quality.review).toMatchObject({ usefulness: 3 });
      expect(repository.saveQuality).toHaveBeenCalledWith('v1', quality);
    });

    it('scores unsaved text without storing anything', async () => {
      llm.generateStructured.mockResolvedValue({ reviews: [review(1, 3)] });

      await service.reviewDraftText(draft(), 'An edit in progress');

      expect(repository.saveQuality).not.toHaveBeenCalled();
    });

    it('fails rather than showing a made-up score', async () => {
      llm.generateStructured.mockResolvedValue({ reviews: [] });
      await expect(
        service.reviewDraftText(draft(), 'First version'),
      ).rejects.toThrow('returned no score');

      llm.generateStructured.mockRejectedValue(new Error('quota exceeded'));
      await expect(
        service.reviewDraftText(draft(), 'First version'),
      ).rejects.toThrow('quota exceeded');
      expect(repository.saveQuality).not.toHaveBeenCalled();
    });
  });

  it('checks edits against the saved source and other posts, not its own opening', async () => {
    variety.recentOpenings.mockResolvedValue(['Scrap fell to a record low.']);

    const issues = await service.check(draft(), 'Scrap fell to 9%.');

    expect(variety.recentOpenings).toHaveBeenCalledWith('draft-1');
    expect(
      issues.filter((i) => i.level === 'fix').map((i) => i.message),
    ).toEqual([
      'Not in the source, so check or remove: 9%.',
      'Opens almost like another recent post. Start differently.',
    ]);
  });
});
