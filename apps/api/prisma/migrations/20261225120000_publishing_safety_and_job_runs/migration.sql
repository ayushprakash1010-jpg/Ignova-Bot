-- The API runs these same statements when it starts (schema-updates.ts), because
-- Render's free plan has no shell to run migrations from. A spec keeps the two
-- lists the same. Each statement can run any number of times, and code from
-- before this migration keeps working after it.

-- A post that a publisher run has claimed and is sending right now.
ALTER TYPE "ScheduleStatus" ADD VALUE IF NOT EXISTS 'PUBLISHING' BEFORE 'PUBLISHED';

ALTER TABLE "scheduled_posts"
  ADD COLUMN IF NOT EXISTS "publish_started_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "publish_confirmed" BOOLEAN;

ALTER TABLE "content_drafts"
  ADD COLUMN IF NOT EXISTS "source_notes" TEXT,
  ADD COLUMN IF NOT EXISTS "cover_headline" VARCHAR(160);

ALTER TABLE "articles"
  ADD COLUMN IF NOT EXISTS "publisher" VARCHAR(255);

CREATE TABLE IF NOT EXISTS "job_runs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "job" VARCHAR(50) NOT NULL,
  "trigger" VARCHAR(20) NOT NULL,
  "status" VARCHAR(20) NOT NULL,
  "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finished_at" TIMESTAMPTZ(6),
  "error" TEXT,
  "result" JSONB,

  CONSTRAINT "job_runs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "job_runs_job_started_at_idx"
  ON "job_runs" ("job", "started_at" DESC);

-- Source scores run from 0 to 10. The old defaults (0.5 and 0.6) were shown as
-- "0.5/10", so a source nobody had rated looked like a bad one.
ALTER TABLE "sources"
  ALTER COLUMN "trust_score" SET DEFAULT 5,
  ALTER COLUMN "authority_score" SET DEFAULT 5,
  ALTER COLUMN "composite_score" SET DEFAULT 5;

UPDATE "sources"
  SET "trust_score" = 5, "authority_score" = 5, "composite_score" = 5
  WHERE "trust_score" = 0.5 AND "authority_score" = 0.5;

-- The seeded brand voice asked for a closing question in every post, which made
-- the posts sound alike. Only that exact sentence is replaced.
UPDATE "brand_voices"
  SET "guidelines" = array_replace(
    "guidelines",
    'Keep LinkedIn posts crisp and mobile-first: short 1-2 line paragraphs, sharp opening hook under 210 characters, and an actionable closing question.',
    'Keep LinkedIn posts crisp and mobile-first: one or two short sentences per paragraph and a specific opening line.'
  )
  WHERE 'Keep LinkedIn posts crisp and mobile-first: short 1-2 line paragraphs, sharp opening hook under 210 characters, and an actionable closing question.' = ANY ("guidelines");
