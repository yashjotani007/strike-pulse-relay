'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const workflow = fs.readFileSync('.github/workflows/install-live-price-websocket.yml', 'utf8');

test('installer patches the active relay implementation, not the bootstrap', () => {
  assert.match(workflow, /server = Path\\('server-original\\.js'\\)/);
  assert.match(workflow, /needle = '\\\\nupdatePrices\\(\\);\\\\nsetInterval\\(updatePrices,15000\\);'/);
});

test('installer cannot modify main automatically', () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.doesNotMatch(workflow, /push:\\s*branches:\\s*\\[main\\]/);
});

test('SSE event and heartbeat frames use single newline escapes', () => {
  const eventLines = workflow.split('\\n').filter(line => line.includes('res.write(`event: price'));
  const heartbeat = workflow.split('\\n').find(line => line.includes('heartbeat ${Date.now()}'));
  assert.equal(eventLines.length, 2);
  for (const line of eventLines) {
    assert.ok(line.includes('\\\\ndata:'));
    assert.equal(line.includes('\\\\\\\\n'), false);
  }
  assert.ok(heartbeat.includes('\\\\n\\\\n'));
  assert.equal(heartbeat.includes('\\\\\\\\n'), false);
});
