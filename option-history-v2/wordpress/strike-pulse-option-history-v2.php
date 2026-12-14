<?php
/**
 * Plugin Name: Strike Pulse Option History V2
 * Description: Isolated authenticated option-chain snapshot storage and history REST API.
 * Version: 2.0.0
 * Author: Strike Pulse
 */
if (!defined('ABSPATH')) exit;

final class SP_Option_History_V2 {
    const VERSION = '2.0.0';
    const OPTION_KEY = 'sp_oh_v2_secret';
    const REST_NS = 'strike-pulse-history/v1';

    public static function table() {
        global $wpdb;
        return $wpdb->prefix . 'sp_option_history_v2';
    }

    public static function activate() {
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        $table = self::table();
        $charset = $wpdb->get_charset_collate();
        $sql = "CREATE TABLE {$table} (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            symbol VARCHAR(24) NOT NULL,
            expiry VARCHAR(16) NOT NULL,
            strike DECIMAL(14,4) NOT NULL,
            option_type VARCHAR(2) NOT NULL,
            premium DECIMAL(16,4) NULL,
            oi BIGINT NULL,
            oi_change BIGINT NULL,
            volume BIGINT NULL,
            iv DECIMAL(12,6) NULL,
            bid DECIMAL(16,4) NULL,
            ask DECIMAL(16,4) NULL,
            spread DECIMAL(16,4) NULL,
            spot DECIMAL(16,4) NULL,
            source VARCHAR(32) NOT NULL DEFAULT 'unknown',
            observed_at DATETIME NOT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY  (id),
            UNIQUE KEY snapshot_contract (symbol, expiry, strike, option_type, observed_at),
            KEY contract_time (symbol, expiry, strike, option_type, observed_at),
            KEY observed_at (observed_at)
        ) {$charset};";
        dbDelta($sql);
        update_option('sp_oh_v2_db_version', self::VERSION, false);
    }

    public static function init() {
        add_action('rest_api_init', [__CLASS__, 'routes']);
        add_action('admin_menu', [__CLASS__, 'settings_menu']);
        add_action('admin_init', [__CLASS__, 'settings_init']);
    }

    public static function routes() {
        register_rest_route(self::REST_NS, '/snapshots', [
            [
                'methods' => WP_REST_Server::CREATABLE,
                'callback' => [__CLASS__, 'save'],
                'permission_callback' => [__CLASS__, 'authorize'],
            ],
            [
                'methods' => WP_REST_Server::READABLE,
                'callback' => [__CLASS__, 'read'],
                'permission_callback' => [__CLASS__, 'authorize'],
            ],
        ]);
        register_rest_route(self::REST_NS, '/health', [
            'methods' => WP_REST_Server::READABLE,
            'callback' => [__CLASS__, 'health'],
            'permission_callback' => [__CLASS__, 'authorize'],
        ]);
    }

    public static function authorize($request) {
        $secret = (string) get_option(self::OPTION_KEY, '');
        $provided = (string) $request->get_header('x-sp-history-key');
        return strlen($secret) >= 32 && $provided !== '' && hash_equals($secret, $provided);
    }

    public static function settings_menu() {
        add_options_page('Strike Pulse History', 'Strike Pulse History', 'manage_options', 'sp-option-history-v2', [__CLASS__, 'settings_page']);
    }

    public static function settings_init() {
        register_setting('sp_oh_v2_group', self::OPTION_KEY, [
            'type' => 'string',
            'sanitize_callback' => function($value) { return trim((string) $value); },
            'default' => '',
        ]);
    }

    public static function settings_page() {
        if (!current_user_can('manage_options')) return;
        ?>
        <div class="wrap">
            <h1>Strike Pulse Option History V2</h1>
            <p>Set a private random key of at least 32 characters. Use the exact same value as Render environment variable <code>SP_HISTORY_KEY</code>.</p>
            <form method="post" action="options.php">
                <?php settings_fields('sp_oh_v2_group'); ?>
                <table class="form-table"><tr>
                    <th scope="row"><label for="<?php echo esc_attr(self::OPTION_KEY); ?>">API Secret Key</label></th>
                    <td><input type="password" autocomplete="new-password" class="regular-text" id="<?php echo esc_attr(self::OPTION_KEY); ?>" name="<?php echo esc_attr(self::OPTION_KEY); ?>" value="<?php echo esc_attr(get_option(self::OPTION_KEY, '')); ?>" minlength="32" required /></td>
                </tr></table>
                <?php submit_button('Save API Key'); ?>
            </form>
            <p>API base: <code><?php echo esc_html(rest_url(self::REST_NS . '/')); ?></code></p>
        </div>
        <?php
    }

    private static function fail($message, $status = 400) {
        return new WP_REST_Response(['success' => false, 'error' => $message], $status);
    }

    private static function nullable_number($value, $integer = false) {
        if ($value === null || $value === '') return null;
        if (!is_numeric($value)) return false;
        $n = $integer ? (int) $value : (float) $value;
        return is_finite((float) $n) ? $n : false;
    }

    public static function save($request) {
        global $wpdb;
        $body = $request->get_json_params();
        $rows = isset($body['rows']) && is_array($body['rows']) ? $body['rows'] : [];
        if (!$rows || count($rows) > 1500) return self::fail('rows must contain 1 to 1500 snapshots');
        $observed = isset($body['observedAt']) ? strtotime($body['observedAt']) : time();
        if (!$observed) $observed = time();
        $observed_at = gmdate('Y-m-d H:i:s', $observed);
        $saved = 0;
        $table = self::table();

        foreach ($rows as $row) {
            if (!is_array($row)) continue;
            $symbol = strtoupper(sanitize_text_field($row['symbol'] ?? ''));
            $expiry = sanitize_text_field($row['expiry'] ?? '');
            $type = strtoupper(sanitize_text_field($row['option_type'] ?? $row['optionType'] ?? ''));
            $strike = self::nullable_number($row['strike'] ?? null);
            if (!preg_match('/^[A-Z0-9_-]{1,24}$/', $symbol) || !$expiry || !preg_match('/^(CE|PE)$/', $type) || $strike === false || $strike === null || $strike <= 0) continue;

            $map = [
                'premium' => ['premium', false], 'oi' => ['oi', true], 'oi_change' => ['oi_change', true],
                'volume' => ['volume', true], 'iv' => ['iv', false], 'bid' => ['bid', false],
                'ask' => ['ask', false], 'spread' => ['spread', false], 'spot' => ['spot', false],
            ];
            $values = [];
            foreach ($map as $input => [$column, $integer]) {
                $raw = $row[$input] ?? null;
                if ($input === 'oi_change' && !array_key_exists($input, $row)) $raw = $row['oiChange'] ?? null;
                $value = self::nullable_number($raw, $integer);
                if ($value === false) { $values = null; break; }
                $values[$column] = $value;
            }
            if ($values === null) continue;
            $data = array_merge([
                'symbol' => $symbol, 'expiry' => $expiry, 'strike' => $strike, 'option_type' => $type,
            ], $values, [
                'source' => sanitize_text_field($row['source'] ?? 'unknown'),
                'observed_at' => $observed_at,
            ]);
            $formats = ['%s','%s','%f','%s','%f','%d','%d','%d','%f','%f','%f','%f','%f','%s','%s'];
            $result = $wpdb->replace($table, $data, $formats);
            if ($result !== false) $saved++;
        }
        if ($wpdb->last_error) return self::fail('Database write failed', 500);
        return new WP_REST_Response(['success' => true, 'saved' => $saved, 'received' => count($rows), 'observedAt' => $observed_at], 200);
    }

    public static function read($request) {
        global $wpdb;
        $symbol = strtoupper(sanitize_text_field($request->get_param('symbol') ?? ''));
        $expiry = sanitize_text_field($request->get_param('expiry') ?? '');
        $type = strtoupper(sanitize_text_field($request->get_param('option_type') ?? ''));
        $limit = min(5000, max(1, absint($request->get_param('limit') ?: 500)));
        $where = ['1=1'];
        $args = [];
        if ($symbol) { $where[] = 'symbol = %s'; $args[] = $symbol; }
        if ($expiry) { $where[] = 'expiry = %s'; $args[] = $expiry; }
        if (in_array($type, ['CE','PE'], true)) { $where[] = 'option_type = %s'; $args[] = $type; }
        foreach (['from' => 'observed_at >= %s', 'to' => 'observed_at <= %s'] as $key => $clause) {
            $value = $request->get_param($key);
            if ($value && strtotime($value)) { $where[] = $clause; $args[] = gmdate('Y-m-d H:i:s', strtotime($value)); }
        }
        $sql = 'SELECT symbol, expiry, strike, option_type, premium, oi, oi_change, volume, iv, bid, ask, spread, spot, source, observed_at FROM ' . self::table() . ' WHERE ' . implode(' AND ', $where) . ' ORDER BY observed_at DESC LIMIT %d';
        $args[] = $limit;
        $prepared = $wpdb->prepare($sql, $args);
        $points = $wpdb->get_results($prepared, ARRAY_A);
        if ($wpdb->last_error) return self::fail('Database read failed', 500);
        return new WP_REST_Response(['success' => true, 'count' => count($points), 'points' => $points], 200);
    }

    public static function health() {
        global $wpdb;
        $table = self::table();
        $exists = $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $table)) === $table;
        return new WP_REST_Response(['success' => $exists, 'tableReady' => $exists, 'version' => self::VERSION], $exists ? 200 : 503);
    }
}
register_activation_hook(__FILE__, ['SP_Option_History_V2', 'activate']);
SP_Option_History_V2::init();
