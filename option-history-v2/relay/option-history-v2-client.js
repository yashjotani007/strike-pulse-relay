'use strict';
// Strike Pulse Option History V2 client for the Render relay.
// Accept either the namespace base (/v1) or the explicit /snapshots endpoint.
const configuredUrl = String(process.env.SP_HISTORY_URL || '').replace(/\/$/, '');
const endpoint = configuredUrl && /\/snapshots$/.test(configuredUrl) ? configuredUrl :
  (configuredUrl ? configuredUrl + '/snapshots' : '');
const secret = String(process.env.SP_HISTORY_KEY || '');
const enabled = () => !!(endpoint && secret.length >= 32);

async function request(url, method, body, query = {}) {
  if (!enabled()) throw new Error('Option History V2 is not configured');
  const target = new URL(url);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') target.searchParams.set(key, String(value));
  }
  const response = await fetch(target, {
    method,
    headers: {
      'X-SP-History-Key': secret,
      'Accept': 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.success !== true) {
    throw new Error(data?.error || 'Option History V2 HTTP ' + response.status);
  }
  return data;
}
async function save(rows, observedAt = new Date().toISOString()) {
  if (!Array.isArray(rows) || !rows.length) return { success: true, saved: 0, received: 0 };
  return request(endpoint, 'POST', { rows, observedAt });
}
async function history(filters = {}) { return request(endpoint, 'GET', null, filters); }
async function health() {
  const url = new URL(endpoint);
  url.pathname = url.pathname.replace(/\/snapshots\/?$/, '/health');
  return request(url.toString(), 'GET');
}
module.exports = { enabled, save, history, health };
