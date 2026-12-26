import { Logger } from '@nestjs/common';
import { buildCoverUrl } from '../../../common/utils/cover-url';
import { HtmlCodeCleanupService } from './html-code-cleanup.service';

const WEB = 'https://ignova-bot.vercel.app';

describe('HtmlCodeCleanupService', () => {
  let articles: any[];
  let drafts: any[];
  let prisma: any;
  let service: HtmlCodeCleanupService;

  const table = (rows: any[]) => ({
    update: jest.fn(({ where, data }: any) =>
      Promise.resolve(
        Object.assign(
          rows.find((row) => row.id === where.id),
          data,
        ),
      ),
    ),
    findMany: () => Promise.resolve(rows.map((row) => ({ ...row }))),
  });
  const headline = (url: string) => new URL(url).searchParams.get('title');

  beforeEach(() => {
    for (const level of ['log', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }
    const title = 'India&#039;s new plant';
    articles = [
      {
        id: 'a1',
        title,
        publisher: 'Tool &amp; Die',
        rawText: title,
        imageUrl: buildCoverUrl(WEB, { title, topic: 'SIX_SIGMA' }),
      },
      {
        id: 'a2',
        title: 'P&L; and the plant',
        publisher: null,
        rawText: null,
        imageUrl: 'https://img.example/1.jpg?a=1&b=2',
      },
    ];
    drafts = [
      {
        id: 'd1',
        customImageUrl: buildCoverUrl(WEB, { title, seed: 7 }),
      },
      {
        id: 'd2',
        customImageUrl: buildCoverUrl(WEB, { title: 'Scrap; and why' }),
      },
    ];
    prisma = {
      $queryRaw: () => table(articles).findMany(),
      article: table(articles),
      contentDraft: table(drafts),
    };
    service = new HtmlCodeCleanupService(prisma);
  });
  afterEach(() => jest.restoreAllMocks());

  it('corrects titles, publishers and the covers made from them', async () => {
    await service.onApplicationBootstrap();

    expect(articles[0]).toMatchObject({
      title: "India's new plant",
      publisher: 'Tool & Die',
      rawText: "India's new plant",
    });
    expect(headline(articles[0].imageUrl)).toBe("India's new plant");
    expect(articles[0].imageUrl).toContain('topic=SIX_SIGMA');
    expect(headline(drafts[0].customImageUrl)).toBe("India's new plant");
    expect(drafts[0].customImageUrl).toContain('seed=7');
  });

  it('writes nothing when there is nothing to correct', async () => {
    await service.onApplicationBootstrap();
    prisma.article.update.mockClear();
    prisma.contentDraft.update.mockClear();
    await service.onApplicationBootstrap();

    expect(prisma.article.update).not.toHaveBeenCalled();
    expect(prisma.contentDraft.update).not.toHaveBeenCalled();
    expect(articles[1].title).toBe('P&L; and the plant');
  });

  it('does not keep the API from starting', async () => {
    prisma.$queryRaw = () => Promise.reject(new Error('timeout'));
    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
  });
});
