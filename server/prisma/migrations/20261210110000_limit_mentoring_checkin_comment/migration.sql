ALTER TABLE "mentoring_checkins"
  ALTER COLUMN "comment" TYPE VARCHAR(255)
  USING LEFT("comment", 255);
