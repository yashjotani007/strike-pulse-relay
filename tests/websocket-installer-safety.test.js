'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const workflow = fs.readFileSync('.github/workflows/install-live-price-websocket.yml', 'utf8');

test('installer patches the active relay implementation, not the bootstrap', () => {
  assert.ok(workflow.includes("server = Path('server-original.js')"));
  assert.ok(workflow.includes('git add server-original.js strike-pulse.js package.json'));
  assert.ok(workflow.includes("needle = '\\nupdatePrices();\\nsetInterval(updatePrices,15000);'"));
});

test('installer cannot modify main automatically', () => {
  assert.ok(workflow.includes('workflow_dispatch:'));
  assert.equal(workflow.includes('push:\n    branches: [main]'), false);
});

test('SSE event and heartbeat frames use single newline escapes', () => {
  assert.ok(workflow.includes('event: price\\ndata:'));
  assert.ok(workflow.includes('heartbeat ' + '$' + '{Date.now()}\\n\\n'));
  assert.equal(workflow.includes('event: price\\\\ndata:'), false);
  assert.equal(workflow.includes('heartbeat ' + '$' + '{Date.now()}\\\\n'), false);
});
