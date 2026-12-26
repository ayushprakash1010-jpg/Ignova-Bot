import { readFileSync } from 'fs';
import { join } from 'path';
import { SCHEMA_UPDATES } from './schema-updates';

const MIGRATION = join(
  __dirname,
  '../../../prisma/migrations/20261225120000_publishing_safety_and_job_runs/migration.sql',
);

const oneLine = (sql: string) => sql.replace(/\s+/g, ' ').trim();

describe('SCHEMA_UPDATES', () => {
  it('runs the same statements as the migration, in the same order', () => {
    const statements = readFileSync(MIGRATION, 'utf8')
      .replace(/^--.*$/gm, '')
      .split(';')
      .map(oneLine)
      .filter(Boolean);

    expect(SCHEMA_UPDATES.map(oneLine)).toEqual(statements);
  });
});
