import { BadRequestException } from '@nestjs/common';
import { TrendGenerationProcessor } from './trend-generation.processor';

function setup({
  writing = 'true',
  type = 'TECHNOLOGY',
  existingDraft = null as { id: string } | null,
  draftsToday = 0,
  variants = [{}] as unknown[],
} = {}) {
  const prisma = {
    trend: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'trend-1',
        name: 'digital twin',
        type,
        trendArticles: [
          {
            article: {
              title: 'A twin for every press',
              topic: 'INDUSTRY_4_0',
              rawText: 'Text',
              source: { name: 'ET', url: 'https://et.example' },
            },
          },
        ],
      }),
      update: jest.fn(),
    },
    contentDraft: {
      count: jest.fn().mockResolvedValue(draftsToday),
      findFirst: jest.fn().mockResolvedValue(existingDraft),
    },
  };
  const settings = {
    get: jest.fn((key: string, fallback: string) =>
      Promise.resolve(
        key === 'feature.trend_auto_generation' ? writing : fallback,
      ),
    ),
  };
  const repository = {
    createDraftWithVersions: jest.fn().mockResolvedValue({ id: 'draft-1' }),
  };
  const writer = {
    write: jest
      .fn()
      .mockResolvedValue({ variants, skipReason: 'Too few facts.' }),
  };
  const processor = new TrendGenerationProcessor(
    prisma as any,
    settings as any,
    repository as any,
    writer as any,
    { emit: jest.fn() } as any,
  );
  return { processor, prisma, writer };
}

describe('TrendGenerationProcessor', () => {
  describe('the button', () => {
    it('answers with the new draft, and only then marks the trend', async () => {
      const { processor, prisma } = setup({ type: 'CATEGORY', draftsToday: 3 });

      await expect(processor.writeOnRequest('trend-1')).resolves.toEqual({
        draftId: 'draft-1',
      });
      expect(prisma.trend.update).toHaveBeenCalledWith({
        where: { id: 'trend-1' },
        data: { status: 'PROCESSED' },
      });
    });

    it('says why there is no post, and leaves the trend as it was', async () => {
      const { processor, prisma } = setup({ variants: [] });

      await expect(processor.writeOnRequest('trend-1')).rejects.toThrow(
        'The writer made no post: Too few facts.',
      );
      expect(prisma.trend.update).not.toHaveBeenCalled();
    });

    it('opens the draft that is already there', async () => {
      const { processor, writer } = setup({ existingDraft: { id: 'draft-0' } });

      await expect(processor.writeOnRequest('trend-1')).resolves.toEqual({
        draftId: 'draft-0',
      });
      expect(writer.write).not.toHaveBeenCalled();
    });

    it('is refused while trend writing is off', async () => {
      const { processor, writer } = setup({ writing: 'false' });

      await expect(processor.writeOnRequest('trend-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(writer.write).not.toHaveBeenCalled();
    });
  });

  describe('a newly detected trend', () => {
    it.each([
      ['trend writing is off', { writing: 'false' }],
      ['it is about a place', { type: 'LOCATION' }],
      ['a trend was drafted today', { draftsToday: 1 }],
    ])('is not drafted when %s', async (_case, options) => {
      const { processor, writer } = setup(options);

      await processor.handleTrendDetected({ trendId: 'trend-1' });

      expect(writer.write).not.toHaveBeenCalled();
    });

    it('is drafted otherwise', async () => {
      const { processor, writer } = setup();

      await processor.handleTrendDetected({ trendId: 'trend-1' });

      expect(writer.write).toHaveBeenCalledTimes(1);
    });
  });
});
