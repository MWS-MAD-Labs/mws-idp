-- CreateEnum
CREATE TYPE "idp_category" AS ENUM ('career', 'physical_health', 'spirituality', 'mental_health', 'community_involvement');

-- CreateEnum
CREATE TYPE "idp_audit_action" AS ENUM ('CREATE', 'UPDATE', 'DELETE');

-- CreateTable
CREATE TABLE "idp_entries" (
    "id" UUID NOT NULL,
    "central_organization_id" VARCHAR(191) NOT NULL,
    "central_person_id" VARCHAR(191) NOT NULL,
    "category" "idp_category" NOT NULL,
    "activity" TEXT NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idp_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idp_documents" (
    "id" UUID NOT NULL,
    "idp_entry_id" UUID NOT NULL,
    "storage_key" VARCHAR(512) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(127) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idp_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idp_audit_logs" (
    "id" UUID NOT NULL,
    "central_organization_id" VARCHAR(191) NOT NULL,
    "actor_person_id" VARCHAR(191) NOT NULL,
    "subject_person_id" VARCHAR(191) NOT NULL,
    "idp_entry_id" UUID NOT NULL,
    "action" "idp_audit_action" NOT NULL,
    "category" "idp_category" NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idp_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idp_entries_owner_created_at_idx" ON "idp_entries"("central_organization_id", "central_person_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idp_entries_category_idx" ON "idp_entries"("category");

-- CreateIndex
CREATE UNIQUE INDEX "idp_documents_idp_entry_id_key" ON "idp_documents"("idp_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "idp_documents_storage_key_key" ON "idp_documents"("storage_key");

-- CreateIndex
CREATE INDEX "idp_audit_logs_org_created_at_idx" ON "idp_audit_logs"("central_organization_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idp_audit_logs_subject_created_at_idx" ON "idp_audit_logs"("central_organization_id", "subject_person_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idp_audit_logs_entry_id_idx" ON "idp_audit_logs"("idp_entry_id");

-- AddForeignKey
ALTER TABLE "idp_documents" ADD CONSTRAINT "idp_documents_idp_entry_id_fkey" FOREIGN KEY ("idp_entry_id") REFERENCES "idp_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
