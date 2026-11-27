-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "idp_audit_action" ADD VALUE 'UPLOAD_DOCUMENT';
ALTER TYPE "idp_audit_action" ADD VALUE 'DELETE_DOCUMENT';
ALTER TYPE "idp_audit_action" ADD VALUE 'DOWNLOAD_DOCUMENT';

-- DropIndex
DROP INDEX "idp_documents_idp_entry_id_key";

-- CreateIndex
CREATE INDEX "idp_documents_entry_uploaded_at_idx" ON "idp_documents"("idp_entry_id", "uploaded_at");
