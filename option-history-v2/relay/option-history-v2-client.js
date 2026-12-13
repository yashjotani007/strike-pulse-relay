'use strict';
// Strike Pulse Option History V2 client for the Render relay.
// Configure SP_HISTORY_URL and SP_HISTORY_KEY in the Render environment.
// This module is deliberately isolated and does not change the live option-chain route.
const endpoint = String(process.env.SP_HISTORY_URL || '').replace(/\/$/, '');
const secret = String(process.env.SP_HISTORY_KEY || '');
const enabled = () => !!(endpoint && secret.length >= 32);

async function request(method, body, query = {}) {
  if (!enabled()) throw new Error('Option History V2 is not configured');
  const url = new URL(endpoint);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, {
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
  if (!Array.isArray(rows) || !rows.length) return { success: true, saved: 0 };
  return request('POST', { rows, observedAt });
}

async function history(filters = {}) {
  return request('GET', null, filters);
}

async function health() {
  return request('GET', null, {},);
}

module.exports = { enabled, save, history, health };
