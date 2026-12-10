ALTER TYPE "mentoring_checkin_status" ADD VALUE IF NOT EXISTS 'RESCHEDULE';
ALTER TYPE "mentoring_checkin_status" ADD VALUE IF NOT EXISTS 'NOT_ATTENDANCE';
ALTER TYPE "mentoring_checkin_status" ADD VALUE IF NOT EXISTS 'CANCELLED';
ALTER TYPE "mentoring_checkin_status" ADD VALUE IF NOT EXISTS 'NOT_YET';
ALTER TYPE "mentoring_checkin_status" ADD VALUE IF NOT EXISTS 'NA';
ALTER TABLE "mentoring_checkins" ALTER COLUMN "comment" DROP NOT NULL;
