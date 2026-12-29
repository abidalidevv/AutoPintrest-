ALTER TABLE "campaigns"
  ADD COLUMN "simulation_id" TEXT,
  ADD COLUMN "simulation_board_id" TEXT,
  ADD COLUMN "simulation_scope" TEXT,
  ADD COLUMN "simulation_since" TIMESTAMP(3),
  ADD COLUMN "simulation_checked_at" TIMESTAMP(3),
  ADD COLUMN "simulation_result" TEXT;
ALTER TABLE "scheduled_jobs" ADD COLUMN "simulation_id" TEXT;
ALTER TABLE "media_assets" ADD COLUMN "rights_for_simulation" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "campaigns_simulation_checked_at_id_idx" ON "campaigns"("simulation_checked_at","id");
CREATE INDEX "scheduled_jobs_simulation_id_status_idx" ON "scheduled_jobs"("simulation_id","status");
