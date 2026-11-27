-- Expand the IDP audit trail so it can also hold application-level events.
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'LOGIN';
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'VIEW_STAFF_ACTIVITIES';

ALTER TABLE "idp_audit_logs"
  ALTER COLUMN "idp_entry_id" DROP NOT NULL,
  ALTER COLUMN "category" DROP NOT NULL,
  ALTER COLUMN "duration_minutes" DROP NOT NULL,
  ADD COLUMN "event_key" VARCHAR(255),
  ADD COLUMN "metadata" JSONB;

CREATE UNIQUE INDEX "idp_audit_logs_event_key_key"
  ON "idp_audit_logs"("event_key");
