'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const workflow = fs.readFileSync('.github/workflows/install-live-price-websocket.yml', 'utf8');
const tick = String.fromCharCode(96);

test('installer patches the active relay implementation, not the bootstrap', () => {
  assert.ok(workflow.includes("server = Path('server-original.js')"));
  assert.ok(workflow.includes("needle = '\\nupdatePrices();\\nsetInterval(updatePrices,15000);'"));
});

test('installer cannot modify main automatically', () => {
  assert.ok(workflow.includes('workflow_dispatch:'));
  assert.equal(workflow.includes('push:\n    branches: [main]'), false);
});

test('SSE event and heartbeat frames use single newline escapes', () => {
  const eventLines = workflow.split('\n').filter(line => line.includes('res.write(' + tick + 'event: price'));
  const heartbeat = workflow.split('\n').find(line => line.includes('heartbeat 1798428083837'));
  assert.ok(eventLines.length >= 1);
  for (const line of eventLines) {
    assert.ok(line.includes('\\ndata:'));
    assert.equal(line.includes('\\\\n'), false);
  }
  assert.ok(heartbeat.includes('\\n\\n'));
  assert.equal(heartbeat.includes('\\\\n'), false);
});
