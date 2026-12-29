<?php
/**
 * Plugin Name: PinPilot Connector (Optional)
 * Description: Optional companion plugin for PinPilot AI. Disabled until paired with a token. Receives approved Pin payloads and serves a Pinterest-compatible RSS 2.0 feed from your own domain. Does not alter themes, posts, or SEO.
 * Version: 1.0.0
 * Author: Abid Ali / PinPilot AI
 * Requires at least: 5.8
 * Requires PHP: 7.4
 */

if (!defined('ABSPATH')) {
    exit;
}

define('PINPILOT_CONN_OPTION_ENABLED', 'pinpilot_connector_enabled');
define('PINPILOT_CONN_OPTION_TOKEN_HASH', 'pinpilot_connector_token_hash');
define('PINPILOT_CONN_OPTION_ITEMS', 'pinpilot_connector_items');
define('PINPILOT_CONN_MAX_ITEMS', 5000);

add_action('admin_menu', function () {
    add_options_page(
        'PinPilot Connector',
        'PinPilot Connector',
        'manage_options',
        'pinpilot-connector',
        'pinpilot_connector_settings_page'
    );
});

add_action('admin_init', function () {
    register_setting('pinpilot_connector', PINPILOT_CONN_OPTION_ENABLED, [
        'type' => 'boolean',
        'default' => false,
        'sanitize_callback' => function ($v) { return (bool) $v; },
    ]);
    register_setting('pinpilot_connector', PINPILOT_CONN_OPTION_TOKEN_HASH, [
        'type' => 'string',
        'default' => '',
        'sanitize_callback' => function ($v) {
            $raw = trim((string) $v);
            if ($raw === '') {
                return (string) get_option(PINPILOT_CONN_OPTION_TOKEN_HASH, '');
            }
            if (preg_match('/^[a-f0-9]{64}$/i', $raw)) {
                return strtolower($raw);
            }
            return hash('sha256', $raw);
        },
    ]);
});

function pinpilot_connector_settings_page() {
    if (!current_user_can('manage_options')) {
        return;
    }
    $enabled = (bool) get_option(PINPILOT_CONN_OPTION_ENABLED, false);
    $has_token = strlen((string) get_option(PINPILOT_CONN_OPTION_TOKEN_HASH, '')) === 64;
    $items = get_option(PINPILOT_CONN_OPTION_ITEMS, []);
    $rss_url = rest_url('pinpilot-connector/v1/rss.xml');
    $base_url = rest_url('pinpilot-connector/v1');
    ?>
    <div class="wrap">
        <h1>PinPilot Connector (Optional)</h1>
        <p><strong>Disabled by default.</strong> PinPilot AI works fully without this plugin using Official Pinterest API, existing RSS, CSV Export, or Sandbox mode.</p>
        <form method="post" action="options.php">
            <?php settings_fields('pinpilot_connector'); ?>
            <table class="form-table">
                <tr>
                    <th scope="row">Enable Connector</th>
                    <td>
                        <label>
                            <input type="checkbox" name="<?php echo esc_attr(PINPILOT_CONN_OPTION_ENABLED); ?>" value="1" <?php checked($enabled); ?> />
                            Allow PinPilot AI to push approved Pin metadata to this site
                        </label>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Pairing Token</th>
                    <td>
                        <input type="password" class="regular-text" name="<?php echo esc_attr(PINPILOT_CONN_OPTION_TOKEN_HASH); ?>" value="" placeholder="<?php echo $has_token ? 'Token configured (leave blank to keep)' : 'Paste pairing token from PinPilot'; ?>" autocomplete="new-password" />
                        <p class="description">Stored only as a SHA-256 hash. Paste the one-time token shown when you enable the connector in PinPilot AI.</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Connector Base URL</th>
                    <td><code><?php echo esc_html($base_url); ?></code></td>
                </tr>
                <tr>
                    <th scope="row">RSS Auto-Publish Feed</th>
                    <td>
                        <code><?php echo esc_html($rss_url); ?></code>
                        <p class="description">Stored items: <?php echo esc_html((string) (is_array($items) ? count($items) : 0)); ?> (max <?php echo esc_html((string) PINPILOT_CONN_MAX_ITEMS); ?>).</p>
                    </td>
                </tr>
            </table>
            <?php submit_button('Save Settings'); ?>
        </form>
    </div>
    <?php
}

function pinpilot_connector_verify_token(WP_REST_Request $request) {
    if (!get_option(PINPILOT_CONN_OPTION_ENABLED, false)) {
        return new WP_Error('pinpilot_disabled', 'PinPilot Connector is disabled.', ['status' => 403]);
    }
    $stored_hash = (string) get_option(PINPILOT_CONN_OPTION_TOKEN_HASH, '');
    $incoming = trim((string) $request->get_header('x-pinpilot-token'));
    if (strlen($stored_hash) !== 64 || $incoming === '') {
        return new WP_Error('pinpilot_unauthorized', 'Missing or invalid pairing token.', ['status' => 401]);
    }
    $incoming_hash = hash('sha256', $incoming);
    if (!hash_equals($stored_hash, $incoming_hash)) {
        return new WP_Error('pinpilot_unauthorized', 'Invalid pairing token.', ['status' => 401]);
    }
    return true;
}

