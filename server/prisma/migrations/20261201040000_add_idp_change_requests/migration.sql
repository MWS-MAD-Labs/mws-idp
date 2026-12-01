-- Store the Central academic-year lookup selected for each IDP entry. These
-- columns remain nullable so existing production records can be preserved;
-- all new submissions are validated as required by the API.
ALTER TABLE "idp_entries"
  ADD COLUMN "academic_year_id" VARCHAR(191),
  ADD COLUMN "academic_year_name" VARCHAR(100);

CREATE TYPE "idp_change_request_type" AS ENUM ('EDIT', 'DELETE');
CREATE TYPE "idp_change_request_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'REQUEST_EDIT';
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'REQUEST_DELETE';
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'APPROVE_EDIT';
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'APPROVE_DELETE';
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'REJECT_EDIT';
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'REJECT_DELETE';
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'EXPIRE_EDIT';
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'EXPIRE_DELETE';

CREATE TABLE "idp_change_requests" (
  "id" UUID NOT NULL,
  "idp_entry_id" UUID NOT NULL,
  "central_organization_id" VARCHAR(191) NOT NULL,
  "requester_person_id" VARCHAR(191) NOT NULL,
  "requester_name" VARCHAR(255) NOT NULL,
  "requester_email" VARCHAR(320) NOT NULL,
  "requester_unit_id" VARCHAR(191) NOT NULL,
  "type" "idp_change_request_type" NOT NULL,
  "status" "idp_change_request_status" NOT NULL DEFAULT 'PENDING',
  "proposed_category" "idp_category",
  "proposed_academic_year_id" VARCHAR(191),
  "proposed_academic_year_name" VARCHAR(100),
  "proposed_activity" TEXT,
  "proposed_duration_minutes" INTEGER,
  "reviewed_by_person_id" VARCHAR(191),
  "review_note" TEXT,
  "reviewed_at" TIMESTAMPTZ(3),
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "idp_change_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idp_change_requests_owner_created_at_idx"
  ON "idp_change_requests"("central_organization_id", "requester_person_id", "created_at" DESC);
CREATE INDEX "idp_change_requests_review_queue_idx"
  ON "idp_change_requests"("central_organization_id", "requester_unit_id", "status", "created_at" DESC);
CREATE INDEX "idp_change_requests_entry_created_at_idx"
  ON "idp_change_requests"("idp_entry_id", "created_at" DESC);
CREATE INDEX "idp_change_requests_status_expires_at_idx"
  ON "idp_change_requests"("status", "expires_at");

-- A record may only have one active change request at a time. A new request
-- can be submitted after the previous one is approved, rejected, or expired.
CREATE UNIQUE INDEX "idp_change_requests_one_pending_per_entry_idx"
  ON "idp_change_requests"("idp_entry_id") WHERE "status" = 'PENDING';

ALTER TABLE "idp_change_requests"
  ADD CONSTRAINT "idp_change_requests_idp_entry_id_fkey"
  FOREIGN KEY ("idp_entry_id") REFERENCES "idp_entries"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
