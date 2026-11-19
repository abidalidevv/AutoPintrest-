# PinPilot AI — Operations & Troubleshooting Runbook

**Purpose:** Standard Operating Procedures (SOP) for running, monitoring, troubleshooting, and recovering PinPilot AI services.

---

## 1. Daily Health & Monitoring Checklist

1. **Dashboard Overview Inspection:**
   - Verify `Published Pins` count matches expected daily schedule.
   - Check `Failed Jobs` counter. If $> 0$, navigate to **Publishing Queue -> Failed Jobs** to inspect error payloads.
   - Verify `Account Safety Status` indicator shows **GREEN (Normal)**.
2. **Integration Health Page (`/integrations/health`):**
   - Confirm Pinterest token validity: Status should display `CONNECTED` or `TRIAL_SANDBOX`.
   - Inspect API quota consumption and rate-limit headers.
3. **Queue Health:**
   - Confirm Redis BullMQ worker is actively pulling jobs.
   - Ensure the pending queue is not accumulating backlog beyond scheduled slots.

---

## 2. Emergency Operational Controls

### 2.1 Emergency Stop All Publishing
- **Trigger:** Suspicious Pinterest account warning, unexpected 429 flood, or incorrect article destination URL detected across queued Pins.
- **Action:**
  - In GUI: Click global **"PAUSE ALL PUBLISHING"** button in header or Overview dashboard.
  - Or via API:
    ```bash
    curl -X POST http://localhost:4000/api/v1/publishing/pause-all -b "pinpilot_session=..."
    ```
- **Result:** Halts all worker dispatches immediately. Scheduled jobs remain safely stored in PostgreSQL; no queued jobs are deleted.

### 2.2 Pause an Individual Website or Campaign
- **Trigger:** Destination website is experiencing downtime, maintenance, or CDN errors.
- **Action:** Navigate to **Campaigns**, select the affected campaign, and toggle status to **PAUSED**.
- **Result:** Halts new AI generation and Pin scheduling for that campaign only.

---

## 3. Worker Crash Recovery Procedure

If the background worker daemon terminates unexpectedly during a deployment, server reboot, or power disruption:

1. **Restart Worker Process:**
   ```bash
   pnpm --filter @pinpilot/worker start
   ```
2. **Automatic Reconciliation:**
   - On boot, the worker daemon queries the database for all jobs marked `PROCESSING` with a lease timestamp older than 5 minutes.
   - For each orphaned job, the worker queries Pinterest API v5 using the deterministic `idempotencyKey`.
   - If Pinterest confirms the Pin was created: Database is updated to `PUBLISHED` with the returned external Pin ID.
   - If Pinterest confirms the Pin was NOT created: Job is safely released back to `SCHEDULED` for immediate queue re-dispatch.
   - If outcome is ambiguous (e.g. timeout): Status is set to `NEEDS_ATTENTION` for manual operator review.

---

## 4. Database Backup & Restore SOP

### 4.1 Automated Nightly Backup
Backups are dumped to a secure backup directory using `pg_dump`:
```bash
pg_dump -U postgres -d pinpilot -F c -b -v -f /backups/pinpilot_$(date +%Y%m%d_%H%M%S).dump
```

### 4.2 Database Restoration
In the event of database corruption or hardware migration:
```bash
# 1. Stop active worker and API services
docker compose stop api worker

# 2. Restore database schema and records
pg_restore -U postgres -d pinpilot -v /backups/pinpilot_YYYYMMDD_HHMMSS.dump

# 3. Restart services
docker compose start api worker
```

---

## 5. Troubleshooting Common Issues

### Issue A: Pinterest HTTP 429 (Rate Limit Exceeded)
- **Symptom:** Worker logs display `ApiHealthEvent: RATE_LIMIT_429`.
- **System Behavior:** Circuit breaker automatically pauses publishing on the affected account.
- **Remedy:** Wait for the `Retry-After` duration (or next hour). The worker automatically resumes publishing once the rate-limit window resets.

### Issue B: Destination URL Health Check Fails
- **Symptom:** Article imported, but creative generation is blocked with error `Health Check: Destination URL returned 404/500`.
- **Remedy:** Inspect the article canonical URL. Verify the website is publicly reachable and returns a valid 200 OK without infinite redirect loops.

### Issue C: AI Provider Quota Exhausted
- **Symptom:** Generation jobs fail with `OpenAI / Gemini Error: Insufficient Quota`.
- **Remedy:** Navigate to **Settings -> AI Providers**. Switch active text provider from OpenAI to Gemini (or vice versa), or update the API key.