add_action('rest_api_init', function () {
    register_rest_route('pinpilot-connector/v1', '/health', [
        'methods' => 'GET',
        'permission_callback' => 'pinpilot_connector_verify_token',
        'callback' => function () {
            $items = get_option(PINPILOT_CONN_OPTION_ITEMS, []);
            return rest_ensure_response([
                'ok' => true,
                'plugin' => 'pinpilot-connector',
                'version' => '1.0.0',
                'itemCount' => is_array($items) ? count($items) : 0,
                'rssUrl' => rest_url('pinpilot-connector/v1/rss.xml'),
            ]);
        },
    ]);

    register_rest_route('pinpilot-connector/v1', '/pins', [
        'methods' => 'POST',
        'permission_callback' => 'pinpilot_connector_verify_token',
        'callback' => function (WP_REST_Request $request) {
            $payload = $request->get_json_params();
            $incoming = isset($payload['items']) && is_array($payload['items']) ? $payload['items'] : [];
            $existing = get_option(PINPILOT_CONN_OPTION_ITEMS, []);
            if (!is_array($existing)) {
                $existing = [];
            }

            $accepted = 0;
            $duplicates = 0;
            $now = gmdate('c');

            foreach ($incoming as $item) {
                $cid = isset($item['creativeId']) ? sanitize_text_field((string) $item['creativeId']) : '';
                if ($cid === '') {
                    continue;
                }
                if (isset($existing[$cid])) {
                    $duplicates++;
                    continue;
                }
                $dest = isset($item['destinationUrl']) ? esc_url_raw((string) $item['destinationUrl']) : '';
                $img = isset($item['imageUrl']) ? esc_url_raw((string) $item['imageUrl']) : '';
                if ($dest === '' || $img === '') {
                    continue;
                }
                $existing[$cid] = [
                    'creativeId' => $cid,
                    'title' => sanitize_text_field((string) ($item['title'] ?? '')),
                    'description' => sanitize_textarea_field((string) ($item['description'] ?? '')),
                    'destinationUrl' => $dest,
                    'imageUrl' => $img,
                    'boardName' => sanitize_text_field((string) ($item['boardName'] ?? '')),
                    'publishedAt' => $now,
                ];
                $accepted++;
            }

            if (count($existing) > PINPILOT_CONN_MAX_ITEMS) {
                $existing = array_slice($existing, -PINPILOT_CONN_MAX_ITEMS, null, true);
            }

            update_option(PINPILOT_CONN_OPTION_ITEMS, $existing, false);

            return rest_ensure_response([
                'ok' => true,
                'accepted' => $accepted,
                'duplicates' => $duplicates,
                'totalStored' => count($existing),
                'rssUrl' => rest_url('pinpilot-connector/v1/rss.xml'),
            ]);
        },
    ]);

    register_rest_route('pinpilot-connector/v1', '/rss.xml', [
        'methods' => 'GET',
        'permission_callback' => '__return_true',
        'callback' => function () {
            if (!get_option(PINPILOT_CONN_OPTION_ENABLED, false)) {
                return new WP_Error('pinpilot_disabled', 'PinPilot Connector RSS feed is disabled.', ['status' => 404]);
            }
            $items = get_option(PINPILOT_CONN_OPTION_ITEMS, []);
            if (!is_array($items)) {
                $items = [];
            }

            $site_name = get_bloginfo('name');
            $site_url = home_url('/');

            $xml = '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
            $xml .= '<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">' . "\n<channel>\n";
            $xml .= '<title>' . esc_xml($site_name . ' — PinPilot Pins') . "</title>\n";
            $xml .= '<link>' . esc_url($site_url) . "</link>\n";
            $xml .= '<description>Optional PinPilot AI Pinterest RSS Feed</description>' . "\n";

            foreach (array_reverse($items) as $row) {
                $xml .= "<item>\n";
                $xml .= '<guid isPermaLink="false">' . esc_html($row['creativeId']) . "</guid>\n";
                $xml .= '<title>' . esc_html($row['title']) . "</title>\n";
                $xml .= '<link>' . esc_url($row['destinationUrl']) . "</link>\n";
                $xml .= '<description>' . esc_html($row['description'] ?? '') . "</description>\n";
                $xml .= '<enclosure url="' . esc_url($row['imageUrl']) . '" type="image/png" />' . "\n";
                $xml .= '<pubDate>' . gmdate('r', strtotime($row['publishedAt'] ?? 'now')) . "</pubDate>\n";
                $xml .= "</item>\n";
            }

            $xml .= "</channel>\n</rss>";

            header('Content-Type: application/rss+xml; charset=UTF-8');
            header('X-Robots-Tag: noindex, nofollow');
            echo $xml;
            exit;
        },
    ]);
});
