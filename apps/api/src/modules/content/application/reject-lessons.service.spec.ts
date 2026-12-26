import { Logger } from '@nestjs/common';
import { RejectLessonsService } from './reject-lessons.service';

const rejected = (
  rejectReason: string,
  rejectNote: string | null = null,
  content = 'Plant leaders face many challenges.\n\nText.',
) => ({
  rejectReason,
  rejectNote,
  selectedVersionId: 'v1',
  versions: [{ id: 'v1', content }],
});

const lessonsFrom = (rows: unknown[]) =>
  new RejectLessonsService({
    contentDraft: { findMany: jest.fn().mockResolvedValue(rows) },
  } as any).forTopic('SIX_SIGMA');

describe('RejectLessonsService', () => {
  it('tells the writer the most frequent problem first', async () => {
    const lessons = await lessonsFrom([
      rejected('GENERIC'),
      rejected('WEAK_OPENING', 'Say which plant.'),
      rejected('WEAK_OPENING'),
    ]);

    expect(lessons.indexOf('opening was weak')).toBeLessThan(
      lessons.indexOf('sounded generic'),
    );
    expect(lessons).toContain('(2 drafts)');
    expect(lessons).toContain(
      'It opened with: "Plant leaders face many challenges."',
    );
    expect(lessons).toContain('The editor wrote: "Say which plant."');
  });

  it('asks only for reasons the writer can act on', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new RejectLessonsService({
      contentDraft: { findMany },
    } as any);

    await expect(service.forTopic('SIX_SIGMA')).resolves.toBe('');

    const { where } = findMany.mock.calls[0][0];
    expect(where.OR).toEqual([
      {
        rejectReason: {
          in: ['WEAK_OPENING', 'GENERIC', 'DOUBTFUL_FACTS', 'WRONG_TONE'],
        },
      },
      { rejectReason: 'OTHER', rejectNote: { not: null } },
    ]);
  });

  it('never stops a draft from being written', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const service = new RejectLessonsService({
      contentDraft: { findMany: jest.fn().mockRejectedValue(new Error('db')) },
    } as any);

    await expect(service.forTopic('SIX_SIGMA')).resolves.toBe('');
  });
});
