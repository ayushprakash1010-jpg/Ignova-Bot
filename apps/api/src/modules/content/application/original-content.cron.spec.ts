import { Logger } from '@nestjs/common';
import { ArticleTopic } from '@prisma/client';
import { OriginalContentCron } from './original-content.cron';
import { PLAYBOOK_CATALOG } from '../domain/playbook-catalog';

type FindFirstArgs = { where: { topic?: ArticleTopic } };

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

/** A subtopic row for the pillar; null for the final query, which has no pillar. */
const subtopicFor = (topic?: ArticleTopic) =>
  topic
    ? {
        id: `sub-${topic}`,
        topic,
        title: `${topic} playbook`,
        angle: 'An angle',
        targetAudience: 'Plant Heads',
        isActive: true,
        usageCount: 0,
        lastGeneratedAt: null,
      }
    : null;

describe('OriginalContentCron', () => {
  let prisma: any;
  let llm: { generateGroundedResearch: jest.Mock };
  let draftWriter: { write: jest.Mock };
  let contentRepository: { createDraftWithVersions: jest.Mock };
  let cron: OriginalContentCron;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    prisma = {
      systemSetting: { findUnique: jest.fn().mockResolvedValue(null) },
      playbookSubtopic: {
        // Every pillar already has rows, so nothing is added by default.
        groupBy: jest.fn().mockResolvedValue(
          Object.values(ArticleTopic).map((topic) => ({
            topic,
            _count: { _all: 12 },
          })),
        ),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({}),
      },
      contentDraft: { groupBy: jest.fn().mockResolvedValue([]) },
      contentTopic: {
        upsert: jest.fn(({ create }) => Promise.resolve({ id: create.id })),
      },
    };
    llm = {
      generateGroundedResearch: jest.fn().mockResolvedValue('• A fact'),
    };
    draftWriter = {
      write: jest.fn(({ topicKey }) =>
        Promise.resolve({
          topicKey,
          promptKey: 'writer-x',
          promptVersion: 'v1',
          variants: [{ archetype: 'Executive Brief', content: 'Post' }],
          factText: 'facts',
        }),
      ),
    };
    contentRepository = {
      createDraftWithVersions: jest.fn().mockResolvedValue({ id: 'draft-1' }),
    };

    cron = new OriginalContentCron(
      prisma,
      llm as any,
      draftWriter as any,
      contentRepository as any,
      { get: jest.fn() } as any,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('writes for the pillar that has gone longest without a draft', async () => {
    prisma.contentDraft.groupBy.mockResolvedValue([
      { topicKey: 'MANUFACTURING_IN_INDIA', _max: { createdAt: daysAgo(1) } },
      { topicKey: 'INDUSTRY_4_0', _max: { createdAt: daysAgo(2) } },
      { topicKey: 'IOT_IMPLEMENTATION', _max: { createdAt: daysAgo(3) } },
      { topicKey: 'LEAN_MANUFACTURING', _max: { createdAt: daysAgo(4) } },
      { topicKey: 'BUILDING_LEADERS', _max: { createdAt: daysAgo(5) } },
      { topicKey: 'SIX_SIGMA', _max: { createdAt: daysAgo(30) } },
    ]);
    prisma.playbookSubtopic.findFirst.mockImplementation(
      ({ where }: FindFirstArgs) => Promise.resolve(subtopicFor(where.topic)),
    );

    const result = await cron.generateOriginalThoughtLeadership();

    expect(result).toEqual({
      generated: true,
      topic: 'SIX_SIGMA',
      subtopic: 'SIX_SIGMA playbook',
    });
    expect(prisma.contentDraft.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { notIn: ['REJECTED', 'ARCHIVED'] },
        }),
      }),
    );
    expect(prisma.playbookSubtopic.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [
          { lastGeneratedAt: { sort: 'asc', nulls: 'first' } },
          { usageCount: 'asc' },
        ],
      }),
    );
    expect(draftWriter.write).toHaveBeenCalledWith(
      expect.objectContaining({
        topicKey: 'SIX_SIGMA',
        sourceKind: 'playbook',
      }),
    );
    expect(prisma.playbookSubtopic.update).toHaveBeenCalledWith({
      where: { id: 'sub-SIX_SIGMA' },
      data: { usageCount: { increment: 1 }, lastGeneratedAt: expect.any(Date) },
    });
  });

  it('puts pillars with no drafts at all first', async () => {
    prisma.contentDraft.groupBy.mockResolvedValue(
      Object.values(ArticleTopic)
        .filter((topic) => topic !== 'IOT_IMPLEMENTATION')
        .map((topicKey) => ({ topicKey, _max: { createdAt: daysAgo(1) } })),
    );
    prisma.playbookSubtopic.findFirst.mockImplementation(
      ({ where }: FindFirstArgs) => Promise.resolve(subtopicFor(where.topic)),
    );

    const result = await cron.generateOriginalThoughtLeadership();

    expect(result.topic).toBe('IOT_IMPLEMENTATION');
  });

  it('moves to the next pillar when every subtopic of the first is in cooldown', async () => {
    prisma.contentDraft.groupBy.mockResolvedValue([
      { topicKey: 'MANUFACTURING_IN_INDIA', _max: { createdAt: daysAgo(1) } },
      { topicKey: 'INDUSTRY_4_0', _max: { createdAt: daysAgo(1) } },
      { topicKey: 'IOT_IMPLEMENTATION', _max: { createdAt: daysAgo(1) } },
      { topicKey: 'LEAN_MANUFACTURING', _max: { createdAt: daysAgo(1) } },
      { topicKey: 'BUILDING_LEADERS', _max: { createdAt: daysAgo(20) } },
      { topicKey: 'SIX_SIGMA', _max: { createdAt: daysAgo(30) } },
    ]);
    prisma.playbookSubtopic.findFirst.mockImplementation(
      ({ where }: FindFirstArgs) =>
        Promise.resolve(
          where.topic === 'SIX_SIGMA' ? null : subtopicFor(where.topic),
        ),
    );

    const result = await cron.generateOriginalThoughtLeadership();

    expect(result.topic).toBe('BUILDING_LEADERS');
  });

  it('reuses the least recently used subtopic when every pillar is in cooldown', async () => {
    const reused = subtopicFor('LEAN_MANUFACTURING');
    prisma.playbookSubtopic.findFirst.mockImplementation(
      ({ where }: FindFirstArgs) =>
        Promise.resolve(where.topic ? null : reused),
    );

    const result = await cron.generateOriginalThoughtLeadership();

    const calls = prisma.playbookSubtopic.findFirst.mock.calls;
    expect(calls).toHaveLength(Object.values(ArticleTopic).length + 1);
    expect(calls[calls.length - 1][0].where).toEqual({ isActive: true });
    expect(result.topic).toBe('LEAN_MANUFACTURING');
  });

  it('adds catalog subtopics only for pillars that have none', async () => {
    prisma.playbookSubtopic.groupBy.mockResolvedValue(
      ['LEAN_MANUFACTURING', 'SIX_SIGMA', 'BUILDING_LEADERS'].map((topic) => ({
        topic,
        _count: { _all: 12 },
      })),
    );
    prisma.playbookSubtopic.createMany.mockResolvedValue({ count: 36 });
    prisma.playbookSubtopic.findFirst.mockImplementation(
      ({ where }: FindFirstArgs) => Promise.resolve(subtopicFor(where.topic)),
    );

    await cron.generateOriginalThoughtLeadership();

    const { data, skipDuplicates } =
      prisma.playbookSubtopic.createMany.mock.calls[0][0];
    expect(skipDuplicates).toBe(true);
    expect(new Set(data.map((row: any) => row.topic))).toEqual(
      new Set(['MANUFACTURING_IN_INDIA', 'INDUSTRY_4_0', 'IOT_IMPLEMENTATION']),
    );
    expect(data).toHaveLength(
      PLAYBOOK_CATALOG.filter((e) =>
        [
          'MANUFACTURING_IN_INDIA',
          'INDUSTRY_4_0',
          'IOT_IMPLEMENTATION',
        ].includes(e.topic),
      ).length,
    );
    expect(data.every((row: any) => !('previousTitles' in row))).toBe(true);
  });

  it('adds nothing when every pillar already has subtopics', async () => {
    prisma.playbookSubtopic.findFirst.mockImplementation(
      ({ where }: FindFirstArgs) => Promise.resolve(subtopicFor(where.topic)),
    );

    await cron.generateOriginalThoughtLeadership();

    expect(prisma.playbookSubtopic.createMany).not.toHaveBeenCalled();
  });

  it('reports nothing generated when there are no active subtopics', async () => {
    const result = await cron.generateOriginalThoughtLeadership();

    expect(result).toEqual({ generated: false });
    expect(draftWriter.write).not.toHaveBeenCalled();
  });
});
