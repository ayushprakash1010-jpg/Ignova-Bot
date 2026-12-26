/**
 * Database changes this version needs, run by PrismaService each time the API
 * starts: Render's free plan has no shell to run migrations from.
 *
 * They repeat the migrations from 20261225120000 on (a spec keeps the two the
 * same), so `prisma migrate deploy` can run before or after them. Each statement must be safe to run any number of times.
 */
export const SCHEMA_UPDATES: readonly string[] = [
  `ALTER TYPE "ScheduleStatus" ADD VALUE IF NOT EXISTS 'PUBLISHING' BEFORE 'PUBLISHED'`,

  `ALTER TABLE "scheduled_posts"
    ADD COLUMN IF NOT EXISTS "publish_started_at" TIMESTAMPTZ(6),
    ADD COLUMN IF NOT EXISTS "publish_confirmed" BOOLEAN`,

  `ALTER TABLE "content_drafts"
    ADD COLUMN IF NOT EXISTS "source_notes" TEXT,
    ADD COLUMN IF NOT EXISTS "cover_headline" VARCHAR(160)`,

  `ALTER TABLE "articles"
    ADD COLUMN IF NOT EXISTS "publisher" VARCHAR(255)`,

  `CREATE TABLE IF NOT EXISTS "job_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "job" VARCHAR(50) NOT NULL,
    "trigger" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(6),
    "error" TEXT,
    "result" JSONB,

    CONSTRAINT "job_runs_pkey" PRIMARY KEY ("id")
  )`,

  `CREATE INDEX IF NOT EXISTS "job_runs_job_started_at_idx"
    ON "job_runs" ("job", "started_at" DESC)`,

  `ALTER TABLE "sources"
    ALTER COLUMN "trust_score" SET DEFAULT 5,
    ALTER COLUMN "authority_score" SET DEFAULT 5,
    ALTER COLUMN "composite_score" SET DEFAULT 5`,

  `UPDATE "sources"
    SET "trust_score" = 5, "authority_score" = 5, "composite_score" = 5
    WHERE "trust_score" = 0.5 AND "authority_score" = 0.5`,

  `UPDATE "brand_voices"
    SET "guidelines" = array_replace(
      "guidelines",
      'Keep LinkedIn posts crisp and mobile-first: short 1-2 line paragraphs, sharp opening hook under 210 characters, and an actionable closing question.',
      'Keep LinkedIn posts crisp and mobile-first: one or two short sentences per paragraph and a specific opening line.'
    )
    WHERE 'Keep LinkedIn posts crisp and mobile-first: short 1-2 line paragraphs, sharp opening hook under 210 characters, and an actionable closing question.' = ANY ("guidelines")`,

  `ALTER TABLE "content_drafts"
    ADD COLUMN IF NOT EXISTS "reject_reason" VARCHAR(30),
    ADD COLUMN IF NOT EXISTS "reject_note" VARCHAR(500),
    ADD COLUMN IF NOT EXISTS "rejected_at" TIMESTAMPTZ(6)`,
];

/** Fails when something the code reads or writes is still missing. */
export const SCHEMA_CHECK = `
  SELECT 'PUBLISHING'::"ScheduleStatus",
    post."publish_started_at", post."publish_confirmed",
    draft."source_notes", draft."cover_headline",
    draft."reject_reason", draft."reject_note", draft."rejected_at",
    article."publisher", run."id"
  FROM "scheduled_posts" post, "content_drafts" draft, "articles" article, "job_runs" run
  LIMIT 0`;
