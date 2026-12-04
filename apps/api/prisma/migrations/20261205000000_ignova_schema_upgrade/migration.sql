-- Ignova Bot Schema Upgrade: 6-topic enum, draft selection tracking, quality scoring, carousel PDFs, and playbook matrix

-- 1. Replace ArticleTopic enum cleanly
ALTER TABLE "articles" ALTER COLUMN "topic" TYPE TEXT;
DROP TYPE IF EXISTS "ArticleTopic";
CREATE TYPE "ArticleTopic" AS ENUM (
  'MANUFACTURING_IN_INDIA',
  'INDUSTRY_4_0',
  'BUILDING_LEADERS',
  'LEAN_MANUFACTURING',
  'SIX_SIGMA',
  'IOT_IMPLEMENTATION'
);
ALTER TABLE "articles"
  ALTER COLUMN "topic" TYPE "ArticleTopic"
  USING (
    CASE
      WHEN "topic" IN ('MANUFACTURING_IN_INDIA', 'INDUSTRY_4_0', 'BUILDING_LEADERS', 'LEAN_MANUFACTURING', 'SIX_SIGMA', 'IOT_IMPLEMENTATION')
      THEN "topic"::"ArticleTopic"
      ELSE NULL
    END
  );

-- 2. Extend article_analyses
ALTER TABLE "article_analyses"
  ADD COLUMN IF NOT EXISTS "infographic_json" JSONB;

-- 3. Extend content_drafts
ALTER TABLE "content_drafts"
  ADD COLUMN IF NOT EXISTS "selected_version_id" UUID,
  ADD COLUMN IF NOT EXISTS "source_type" VARCHAR(30) NOT NULL DEFAULT 'ARTICLE',
  ADD COLUMN IF NOT EXISTS "topic_key" "ArticleTopic",
  ADD COLUMN IF NOT EXISTS "carousel_pdf_url" TEXT;

CREATE INDEX IF NOT EXISTS "content_drafts_topic_key_idx" ON "content_drafts"("topic_key");

-- 4. Extend content_versions
ALTER TABLE "content_versions"
  ADD COLUMN IF NOT EXISTS "quality_score" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "score_breakdown" JSONB;

-- 5. Extend scheduled_posts
ALTER TABLE "scheduled_posts"
  ADD COLUMN IF NOT EXISTS "media_type" VARCHAR(30);

-- 6. Create playbook_subtopics table
CREATE TABLE IF NOT EXISTS "playbook_subtopics" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "topic" "ArticleTopic" NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "angle" TEXT NOT NULL,
  "target_audience" VARCHAR(255),
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "usage_count" INTEGER NOT NULL DEFAULT 0,
  "last_generated_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "playbook_subtopics_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "playbook_subtopics_topic_title_key" ON "playbook_subtopics"("topic", "title");
CREATE INDEX IF NOT EXISTS "playbook_subtopics_topic_is_active_last_generated_at_idx" ON "playbook_subtopics"("topic", "is_active", "last_generated_at");
