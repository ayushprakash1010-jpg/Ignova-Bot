import { ArticleRepository } from './article.repository';

describe('ArticleRepository.search', () => {
  it('returns whole articles with their source, best match first', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'b' }, { id: 'a' }]),
      article: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'a', rawText: 'A', source: { name: 'ET' } },
          { id: 'b', rawText: 'B', source: { name: 'LEI' } },
        ]),
      },
    };

    const found = await new ArticleRepository(prisma as any).search('kaizen');

    expect(found.map(({ id }) => id)).toEqual(['b', 'a']);
    expect(found[0]).toMatchObject({ rawText: 'B', source: { name: 'LEI' } });
  });
});
