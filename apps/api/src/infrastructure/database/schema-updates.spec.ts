import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { SCHEMA_UPDATES } from './schema-updates';

const MIGRATIONS = join(__dirname, '../../../prisma/migrations');
/** Older migrations were run by hand before the API brought its own along. */
const FIRST = '20261225120000';

const oneLine = (sql: string) => sql.replace(/\s+/g, ' ').trim();

describe('SCHEMA_UPDATES', () => {
  it('runs the same statements as the migrations, in the same order', () => {
    const statements = readdirSync(MIGRATIONS)
      .filter((name) => /^\d{14}_/.test(name) && name >= FIRST)
      .sort()
      .map((name) =>
        readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8'),
      )
      .join('\n')
      .replace(/^--.*$/gm, '')
      .split(';')
      .map(oneLine)
      .filter(Boolean);

    expect(SCHEMA_UPDATES.map(oneLine)).toEqual(statements);
  });
});
