import { Prisma, PrismaClient, Source } from '@prisma/client';
import {
  CatalogSource,
  RETIRED_SOURCES,
  SOURCE_CATALOG,
} from '../domain/source-catalog';

/** Names of the sources each step touched. */
export interface CatalogSyncResult {
  added: string[];
  updated: string[];
  paused: string[];
}

/** The columns the catalogue decides. Status and crawl frequency are the admin's. */
function catalogColumns({
  name,
  url,
  category,
  tags,
  trustScore,
}: CatalogSource) {
  return {
    name,
    url,
    category,
    tags,
    trustScore,
    authorityScore: trustScore,
    compositeScore: trustScore,
  } satisfies Prisma.SourceUpdateInput;
}

function differs(row: Source, columns: ReturnType<typeof catalogColumns>) {
  return Object.entries(columns).some(
    ([key, value]) =>
      JSON.stringify(row[key as keyof Source]) !== JSON.stringify(value),
  );
}

function configOf(row: Source): Prisma.JsonObject {
  return row.config && typeof row.config === 'object'
    ? (row.config as Prisma.JsonObject)
    : {};
}

/**
 * Applies the source catalogue to the database, and changes nothing when run
 * again.
 *
 * - Adds missing feeds, and updates the address, topics and scores of the ones
 *   that are there.
 * - Pauses retired feeds. Their articles stay.
 * - Leaves alone what a person decided: sources they added, a paused or deleted
 *   source, and a retired feed they switched back on.
 */
export async function syncSourceCatalog(
  prisma: Pick<PrismaClient, 'source'>,
): Promise<CatalogSyncResult> {
  const result: CatalogSyncResult = { added: [], updated: [], paused: [] };
  const rows = await prisma.source.findMany();
  const find = ({ name, url }: { name: string; url: string }) =>
    rows.find((row) => row.url === url) ??
    rows.find((row) => row.name === name);

  for (const entry of SOURCE_CATALOG) {
    const columns = catalogColumns(entry);
    const row = find(entry);
    if (!row) {
      await prisma.source.create({ data: { ...columns, type: 'RSS' } });
      result.added.push(entry.name);
    } else if (differs(row, columns)) {
      await prisma.source.update({
        where: { id: row.id },
        data: {
          ...columns,
          // Past failures were about the old address.
          ...(row.url === entry.url ? {} : { errorCount: 0, lastError: null }),
        },
      });
      result.updated.push(entry.name);
    }
  }

  for (const retired of RETIRED_SOURCES) {
    const row = find(retired);
    // Paused once only, so switching it back on sticks.
    if (!row || configOf(row).retiredReason) continue;
    await prisma.source.update({
      where: { id: row.id },
      data: {
        ...(row.status === 'ACTIVE' ? { status: 'PAUSED' as const } : {}),
        config: { ...configOf(row), retiredReason: retired.reason },
      },
    });
    if (row.status === 'ACTIVE') result.paused.push(row.name);
  }

  return result;
}
