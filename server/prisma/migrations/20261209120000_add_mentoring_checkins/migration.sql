CREATE TYPE "mentoring_checkin_status" AS ENUM ('COMPLETED', 'UNABLE_TO_MEET');

CREATE TABLE "mentoring_checkins" (
  "id" UUID NOT NULL,
  "central_organization_id" VARCHAR(191) NOT NULL,
  "staff_person_id" VARCHAR(191) NOT NULL,
  "mentor_person_id" VARCHAR(191) NOT NULL,
  "month" DATE NOT NULL,
  "status" "mentoring_checkin_status" NOT NULL,
  "comment" TEXT NOT NULL,
  "session_date" DATE,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "mentoring_checkins_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mentoring_checkins_org_staff_month_key" UNIQUE ("central_organization_id", "staff_person_id", "month")
);
CREATE INDEX "mentoring_checkins_org_mentor_month_idx" ON "mentoring_checkins"("central_organization_id", "mentor_person_id", "month");
