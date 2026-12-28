'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { getNseMarketSession } = require('../nse-market-session');
const cases = [
  ['pre-open start', '2026-12-28T03:30:00.000Z', 'PRE-OPEN'],
  ['pre-open end', '2026-12-28T03:44:00.000Z', 'PRE-OPEN'],
  ['regular open', '2026-12-28T03:45:00.000Z', 'LIVE'],
  ['regular close boundary', '2026-12-28T10:00:00.000Z', 'CLOSED'],
  ['weekend', '2026-12-27T04:30:00.000Z', 'CLOSED']
];
for (const [name, iso, expected] of cases) test(name, () => assert.equal(getNseMarketSession(new Date(iso)).session, expected));
test('returns explicit IST offset and unchanged instant', () => {
  const result = getNseMarketSession(new Date('2026-12-28T03:45:00.000Z'));
  assert.equal(result.ist, '2026-12-28T09:15:00.000+05:30');
  assert.equal(new Date(result.ist).toISOString(), '2026-12-28T03:45:00.000Z');
});
