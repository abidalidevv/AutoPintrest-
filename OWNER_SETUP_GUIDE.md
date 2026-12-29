# PinPilot AI — Owner Setup Guide (Practical Daily Use)

**Version:** Final Verified Baseline (Phases 0–20 + Pin Storage + Multi-Drive Backup + Final QA)  
**Target Site Pilot:** `https://gardencrafted.online/`  
**Safety Mode:** `DRY_RUN_DEFAULT=true` and `PINTEREST_DRY_RUN=true` (Live publishing stays OFF until you explicitly enable it)

---

## 1. Quick Start (Windows Standalone — Zero Install)

You do **not** need Docker, Node.js, PostgreSQL, or Redis installed on your PC.

1. Extract **`PinPilot_FINAL_Windows.zip`** to a short folder path (for example `D:\PinPilot\`). Do **not** run directly from inside the ZIP viewer.
2. Double-click **`START_STANDALONE.bat`**.
3. Wait **5–10 seconds** on the first launch while the bundled PostgreSQL 16 database and Redis 8 initialize.
4. Your browser opens automatically at **`http://localhost:3000/login`**.
5. **First-time login credentials:**
   - **Email:** `owner@pinpilot.local`
   - **Password:** Generated uniquely on first launch. Printed in the console window and saved once in `data\logs\initial-credentials.txt`.
6. To stop safely, press `Ctrl+C` in the launcher window **or** double-click **`STOP_STANDALONE.bat`**.

> **Tip:** Opening from another device on the same Wi-Fi/LAN? Use the `LAN Network URL` printed in the console window.

---

## 2. Choose Your Pin Storage Drive (Recommended Before Bulk Generation)

Generated 1000×1500 PNGs are stored locally unless you configure Cloudflare R2. To keep your `C:` drive free:

1. Open **Settings → Pin Storage**.
2. Review the free space detected on each drive (e.g., `D:\`, `E:\`, `F:\`).
3. Select a drive with plenty of space (recommended: `D:` or larger).
4. Click **Save storage location**.
   - **New Pins and thumbnails** are written to `<Drive>:\PinPilot-Pins\<location-id>\`.
   - **Existing Pins** remain readable from their original folder — PinPilot never deletes old images automatically.
   - **Low-disk protection:** Below `LOW_DISK_WARNING_MB` (default `1024 MB`), the worker logs `LOW_DISK_WARNING` and records an `AuditLog` (`LOW_DISK_SPACE_WARNING`). Below `MIN_FREE_DISK_MB` (default `50 MB`), generation pauses automatically with `INSUFFICIENT_DISK_SPACE`.

---

## 3. Connect Your First Website (`gardencrafted.online`)

1. Open **Websites → Add Website**.
2. Enter `https://gardencrafted.online/` and click **Auto-Detect** (or enter Name, RSS `/feed/`, Sitemap `/wp-sitemap.xml` manually).
3. Click **Save** and then **Sync Now**.
   - PinPilot uses WordPress REST (`wp-json/wp/v2/posts`), RSS, and XML sitemaps with resumable pagination and SSRF protection.
   - Open **Articles** to confirm articles, excerpts, and numbered steps are imported.

---

## 4. Safe Daily Workflow (Dry-Run First)

1. **Niches & Brand Kits:** Create or auto-fill a niche for your site (`Garden Crafted`), set brand colors/fonts/logo.
2. **AI Content Studio (`/studio`):** Select an article, choose the number of variations and template family, and generate.
   - On Windows, Sharp runs single-threaded (`sharp.concurrency(1)`) with bounded cache (`64 MB`) to prevent heap corruption crashes (`0xC0000374`).
3. **Review Queue (`/review`):** Approve good Pins (`A`) or reject weak ones (`R`). Low-quality or duplicate ideas are automatically held.
4. **Calendar & CSV Export (`/calendar`):** Use the 2-step preview → confirm CSV export to upload Pins to Pinterest natively **without** waiting for Developer API approval.
5. **RSS Auto-Publish Feed:** Each verified site can expose its own paginated RSS feed (supports > 5,000 releases cleanly) for Pinterest Business RSS Auto-Publish once images are hosted on a public HTTPS URL (`R2_PUBLIC_URL`).
6. **Emergency Pause (`/queue`):** The Redis-backed `PAUSE ALL / RESUME ALL` switch stops both API and Worker immediately.

---

## 5. Multi-Drive Backup & Restore

Before upgrading, moving PCs, or enabling live publishing, run an offline backup that includes:
- PostgreSQL database dump (`database.dump`)
- Default `uploads/` folder
- `data/pin-storage.json`
- Every external drive folder `<Drive>:\PinPilot-Pins\<id>\`

```powershell
# Example (point PG_BIN to PostgreSQL bin directory, e.g., runtime\postgres\bin)
$env:PG_BIN = "D:\PinPilot\runtime\postgres\bin"
$env:PIN_STORAGE_CONFIG = "D:\PinPilot\data\pin-storage.json"

# Create verified SHA-256 backup
node scripts/recovery.mjs create postgresql://user:pass@localhost:5432/pinpilot D:\PinPilot\uploads D:\PinPilot_Backups\backup-01

# Verify integrity later (detects any missing or tampered file)
node scripts/recovery.mjs verify D:\PinPilot_Backups\backup-01

# Restore to a NEW database and NEW uploads directory (never overwrites existing data)
node scripts/recovery.mjs restore D:\PinPilot_Backups\backup-01 postgresql://user:pass@localhost:5432/pinpilot_restored D:\PinPilot_Restored\uploads
```

When restoring a multi-drive (`version: 2`) backup:
- External folders are restored safely into `<NEW_UPLOADS_DIR>_external\<drive>_<id>\`.
- A copy of the storage config is written to `<NEW_UPLOADS_DIR>\..\pin-storage.restored.json`.

---

## 6. Before Enabling Live Pinterest Publishing (Operator Checklist)

Keep `DRY_RUN_DEFAULT=true` and `PINTEREST_DRY_RUN=true` until **all** items below are complete:

- [ ] You have taken and verified a backup with `scripts/recovery.mjs`.
- [ ] You have rotated `SESSION_SECRET` and `TOKEN_ENCRYPTION_KEY` in `.env` (re-encrypting any existing stored OAuth tokens first).
- [ ] You have configured a public HTTPS image host (`R2_PUBLIC_URL` / Cloudflare R2 Free Tier) — Pinterest cannot fetch `http://localhost` images.
- [ ] You have connected your **official** Pinterest Business OAuth app (do **not** use password-based browser bots).
- [ ] You have run a small **5–10 site pilot** with conservative daily caps before scaling.

---

## 7. Optional WordPress Connector & PC-Off RSS Auto-Publishing

This feature is **optional and disabled by default**. All existing methods (Official Pinterest API, existing RSS, CSV Bulk Export, Sandbox, local/D-drive Pin Storage, Cloudflare R2) keep working without installing the plugin.

1. **Install Plugin:** In WordPress Admin → **Plugins → Add New → Upload Plugin**, upload **`PinPilot_WP_Connector_Plugin.zip`** (v1.1.0) and click **Activate**.
2. **Pair Once (Encrypted Persistence):**
   - In PinPilot AI, open **Websites → WP Connector (Optional)** (or **Settings → WordPress Connector**).
   - Toggle **Enable Connector**, choose your **Preferred Publishing Method** (`WordPress Connector (Optional)`), and click **Generate Token**.
   - Copy the **one-time pairing token** (PinPilot stores it encrypted with AES-256-GCM so you do **not** have to re-enter it on every delivery).
   - In WordPress Admin → **Settings → PinPilot Connector**, check **Enable Connector**, paste the pairing token, and click **Save Settings**.
3. **Verify Real PNG Upload & Connection:**
   - Click **Test Connection** in PinPilot AI (confirms plugin version & health).
   - Click **Test Image Upload** (uploads a tiny test PNG to your WordPress Media Library and verifies the permanent public `https://` URL returned).
4. **Push & Schedule Pins (Works While Your PC Is Off):**
   - In **Creatives**, select approved Pins and click **WP Connector** to open the delivery modal.
   - Choose **Board Name**, **Start Date & Time**, and **Interval (minutes)**, click **Preview (Dry-Run)** first, then check the confirmation box and click **Confirm Real Delivery**.
   - Alternatively, enable **Automatic RSS Scheduling** (`wpConnectorAutoSchedule`) inside **Websites → WP Connector** so the background worker automatically uploads approved PNGs and spaces future UTC releases every 2 minutes while PinPilot is running.
   - **Emergency Pause Note:** `PAUSE ALL` (`pinpilot:publishing_paused`) stops all new deliveries immediately (and fails closed if Redis is offline). Previously transferred releases already stored on your WordPress site must be cancelled or suspended separately in WordPress Admin.
   - When real PNGs are pushed (read from `C:`, `D:`, or any configured Pin Storage drive), WordPress hosts permanent public HTTPS URLs and serves scheduled future `releaseAt` items automatically in:
     - Website feed: `https://YOURSITE/wp-json/pinpilot-connector/v1/rss.xml`
     - Per-board feed: `https://YOURSITE/wp-json/pinpilot-connector/v1/boards/<board-slug>.xml`
5. **Connect to Pinterest Business RSS Auto-Publish:**
   - Copy the Website or Per-Board RSS URL from the **WP Connector** modal.
   - In Pinterest Business → **Settings → Bulk Create Pins → Auto-publish from RSS**, paste the feed URL and pick the matching board.

---

## 8. Security & Policy Reminders

- PinPilot does **not** store Pinterest passwords or automate browser logins.
- Never commit `.env`, `initial-credentials.txt`, `data/pin-storage.json`, backups, or ZIP archives to Git.
- Always use `PinPilot_FINAL_Source.zip` (sanitized) when sharing code for review — it excludes `.env`, `node_modules`, uploads, logs, backups, and owner data.
