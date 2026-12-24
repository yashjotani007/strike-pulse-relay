'use strict';
// Local Render PostgreSQL adapter. No server-to-server calls to WordPress.
const store = require('./option-history-v2-store');
module.exports = {
  enabled: store.enabled,
  configuredRetentionDays: store.configuredRetentionDays,
  pruneExpired: store.pruneExpired,
  save: store.save,
  history: store.history,
  health: store.health
};
