=== PinPilot Connector (Optional) ===
Version: 1.1.0
Requires at least: 5.8
Requires PHP: 7.4

Optional companion plugin for PinPilot AI.

IMPORTANT:
- Disabled by default.
- PinPilot AI continues to work fully WITHOUT installing this plugin.
- Official Pinterest API, existing RSS, CSV Bulk Export, and Sandbox mode remain completely unchanged.

NEW IN v1.1.0:
- Authenticated real PNG upload to WordPress Media Library (POST /wp-json/pinpilot-connector/v1/media).
- Permanent public HTTPS image URLs hosted directly on your WordPress domain.
- Future-scheduled RSS releases (`releaseAt` UTC) served automatically even while your PC is switched off.
- Per-website RSS (`/wp-json/pinpilot-connector/v1/rss.xml`) AND per-board RSS (`/wp-json/pinpilot-connector/v1/boards/<slug>.xml`).

SETUP:
1. Upload `PinPilot_WP_Connector_Plugin.zip` in WordPress Admin -> Plugins -> Add New -> Upload Plugin.
2. Activate "PinPilot Connector (Optional)".
3. In PinPilot AI -> Websites -> WP Connector -> enable connector & generate pairing token.
4. In WordPress Admin -> Settings -> PinPilot Connector -> check "Enable Connector", paste the pairing token, and click Save Settings.
5. Click "Test Connection" and "Test Image Upload" in PinPilot AI.
6. Copy the website or per-board RSS feed URL into Pinterest Business -> Settings -> Bulk Create Pins -> Auto-publish from RSS.
