CREATE TABLE "idp_mutation_receipts" (
  "id" UUID NOT NULL,
  "central_organization_id" VARCHAR(191) NOT NULL,
  "actor_person_id" VARCHAR(191) NOT NULL,
  "idempotency_key" VARCHAR(64) NOT NULL,
  "operation" VARCHAR(64) NOT NULL,
  "response" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "idp_mutation_receipts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "idp_mutation_receipts_actor_key_key"
  ON "idp_mutation_receipts"(
    "central_organization_id",
    "actor_person_id",
    "idempotency_key"
  );

CREATE INDEX "idp_mutation_receipts_created_at_idx"
  ON "idp_mutation_receipts"("created_at");
