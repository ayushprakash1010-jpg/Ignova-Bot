import { Logger } from '@nestjs/common';
import { ArticleTopic } from '@prisma/client';
import { OriginalContentCron } from './original-content.cron';
import { NoEvidenceError } from './playbook-research.service';
import { PLAYBOOK_CATALOG } from '../domain/playbook-catalog';

type FindFirstArgs = {
  where: { topic?: ArticleTopic | { in: ArticleTopic[] } };
};

const NOW = new Date('2026-12-25T03:30:00.000Z'); // 9:00 am in India

const NOTES =
  '"The plant cut changeover to 9 minutes."\nPublisher: The Hindu, Nov 2026.';

const subtopicFor = (topic: ArticleTopic) => ({
  id: `sub-${topic}`,
  topic,
  title: `${topic} playbook`,
  angle: 'An angle',
  targetAudience: 'Plant Heads',
  isActive: true,
  usageCount: 0,
  lastGeneratedAt: null,
});

/** One subtopic per pillar, none for the final "reuse something" query. */
const oneSubtopicPerPillar = ({ where }: FindFirstArgs) =>
  Promise.resolve(
    typeof where.topic === 'string' ? subtopicFor(where.topic) : null,
  );

describe('OriginalContentCron', () => {
  let prisma: any;
  let playbookResearch: { research: jest.Mock };
  let draftWriter: { write: jest.Mock };
  let contentRepository: { createDraftWithVersions: jest.Mock };
  let settings: Record<string, string>;
  let config: Record<string, string>;
  let jobRuns: { run: jest.Mock };
  let cron: OriginalContentCron;

  /** Drafts per pillar in the last week; pillars left out have none. */
  const recentDrafts = (counts: Partial<Record<ArticleTopic, number>>) => {
    prisma.contentDraft.groupBy.mockImplementation(({ _count }: any) =>
      Promise.resolve(
        Object.entries(counts).map(([topicKey, count]) =>
          _count
            ? { topicKey, _count: { _all: count } }
            : { topicKey, _max: { createdAt: NOW } },
        ),
      ),
    );
  };

  beforeEach(() => {
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }
    prisma = {
      playbookSubtopic: {
        // Every pillar already has rows, so nothing is added by default.
        groupBy: jest.fn().mockResolvedValue(
          Object.values(ArticleTopic).map((topic) => ({
            topic,
            _count: { _all: 12 },
          })),
        ),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        findFirst: jest.fn().mockImplementation(oneSubtopicPerPillar),
        update: jest.fn().mockResolvedValue({}),
      },
      contentDraft: {
        groupBy: jest.fn().mockResolvedValue([]),
        findMany: jest.fn().mockResolvedValue([]),
      },
      contentTopic: {
        upsert: jest.fn(({ create }) => Promise.resolve({ id: create.id })),
      },
    };
    playbookResearch = { research: jest.fn().mockResolvedValue(NOTES) };
    draftWriter = {
      write: jest.fn(({ topicKey }) =>
        Promise.resolve({
          topicKey,
          variants: [{ archetype: 'Executive Brief', content: 'Post' }],
        }),
      ),
    };
    contentRepository = {
      createDraftWithVersions: jest.fn().mockResolvedValue({ id: 'draft-1' }),
    };
    settings = {};
    config = {};
    jobRuns = { run: jest.fn() };

    cron = new OriginalContentCron(
      prisma,
      playbookResearch as any,
      draftWriter as any,
      contentRepository as any,
      { get: (key: string) => config[key] } as any,
      {
        get: (key: string, fallback: string) =>
          Promise.resolve(settings[key] ?? fallback),
      } as any,
      jobRuns as any,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('writes two a day, for the pillars with the fewest recent drafts', async () => {
    recentDrafts({
      MANUFACTURING_IN_INDIA: 20,
      INDUSTRY_4_0: 9,
      IOT_IMPLEMENTATION: 6,
      BUILDING_LEADERS: 4,
      LEAN_MANUFACTURING: 1,
    });

    const result = await cron.generateDailyPlaybooks(NOW);

    expect(result).toEqual({
      generated: 2,
      topics: ['SIX_SIGMA', 'LEAN_MANUFACTURING'],
      errors: [],
    });
    expect(contentRepository.createDraftWithVersions).toHaveBeenCalledWith({
      topicId: 'sub-SIX_SIGMA',
      sourceType: 'PLAYBOOK',
      written: expect.objectContaining({ topicKey: 'SIX_SIGMA' }),
    });
    expect(prisma.playbookSubtopic.update).toHaveBeenCalledWith({
      where: { id: 'sub-SIX_SIGMA' },
      data: { usageCount: { increment: 1 }, lastGeneratedAt: expect.any(Date) },
    });
  });

  it('only tops up what is missing today, for other pillars', async () => {
    prisma.contentDraft.findMany.mockResolvedValue([
      { topicKey: 'MANUFACTURING_IN_INDIA' },
    ]);

    const result = await cron.generateDailyPlaybooks(NOW);

    expect(result.generated).toBe(1);
    expect(result.topics).not.toContain('MANUFACTURING_IN_INDIA');
    // Counted from midnight in India, not midnight UTC.
    expect(prisma.contentDraft.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          sourceType: 'PLAYBOOK',
          createdAt: { gte: new Date('2026-12-24T18:30:00.000Z') },
        },
      }),
    );
  });

  it('writes nothing more once the daily number is reached', async () => {
    settings['config.playbooks_per_day'] = '1';
    prisma.contentDraft.findMany.mockResolvedValue([{ topicKey: 'SIX_SIGMA' }]);

    await expect(cron.generateDailyPlaybooks(NOW)).resolves.toMatchObject({
      generated: 0,
    });
    expect(playbookResearch.research).not.toHaveBeenCalled();
  });

  it('writes only from the research and checks numbers against it', async () => {
    settings['config.playbooks_per_day'] = '1';

    await cron.generateDailyPlaybooks(NOW);

    expect(draftWriter.write).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceKind: 'playbook',
        material: expect.objectContaining({
          groundedResearch: NOTES,
          originalText: NOTES,
        }),
      }),
    );
  });

  it('never writes a playbook when the research fails', async () => {
    playbookResearch.research.mockRejectedValue(
      new Error('Google News is unavailable'),
    );

    await expect(cron.generateDailyPlaybooks(NOW)).rejects.toThrow(
      /No playbook was written.*Google News is unavailable/,
    );
    expect(playbookResearch.research).toHaveBeenCalledTimes(3);
    expect(draftWriter.write).not.toHaveBeenCalled();
    expect(contentRepository.createDraftWithVersions).not.toHaveBeenCalled();
    // An outage says nothing about the subtopic, so it stays next in line.
    expect(prisma.playbookSubtopic.update).not.toHaveBeenCalled();
  });

  it('rests a subtopic with no evidence and tries another pillar', async () => {
    playbookResearch.research.mockRejectedValueOnce(
      new NoEvidenceError('Not enough evidence'),
    );

    const result = await cron.generateDailyPlaybooks(NOW);

    // The day got its two playbooks, so there is nothing to report.
    expect(result).toMatchObject({ generated: 2, errors: [] });
    const [rested] = playbookResearch.research.mock.calls[0];
    expect(result.topics).not.toContain(rested.topic);
    expect(prisma.playbookSubtopic.update).toHaveBeenCalledWith({
      where: { id: rested.id },
      data: { lastGeneratedAt: expect.any(Date) },
    });
  });

  it('reports missing evidence when it leaves the day short', async () => {
    playbookResearch.research
      .mockResolvedValueOnce(NOTES)
      .mockRejectedValue(new NoEvidenceError('Not enough evidence'));

    const result = await cron.generateDailyPlaybooks(NOW);

    expect(result.generated).toBe(1);
    expect(result.errors).toHaveLength(3);
    expect(result.errors[0]).toMatch(/Not enough evidence/);
  });

  it('skips pillars in cooldown, then reuses the longest unused subtopic', async () => {
    prisma.playbookSubtopic.findFirst.mockImplementation(
      ({ where }: FindFirstArgs) =>
        Promise.resolve(
          typeof where.topic === 'string'
            ? null
            : subtopicFor('LEAN_MANUFACTURING'),
        ),
    );

    const result = await cron.generateDailyPlaybooks(NOW);

    expect(result.topics).toEqual(['LEAN_MANUFACTURING']);
    const cooldown =
      prisma.playbookSubtopic.findFirst.mock.calls[0][0].where.OR[1];
    expect(cooldown).toEqual({
      lastGeneratedAt: { lte: new Date('2026-11-25T03:30:00.000Z') },
    });
  });

  it('adds catalog subtopics only for pillars that have none', async () => {
    prisma.playbookSubtopic.groupBy.mockResolvedValue(
      Object.values(ArticleTopic)
        .filter((topic) => topic !== 'IOT_IMPLEMENTATION')
        .map((topic) => ({ topic, _count: { _all: 12 } })),
    );

    await cron.generateDailyPlaybooks(NOW);

    const [{ data }] = prisma.playbookSubtopic.createMany.mock.calls[0];
    expect(data).toHaveLength(
      PLAYBOOK_CATALOG.filter((e) => e.topic === 'IOT_IMPLEMENTATION').length,
    );
    expect(data.every((row: any) => row.topic === 'IOT_IMPLEMENTATION')).toBe(
      true,
    );
    expect(data.every((row: any) => !('previousTitles' in row))).toBe(true);
  });

  it('fails loudly when there are no active subtopics', async () => {
    prisma.playbookSubtopic.findFirst.mockResolvedValue(null);

    await expect(cron.generateDailyPlaybooks(NOW)).rejects.toThrow(
      'No active playbook subtopics',
    );
  });

  it('runs on its own schedule only when no outside cron does', async () => {
    await cron.scheduledPlaybooks();
    expect(jobRuns.run).toHaveBeenCalledWith(
      'playbooks',
      'SCHEDULED',
      expect.any(Function),
    );

    jobRuns.run.mockClear();
    config.USE_EXTERNAL_CRON = 'true';
    await cron.scheduledPlaybooks();
    expect(jobRuns.run).not.toHaveBeenCalled();
  });
});
