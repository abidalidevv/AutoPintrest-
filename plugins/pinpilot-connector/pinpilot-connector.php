<?php
/**
 * Plugin Name: PinPilot Connector (Optional)
 * Description: Optional companion plugin for PinPilot AI. Disabled until paired with a token. Uploads real PNGs to your WordPress Media Library, stores future-scheduled Pin releases, and serves permanent per-website & per-board Pinterest RSS 2.0 feeds even when your PC is switched off.
 * Version: 1.1.0
 * Author: Abid Ali / PinPilot AI
 * Requires at least: 5.8
 * Requires PHP: 7.4
 */

if (!defined('ABSPATH')) {
    exit;
}

define('PINPILOT_CONN_VERSION', '1.1.0');
define('PINPILOT_CONN_OPTION_ENABLED', 'pinpilot_connector_enabled');
define('PINPILOT_CONN_OPTION_TOKEN_HASH', 'pinpilot_connector_token_hash');
define('PINPILOT_CONN_OPTION_ITEMS', 'pinpilot_connector_items');
define('PINPILOT_CONN_OPTION_MEDIA', 'pinpilot_connector_media');
define('PINPILOT_CONN_MAX_ITEMS', 10000);
define('PINPILOT_CONN_MAX_MEDIA_BYTES', 15 * 1024 * 1024);

function pinpilot_esc_xml($value) {
    $clean = preg_replace('/[^\x09\x0A\x0D\x20-\x{D7FF}\x{E000}-\x{FFFD}]/u', '', (string) $value);
    if (function_exists('esc_xml')) {
        return esc_xml($clean);
    }
    return htmlspecialchars($clean, ENT_XML1 | ENT_QUOTES, 'UTF-8');
}

function pinpilot_board_slug($name) {
    $slug = sanitize_title((string) $name);
    return $slug !== '' ? $slug : 'general';
}

function pinpilot_collect_boards($items) {
    $boards = [];
    $now = time();
    if (!is_array($items)) {
        return $boards;
    }
    foreach ($items as $row) {
        $name = isset($row['boardName']) && trim((string) $row['boardName']) !== '' ? trim((string) $row['boardName']) : 'General';
        $slug = isset($row['boardSlug']) && trim((string) $row['boardSlug']) !== '' ? pinpilot_board_slug($row['boardSlug']) : pinpilot_board_slug($name);
        if (!isset($boards[$slug])) {
            $boards[$slug] = [
                'boardName' => $name,
                'boardSlug' => $slug,
                'dueCount' => 0,
                'scheduledCount' => 0,
                'rssUrl' => rest_url('pinpilot-connector/v1/boards/' . $slug . '.xml'),
                'queryRssUrl' => add_query_arg('board', $slug, rest_url('pinpilot-connector/v1/rss.xml')),
            ];
        }
        $release_ts = isset($row['releaseAt']) ? strtotime((string) $row['releaseAt']) : 0;
        if ($release_ts > $now) {
            $boards[$slug]['scheduledCount']++;
        } else {
            $boards[$slug]['dueCount']++;
        }
    }
    return array_values($boards);
}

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
    $media = get_option(PINPILOT_CONN_OPTION_MEDIA, []);
    $boards = pinpilot_collect_boards($items);
    $rss_url = rest_url('pinpilot-connector/v1/rss.xml');
    $base_url = rest_url('pinpilot-connector/v1');
    ?>
    <div class="wrap">
        <h1>PinPilot Connector v<?php echo esc_html(PINPILOT_CONN_VERSION); ?> (Optional)</h1>
        <p><strong>Disabled by default.</strong> PinPilot AI continues to work fully without this plugin using Official Pinterest API, existing RSS, CSV Export, or Sandbox mode.</p>
        <form method="post" action="options.php">
            <?php settings_fields('pinpilot_connector'); ?>
            <table class="form-table">
                <tr>
                    <th scope="row">Enable Connector</th>
                    <td>
                        <label>
                            <input type="checkbox" name="<?php echo esc_attr(PINPILOT_CONN_OPTION_ENABLED); ?>" value="1" <?php checked($enabled); ?> />
                            Allow PinPilot AI to upload PNG media and queue scheduled RSS Pins
                        </label>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Pairing Token</th>
                    <td>
                        <input type="password" class="regular-text" name="<?php echo esc_attr(PINPILOT_CONN_OPTION_TOKEN_HASH); ?>" value="" placeholder="<?php echo $has_token ? 'Token configured (leave blank to keep)' : 'Paste pairing token from PinPilot'; ?>" autocomplete="new-password" />
                        <p class="description">Stored only as a SHA-256 hash. Paste the pairing token from PinPilot AI → Websites → WP Connector.</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Connector Base URL</th>
                    <td><code><?php echo esc_html($base_url); ?></code></td>
                </tr>
                <tr>
                    <th scope="row">Website RSS Feed URL</th>
                    <td>
                        <code><?php echo esc_html($rss_url); ?></code>
                        <p class="description">
                            Stored items: <?php echo esc_html((string) (is_array($items) ? count($items) : 0)); ?> |
                            Uploaded PNGs: <?php echo esc_html((string) (is_array($media) ? count($media) : 0)); ?>
                        </p>
                        <p class="description">Future-scheduled items automatically appear in this RSS feed once their UTC <code>releaseAt</code> time arrives — even while your PC is switched off.</p>
                    </td>
                </tr>
                <?php if (!empty($boards)) : ?>
                <tr>
                    <th scope="row">Per-Board RSS Feeds</th>
                    <td>
                        <ul style="margin:0;">
                        <?php foreach ($boards as $b) : ?>
                            <li>
                                <strong><?php echo esc_html($b['boardName']); ?></strong>
                                (<?php echo esc_html((string) $b['dueCount']); ?> live, <?php echo esc_html((string) $b['scheduledCount']); ?> scheduled):
                                <code><?php echo esc_html($b['rssUrl']); ?></code>
                            </li>
                        <?php endforeach; ?>
                        </ul>
                    </td>
                </tr>
                <?php endif; ?>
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
    if (!hash_equals($stored_hash, hash('sha256', $incoming))) {
        return new WP_Error('pinpilot_unauthorized', 'Invalid pairing token.', ['status' => 401]);
    }
    return true;
}

