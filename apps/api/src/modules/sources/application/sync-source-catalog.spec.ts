import { RETIRED_SOURCES, SOURCE_CATALOG } from '../domain/source-catalog';
import { syncSourceCatalog } from './sync-source-catalog';

/** An in-memory `sources` table. */
function sourceTable(rows: any[]) {
  let nextId = 1;
  return {
    rows,
    findMany: () => Promise.resolve(rows.map((row) => ({ ...row }))),
    create: ({ data }: any) => {
      rows.push({ id: `new-${nextId++}`, status: 'ACTIVE', ...data });
      return Promise.resolve(rows.at(-1));
    },
    update: ({ where, data }: any) =>
      Promise.resolve(
        Object.assign(
          rows.find((row) => row.id === where.id),
          data,
        ),
      ),
  };
}

describe('syncSourceCatalog', () => {
  const [moved] = SOURCE_CATALOG;
  const [retired] = RETIRED_SOURCES;
  const sync = (table: ReturnType<typeof sourceTable>) =>
    syncSourceCatalog({ source: table } as any);
  const byId = (table: ReturnType<typeof sourceTable>, id: string) =>
    table.rows.find((row) => row.id === id);

  const seededEarlier = () =>
    sourceTable([
      {
        ...moved,
        id: 'moved',
        url: 'https://old.example/feed',
        type: 'RSS',
        status: 'PAUSED',
        crawlFrequency: 'WEEKLY',
        trustScore: 0.5,
        errorCount: 4,
        lastError: 'Nothing at this address',
      },
      { id: 'retired', ...retired, status: 'ACTIVE', config: { note: 'x' } },
      { id: 'own', name: 'My feed', url: 'https://mine.example/feed' },
    ]);

  it('adds missing feeds, corrects existing ones and pauses retired ones', async () => {
    const table = seededEarlier();
    const { changes, movedIds } = await sync(table);

    expect(changes.added).toHaveLength(SOURCE_CATALOG.length - 1);
    expect(changes.updated).toEqual([moved.name]);
    expect(changes.paused).toEqual([retired.name]);
    expect(movedIds).toEqual([]); // it is paused
    expect(byId(table, 'moved')).toMatchObject({
      url: moved.url,
      trustScore: moved.trustScore,
      errorCount: 0,
      lastError: null,
    });
    expect(byId(table, 'retired')).toMatchObject({
      status: 'PAUSED',
      config: { note: 'x', retiredReason: retired.reason },
    });
  });

  it("keeps an admin's own choices", async () => {
    const table = seededEarlier();
    await sync(table);

    expect(byId(table, 'moved')).toMatchObject({
      status: 'PAUSED',
      crawlFrequency: 'WEEKLY',
    });
    expect(byId(table, 'own')).toEqual({
      id: 'own',
      name: 'My feed',
      url: 'https://mine.example/feed',
    });

    byId(table, 'retired').status = 'ACTIVE'; // switched back on by hand
    await sync(table);
    expect(byId(table, 'retired').status).toBe('ACTIVE');
  });

  it('changes nothing the second time', async () => {
    const table = seededEarlier();
    await sync(table);

    await expect(sync(table)).resolves.toEqual({
      changes: { added: [], updated: [], paused: [] },
      movedIds: [],
    });
  });

  it('names the active sources with a new address, not other changes', async () => {
    const row = { type: 'RSS', status: 'ACTIVE' };
    const [first, second] = SOURCE_CATALOG;
    const table = sourceTable([
      { ...first, ...row, id: 'moved', url: 'https://old.example/feed' },
      { ...second, ...row, id: 'rescored', trustScore: 1 },
    ]);

    expect((await sync(table)).movedIds).toEqual(['moved']);
  });
});
