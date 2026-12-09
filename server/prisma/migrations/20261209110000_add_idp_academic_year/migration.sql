ALTER TABLE "idp_entries"
  ADD COLUMN "academic_year_id" VARCHAR(191),
  ADD COLUMN "academic_year_name" VARCHAR(100);

CREATE INDEX "idp_entries_org_academic_year_person_idx"
  ON "idp_entries"("central_organization_id", "academic_year_id", "central_person_id");
