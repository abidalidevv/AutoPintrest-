BEGIN;
CREATE TABLE "pinterest_oauth_states" (
  "digest" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL,
  "client_id" TEXT NOT NULL,
  "redirect_uri" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "pinterest_oauth_states_expires_at_idx" ON "pinterest_oauth_states"("expires_at");
-- Never infer legacy account proof or permission to send a site's content.
ALTER TABLE "pinterest_accounts" ADD COLUMN "simulated" BOOLEAN,
 ADD COLUMN "last_board_sync_at" TIMESTAMP(3), ADD COLUMN "board_sync_failed_at" TIMESTAMP(3);
ALTER TABLE "board_mappings" ADD COLUMN "website_id" TEXT;
COMMIT;