function pinpilot_connector_render_rss($board_filter = '') {
    if (!get_option(PINPILOT_CONN_OPTION_ENABLED, false)) {
        return new WP_Error('pinpilot_disabled', 'PinPilot Connector RSS feed is disabled.', ['status' => 404]);
    }
    $items = get_option(PINPILOT_CONN_OPTION_ITEMS, []);
    if (!is_array($items)) {
        $items = [];
    }
    $filter_slug = trim((string) $board_filter) !== '' ? pinpilot_board_slug($board_filter) : '';
    $now = time();

    $due = [];
    foreach ($items as $row) {
        $release_ts = isset($row['releaseAt']) ? strtotime((string) $row['releaseAt']) : 0;
        if ($release_ts > $now) {
            continue;
        }
        if ($filter_slug !== '') {
            $row_slug = isset($row['boardSlug']) ? pinpilot_board_slug($row['boardSlug']) : pinpilot_board_slug($row['boardName'] ?? 'general');
            if ($row_slug !== $filter_slug) {
                continue;
            }
        }
        $row['_releaseTs'] = $release_ts > 0 ? $release_ts : $now;
        $due[] = $row;
    }

    usort($due, function ($a, $b) {
        return $b['_releaseTs'] <=> $a['_releaseTs'];
    });

    $site_name = get_bloginfo('name');
    $site_url = home_url('/');
    $title = $filter_slug !== '' ? ($site_name . ' — ' . ucwords(str_replace('-', ' ', $filter_slug))) : ($site_name . ' — PinPilot Pins');

    $xml = '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
    $xml .= '<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">' . "\n<channel>\n";
    $xml .= '<title>' . pinpilot_esc_xml($title) . "</title>\n";
    $xml .= '<link>' . esc_url($site_url) . "</link>\n";
    $xml .= '<description>Independent PinPilot AI Pinterest RSS Auto-Publish Feed</description>' . "\n";

    foreach (array_slice($due, 0, 500) as $row) {
        $xml .= "<item>\n";
        $xml .= '<guid isPermaLink="false">' . pinpilot_esc_xml($row['creativeId']) . "</guid>\n";
        $xml .= '<title>' . pinpilot_esc_xml($row['title']) . "</title>\n";
        $xml .= '<link>' . esc_url($row['destinationUrl']) . "</link>\n";
        $xml .= '<description>' . pinpilot_esc_xml($row['description'] ?? '') . "</description>\n";
        $xml .= '<enclosure url="' . esc_url($row['imageUrl']) . '" type="image/png" />' . "\n";
        $xml .= '<media:content url="' . esc_url($row['imageUrl']) . '" medium="image" type="image/png" />' . "\n";
        if (!empty($row['boardName'])) {
            $xml .= '<category>' . pinpilot_esc_xml($row['boardName']) . "</category>\n";
        }
        $xml .= '<pubDate>' . gmdate('r', $row['_releaseTs']) . "</pubDate>\n";
        $xml .= "</item>\n";
    }

    $xml .= "</channel>\n</rss>";

    header('Content-Type: application/rss+xml; charset=UTF-8');
    header('Cache-Control: public, max-age=300');
    header('X-Robots-Tag: noindex, nofollow');
    echo $xml;
    exit;
}

