BEGIN;
ALTER TABLE "campaigns" ADD COLUMN "time_zone" TEXT NOT NULL DEFAULT 'UTC',
 ADD COLUMN "pin_interval_hours" INTEGER;
ALTER TABLE "pinterest_accounts" ADD COLUMN "cooldown_until" TIMESTAMP(3);
ALTER TABLE "pins" ADD COLUMN "capacity_at" TIMESTAMP(3);
UPDATE "pins" SET "capacity_at" = COALESCE("published_at", "scheduled_for");
CREATE INDEX "pins_creative_id_status_idx" ON "pins"("creative_id", "status");
CREATE INDEX "pins_capacity_at_idx" ON "pins"("capacity_at");
ALTER TABLE "scheduled_jobs" ADD COLUMN "lease_until" TIMESTAMP(3),
 ADD COLUMN "send_started_at" TIMESTAMP(3), ADD COLUMN "queue_check_at" TIMESTAMP(3),
 ADD COLUMN "retry_count" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "scheduled_jobs_status_queue_check_at_idx" ON "scheduled_jobs"("status", "queue_check_at");
-- Pre-upgrade in-flight outcomes cannot be proven safe to resend.
UPDATE "scheduled_jobs" SET "status" = 'FAILED', "locked_at" = NULL, "locked_by" = NULL
 WHERE "pin_id" IN (SELECT "id" FROM "pins" WHERE "status" = 'PROCESSING');
UPDATE "pins" SET "status" = 'NEEDS_ATTENTION', "last_error" = 'Verify the remote receipt before retrying.'
 WHERE "status" = 'PROCESSING';
ALTER TABLE "generation_batches" ADD COLUMN "lease_owner" TEXT, ADD COLUMN "lease_until" TIMESTAMP(3),
 ADD COLUMN "heartbeat_at" TIMESTAMP(3), ADD COLUMN "queue_job_id" TEXT, ADD COLUMN "queue_check_at" TIMESTAMP(3),
 ADD COLUMN "job_payload" JSONB, ADD COLUMN "concept_plan" JSONB;
CREATE INDEX "generation_batches_status_queue_check_at_idx" ON "generation_batches"("status", "queue_check_at");
ALTER TABLE "pin_creatives" ADD COLUMN "batch_index" INTEGER;
CREATE UNIQUE INDEX "pin_creatives_batch_id_batch_index_key" ON "pin_creatives"("batch_id","batch_index");
UPDATE "generation_batches" SET "status" = 'FAILED', "error_details" = 'Legacy processing stopped. Review existing creatives before regenerating.' WHERE "status" = 'PROCESSING';
COMMIT;
