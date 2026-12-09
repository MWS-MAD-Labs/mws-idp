-- Record every Staff/Mentoring Analytics download (PDF or XLSX) in System Logs.
ALTER TYPE "idp_audit_action" ADD VALUE IF NOT EXISTS 'EXPORT_ANALYTICS';
