-- Why an editor turned a draft down, so the writer and the daily summary can
-- use it. The API runs the same statement when it starts (schema-updates.ts).

ALTER TABLE "content_drafts"
  ADD COLUMN IF NOT EXISTS "reject_reason" VARCHAR(30),
  ADD COLUMN IF NOT EXISTS "reject_note" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "rejected_at" TIMESTAMPTZ(6);