add_action('rest_api_init', function () {
    register_rest_route('pinpilot-connector/v1', '/health', [
        'methods' => 'GET',
        'permission_callback' => 'pinpilot_connector_verify_token',
        'callback' => function () {
            $items = get_option(PINPILOT_CONN_OPTION_ITEMS, []);
            $media = get_option(PINPILOT_CONN_OPTION_MEDIA, []);
            $now = time();
            $due_count = 0;
            $scheduled_count = 0;
            if (is_array($items)) {
                foreach ($items as $row) {
                    $ts = isset($row['releaseAt']) ? strtotime((string) $row['releaseAt']) : 0;
                    if ($ts > $now) {
                        $scheduled_count++;
                    } else {
                        $due_count++;
                    }
                }
            }
            return rest_ensure_response([
                'ok' => true,
                'plugin' => 'pinpilot-connector',
                'version' => PINPILOT_CONN_VERSION,
                'itemCount' => is_array($items) ? count($items) : 0,
                'mediaCount' => is_array($media) ? count($media) : 0,
                'dueCount' => $due_count,
                'scheduledCount' => $scheduled_count,
                'rssUrl' => rest_url('pinpilot-connector/v1/rss.xml'),
                'boards' => pinpilot_collect_boards($items),
            ]);
        },
    ]);

    register_rest_route('pinpilot-connector/v1', '/boards', [
        'methods' => 'GET',
        'permission_callback' => 'pinpilot_connector_verify_token',
        'callback' => function () {
            $items = get_option(PINPILOT_CONN_OPTION_ITEMS, []);
            return rest_ensure_response([
                'ok' => true,
                'rssUrl' => rest_url('pinpilot-connector/v1/rss.xml'),
                'boards' => pinpilot_collect_boards($items),
            ]);
        },
    ]);

    register_rest_route('pinpilot-connector/v1', '/media', [
        'methods' => 'POST',
        'permission_callback' => 'pinpilot_connector_verify_token',
        'callback' => function (WP_REST_Request $request) {
            $payload = $request->get_json_params();
            $creative_id = isset($payload['creativeId']) ? sanitize_text_field((string) $payload['creativeId']) : '';
            $filename = isset($payload['filename']) ? sanitize_file_name((string) $payload['filename']) : '';
            $b64 = isset($payload['contentBase64']) ? (string) $payload['contentBase64'] : '';

            if ($creative_id === '' || $b64 === '') {
                return new WP_Error('pinpilot_bad_media', 'creativeId and contentBase64 are required.', ['status' => 400]);
            }

            $media_map = get_option(PINPILOT_CONN_OPTION_MEDIA, []);
            if (!is_array($media_map)) {
                $media_map = [];
            }

            // Return existing permanent URL if already uploaded for this creativeId
            if (isset($media_map[$creative_id]) && !empty($media_map[$creative_id]['url'])) {
                return rest_ensure_response([
                    'ok' => true,
                    'deduplicated' => true,
                    'creativeId' => $creative_id,
                    'attachmentId' => (int) ($media_map[$creative_id]['attachmentId'] ?? 0),
                    'url' => (string) $media_map[$creative_id]['url'],
                    'sha256' => (string) ($media_map[$creative_id]['sha256'] ?? ''),
                    'bytes' => (int) ($media_map[$creative_id]['bytes'] ?? 0),
                ]);
            }

            $bytes = base64_decode($b64, true);
            if ($bytes === false || strlen($bytes) < 24) {
                return new WP_Error('pinpilot_invalid_png', 'Invalid base64 PNG payload.', ['status' => 400]);
            }
            if (strlen($bytes) > PINPILOT_CONN_MAX_MEDIA_BYTES) {
                return new WP_Error('pinpilot_too_large', 'PNG exceeds 15 MB limit.', ['status' => 413]);
            }
            // Verify strict PNG magic header (\x89PNG\r\n\x1a\n)
            if (substr($bytes, 0, 8) !== "\x89PNG\r\n\x1a\n") {
                return new WP_Error('pinpilot_not_png', 'Uploaded file must be a valid PNG image.', ['status' => 415]);
            }

            if ($filename === '' || strtolower(substr($filename, -4)) !== '.png') {
                $filename = 'pinpilot-' . sanitize_file_name($creative_id) . '.png';
            }

            $upload = wp_upload_bits($filename, null, $bytes);
            if (!empty($upload['error'])) {
                return new WP_Error('pinpilot_upload_failed', (string) $upload['error'], ['status' => 500]);
            }

            $file_path = $upload['file'];
            $file_url = set_url_scheme($upload['url'], 'https');
            $sha256 = hash('sha256', $bytes);

            require_once ABSPATH . 'wp-admin/includes/image.php';
            $attachment = [
                'post_mime_type' => 'image/png',
                'post_title' => sanitize_text_field((string) ($payload['title'] ?? $filename)),
                'post_content' => '',
                'post_status' => 'inherit',
            ];
            $attach_id = wp_insert_attachment($attachment, $file_path);
            if (!is_wp_error($attach_id) && $attach_id > 0) {
                $attach_data = wp_generate_attachment_metadata($attach_id, $file_path);
                if (!empty($attach_data)) {
                    wp_update_attachment_metadata($attach_id, $attach_data);
                }
                $canonical = wp_get_attachment_url($attach_id);
                if ($canonical) {
                    $file_url = set_url_scheme($canonical, 'https');
                }
            } else {
                $attach_id = 0;
            }

            $media_map[$creative_id] = [
                'attachmentId' => (int) $attach_id,
                'url' => $file_url,
                'sha256' => $sha256,
                'bytes' => strlen($bytes),
                'uploadedAt' => gmdate('c'),
            ];
            update_option(PINPILOT_CONN_OPTION_MEDIA, $media_map, false);

            return rest_ensure_response([
                'ok' => true,
                'deduplicated' => false,
                'creativeId' => $creative_id,
                'attachmentId' => (int) $attach_id,
                'url' => $file_url,
                'sha256' => $sha256,
                'bytes' => strlen($bytes),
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

            $accepted = [];
            $duplicates = [];
            $rejected = [];
            $now_iso = gmdate('c');

            foreach ($incoming as $item) {
                $cid = isset($item['creativeId']) ? sanitize_text_field((string) $item['creativeId']) : '';
                if ($cid === '') {
                    continue;
                }
                if (isset($existing[$cid])) {
                    $duplicates[] = $cid;
                    continue;
                }
                $dest = isset($item['destinationUrl']) ? esc_url_raw((string) $item['destinationUrl']) : '';
                $img = isset($item['imageUrl']) ? esc_url_raw((string) $item['imageUrl']) : '';
                if ($dest === '' || $img === '' || stripos($img, 'https://') !== 0) {
                    $rejected[] = ['creativeId' => $cid, 'reason' => 'INVALID_HTTPS_URL'];
                    continue;
                }
                $board_name = sanitize_text_field((string) ($item['boardName'] ?? 'General'));
                if ($board_name === '') {
                    $board_name = 'General';
                }
                $board_slug = pinpilot_board_slug($item['boardSlug'] ?? $board_name);
                $release_raw = isset($item['releaseAt']) ? trim((string) $item['releaseAt']) : '';
                $release_ts = $release_raw !== '' ? strtotime($release_raw) : false;
                $release_iso = $release_ts !== false ? gmdate('c', $release_ts) : $now_iso;

                $existing[$cid] = [
                    'creativeId' => $cid,
                    'title' => sanitize_text_field((string) ($item['title'] ?? '')),
                    'description' => sanitize_textarea_field((string) ($item['description'] ?? '')),
                    'destinationUrl' => $dest,
                    'imageUrl' => $img,
                    'boardName' => $board_name,
                    'boardSlug' => $board_slug,
                    'releaseAt' => $release_iso,
                    'queuedAt' => $now_iso,
                ];
                $accepted[] = $cid;
            }

            if (count($existing) > PINPILOT_CONN_MAX_ITEMS) {
                $existing = array_slice($existing, -PINPILOT_CONN_MAX_ITEMS, null, true);
            }

            update_option(PINPILOT_CONN_OPTION_ITEMS, $existing, false);

            return rest_ensure_response([
                'ok' => true,
                'acceptedCount' => count($accepted),
                'duplicateCount' => count($duplicates),
                'rejectedCount' => count($rejected),
                'acceptedIds' => $accepted,
                'duplicateIds' => $duplicates,
                'rejected' => $rejected,
                'totalStored' => count($existing),
                'rssUrl' => rest_url('pinpilot-connector/v1/rss.xml'),
                'boards' => pinpilot_collect_boards($existing),
            ]);
        },
    ]);

    register_rest_route('pinpilot-connector/v1', '/rss.xml', [
        'methods' => 'GET',
        'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $request) {
            return pinpilot_connector_render_rss((string) $request->get_param('board'));
        },
    ]);

    register_rest_route('pinpilot-connector/v1', '/boards/(?P<slug>[a-zA-Z0-9_-]+)\.xml', [
        'methods' => 'GET',
        'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $request) {
            return pinpilot_connector_render_rss((string) $request->get_param('slug'));
        },
    ]);
});
