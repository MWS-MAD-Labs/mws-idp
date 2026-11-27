-- Extend document audit coverage.
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'UPLOAD_DOCUMENT';
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'DELETE_DOCUMENT';
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'DOWNLOAD_DOCUMENT';

-- One IDP entry may contain up to five documents; the limit is enforced by
-- the document service so uploads can remain transactional with object storage.
DROP INDEX IF EXISTS "idp_documents_idp_entry_id_key";
CREATE INDEX IF NOT EXISTS "idp_documents_entry_uploaded_at_idx"
  ON "idp_documents"("idp_entry_id", "uploaded_at");
