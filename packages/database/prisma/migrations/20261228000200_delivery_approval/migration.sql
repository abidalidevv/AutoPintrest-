-- Existing reservations must be reviewed again. Never manufacture consent.
ALTER TABLE "scheduled_jobs" ADD COLUMN "approval_hash" TEXT;

-- Archive only exact receipt formats emitted by the old local simulators.
-- Retain their logs and metrics on the original Pin, away from future live bookings.
WITH archived AS (
  UPDATE "pins"
  SET status = 'DRY_RUN_READY', idempotency_key = 'simulation:' || id,
      last_error = 'Historic simulation. Review again before scheduling.', updated_at = CURRENT_TIMESTAMP
  WHERE status = 'PUBLISHED' AND external_pin_id ~ '^mock_ptr_(pin_)?[0-9a-f]{16}$'
  RETURNING creative_id
)
UPDATE pin_creatives c SET status = 'DRAFT', updated_at = CURRENT_TIMESTAMP
WHERE c.status = 'PUBLISHED' AND c.id IN (SELECT creative_id FROM archived)
  AND NOT EXISTS (
    SELECT 1 FROM pins p WHERE p.creative_id = c.id
    AND p.status NOT IN ('DRY_RUN_READY', 'CANCELLED')
    AND (p.status <> 'PUBLISHED' OR p.external_pin_id IS NULL
         OR p.external_pin_id !~ '^mock_ptr_(pin_)?[0-9a-f]{16}$')
  );
