=== PinPilot Connector (Optional) ===
Version: 1.0.0
Requires at least: 5.8
Requires PHP: 7.4

Optional companion plugin for PinPilot AI.

IMPORTANT:
- Disabled by default.
- PinPilot AI continues to work fully WITHOUT installing this plugin.
- Official Pinterest API, existing RSS, CSV Bulk Export, and Sandbox mode remain completely unchanged.

SETUP:
1. Upload `PinPilot_WP_Connector_Plugin.zip` in WordPress Admin -> Plugins -> Add New -> Upload Plugin.
2. Activate "PinPilot Connector (Optional)".
3. In PinPilot AI -> Websites -> select your site -> enable WordPress Connector and copy the one-time pairing token.
4. In WordPress Admin -> Settings -> PinPilot Connector -> check "Enable Connector", paste the pairing token, and click Save Settings.
5. Connect your site's RSS feed URL (`/wp-json/pinpilot-connector/v1/rss.xml`) to Pinterest Business -> RSS Auto-Publish (optional).
