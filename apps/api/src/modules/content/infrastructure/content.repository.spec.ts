import { PostIssue, PostReview } from '@ignova/shared-types';
import { ContentRepository } from './content.repository';

const review = (score: number): PostReview => ({
  usefulness: score,
  specificity: score,
  viewpoint: score,
  fit: score,
  voice: score,
  comment: 'Name the plant.',
});
const fix: PostIssue = { level: 'fix', message: 'Check 70%.' };
const suggestion: PostIssue = { level: 'suggest', message: 'Long.' };

const post = (
  archetype: string,
  issues: PostIssue[] = [],
  score: PostReview | null = null,
) => ({
  archetype,
  content: `${archetype} text`,
  quality: { issues, review: score },
});

function setup() {
  const prisma: any = {
    contentDraft: {
      create: jest.fn(({ data }) =>
        Promise.resolve({
          id: 'draft-1',
          versions: data.versions.create.map((v: any) => ({
            ...v,
            id: `version-${v.versionNumber}`,
          })),
        }),
      ),
      update: jest.fn(({ data }) =>
        Promise.resolve({ id: 'draft-1', ...data }),
      ),
    },
    contentVersion: {
      create: jest.fn().mockResolvedValue({ id: 'version-9' }),
      update: jest.fn().mockResolvedValue({}),
    },
    $transaction: jest.fn((work: (tx: unknown) => unknown) => work(prisma)),
  };
  return { prisma, repository: new ContentRepository(prisma) };
}

const written = (variants: ReturnType<typeof post>[]) => ({
  topicKey: 'SIX_SIGMA' as const,
  promptKey: 'writer-six-sigma',
  promptVersion: 'v2',
  brandVoiceId: 'voice-1',
  variants,
  factText: 'Scrap fell to 2%.',
  coverHeadline: 'Scrap fell to 2%',
});

describe('ContentRepository.createDraftWithVersions', () => {
  it('saves the posts, their quality and the facts they were written from', async () => {
    const { prisma, repository } = setup();

    await repository.createDraftWithVersions({
      articleId: 'article-1',
      sourceType: 'ARTICLE',
      written: written([post('Executive Brief', [suggestion], review(4))]),
    });

    const { data } = prisma.contentDraft.create.mock.calls[0][0];
    expect(data).toMatchObject({
      articleId: 'article-1',
      sourceType: 'ARTICLE',
      topicKey: 'SIX_SIGMA',
      brandVoiceId: 'voice-1',
      sourceNotes: 'Scrap fell to 2%.',
      coverHeadline: 'Scrap fell to 2%',
      currentVersion: 1,
    });
    expect(data.versions.create[0]).toEqual({
      versionNumber: 1,
      content: 'Executive Brief text',
      promptKey: 'writer-six-sigma',
      promptVersion: 'v2',
      generatedBy: 'Executive Brief',
      qualityScore: 80,
      scoreBreakdown: { issues: [suggestion], review: review(4) },
    });
  });

  const selected = async (variants: ReturnType<typeof post>[]) => {
    const { repository } = setup();
    const draft = await repository.createDraftWithVersions({
      sourceType: 'PLAYBOOK',
      written: written(variants),
    });
    return draft.selectedVersionId;
  };

  it('selects the post with the best AI review', async () => {
    await expect(
      selected([post('A', [], review(2)), post('B', [], review(4)), post('C')]),
    ).resolves.toBe('version-2');
  });

  it('prefers a post with nothing to fix over a better-scored one', async () => {
    await expect(
      selected([post('A', [fix], review(5)), post('B', [], review(2))]),
    ).resolves.toBe('version-2');
  });

  it('keeps the first post when none was reviewed, and stores no score', async () => {
    const { prisma, repository } = setup();

    const draft = await repository.createDraftWithVersions({
      sourceType: 'CUSTOM',
      written: written([post('A'), post('B')]),
    });

    expect(draft.selectedVersionId).toBe('version-1');
    const { data } = prisma.contentDraft.create.mock.calls[0][0];
    expect(data.versions.create.map((v: any) => v.qualityScore)).toEqual([
      null,
      null,
    ]);
  });

  it('refuses to save a draft with no posts', async () => {
    const { repository } = setup();
    await expect(
      repository.createDraftWithVersions({
        sourceType: 'CUSTOM',
        written: written([]),
      }),
    ).rejects.toThrow('at least one post');
  });
});

describe('ContentRepository.sourceTextFor', () => {
  const { repository } = setup();
  const textFor = (draft: unknown) => repository.sourceTextFor(draft as any);

  it('uses the notes saved with the draft', () => {
    expect(
      textFor({ sourceNotes: 'Notes', article: { title: 'T', rawText: 'R' } }),
    ).toBe('Notes');
  });

  it('falls back to the publisher text, never to the AI summary', () => {
    const analysis = { summary: 'Output rose 40%.' };
    expect(
      textFor({ article: { title: 'Title', rawText: 'Body', analysis } }),
    ).toBe('Title\n\nBody');
    expect(
      textFor({
        cluster: {
          synthesisText: 'Output rose 40%.',
          articles: [
            { title: 'One', rawText: 'First', analysis },
            { title: 'Two', rawText: null, analysis },
          ],
        },
      }),
    ).toBe('One\n\nFirst\n\nTwo');
  });

  it('is empty for old playbooks, which kept no source', () => {
    expect(textFor({ topic: { name: 'SMED' } })).toBe('');
  });
});

describe('ContentRepository.addVersion', () => {
  it('numbers the edit after the newest version and selects it', async () => {
    const { prisma, repository } = setup();

    await repository.addVersion(
      { id: 'draft-1', versions: [{ versionNumber: 3 }] } as any,
      {
        content: 'Edited',
        generatedBy: 'USER',
        quality: { issues: [], review: null },
      },
    );

    expect(prisma.contentVersion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        draftId: 'draft-1',
        versionNumber: 4,
        content: 'Edited',
        generatedBy: 'USER',
        qualityScore: null,
      }),
    });
    expect(prisma.contentDraft.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { currentVersion: 4, selectedVersionId: 'version-9' },
      }),
    );
  });
});
