import { Logger } from '@nestjs/common';
import { StyleExamplesService } from './style-examples.service';
import { HOUSE_STYLE_EXAMPLES } from '../../prompts/templates/writer/house-style-examples';

const houseExampleFor = (topic: string) =>
  HOUSE_STYLE_EXAMPLES.find((e) => e.topics.includes(topic as any))!.content;

const editedPost = (opening: string) =>
  `${opening}\n\n${'Plant leaders fix the process before they add sensors. '.repeat(10)}\n\nFollow IGNOVA CONSULTING for more playbooks.\n\n#LeanManufacturing #OEE #SMED`;

describe('StyleExamplesService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('prefers hand-edited published posts on the same topic, then fills with house examples', async () => {
    const prisma = {
      contentDraft: {
        findMany: jest.fn().mockResolvedValue([
          { topicKey: 'SIX_SIGMA', selectedVersionId: 'v-six-sigma' },
          { topicKey: 'LEAN_MANUFACTURING', selectedVersionId: 'v-lean' },
          { topicKey: 'LEAN_MANUFACTURING', selectedVersionId: 'v-ai-only' },
        ]),
      },
      contentVersion: {
        // Only versions written by an editor (generatedBy USER) come back.
        findMany: jest.fn().mockResolvedValue([
          { id: 'v-six-sigma', content: editedPost('Six Sigma post') },
          { id: 'v-lean', content: editedPost('Lean post') },
        ]),
      },
    };

    const examples = await new StyleExamplesService(prisma as any).getExamples(
      'LEAN_MANUFACTURING',
      3,
    );

    expect(examples).toHaveLength(3);
    expect(examples[0]).toMatch(/^Lean post/);
    expect(examples[1]).toMatch(/^Six Sigma post/);
    expect(examples[2]).toBe(houseExampleFor('LEAN_MANUFACTURING'));
    expect(examples[0]).not.toContain('Follow IGNOVA');
    expect(prisma.contentVersion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ generatedBy: 'USER' }),
      }),
    );
  });

  it('skips edited posts that are too short to show the house style', async () => {
    const prisma = {
      contentDraft: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { topicKey: 'SIX_SIGMA', selectedVersionId: 'v-short' },
          ]),
      },
      contentVersion: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'v-short', content: 'Too short.' }]),
      },
    };

    const examples = await new StyleExamplesService(prisma as any).getExamples(
      'SIX_SIGMA',
      1,
    );

    expect(examples).toEqual([houseExampleFor('SIX_SIGMA')]);
  });

  it('falls back to house examples when the database is unavailable', async () => {
    const prisma = {
      contentDraft: {
        findMany: jest.fn().mockRejectedValue(new Error('db down')),
      },
      contentVersion: { findMany: jest.fn() },
    };

    const examples = await new StyleExamplesService(prisma as any).getExamples(
      'SIX_SIGMA',
      2,
    );

    expect(examples).toHaveLength(2);
    expect(examples[0]).toBe(houseExampleFor('SIX_SIGMA'));
    expect(prisma.contentVersion.findMany).not.toHaveBeenCalled();
  });
});
