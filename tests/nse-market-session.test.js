'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getNseMarketSession } = require('../nse-market-session');

const cases = [
  ['Monday 09:00 IST', '2026-12-14T03:30:00.000Z', 'PRE-OPEN'],
  ['Monday 09:14 IST', '2026-12-14T03:44:00.000Z', 'PRE-OPEN'],
  ['Monday 09:15 IST', '2026-12-14T03:45:00.000Z', 'LIVE'],
  ['Monday 15:29 IST', '2026-12-14T09:59:00.000Z', 'LIVE'],
  ['Monday 15:30 IST', '2026-12-14T10:00:00.000Z', 'CLOSED'],
  ['Sunday 10:00 IST', '2026-12-13T04:30:00.000Z', 'CLOSED']
];

for (const [name, instant, expected] of cases) {
  test(name, () => {
    assert.equal(getNseMarketSession(new Date(instant)).session, expected);
  });
}

test('IST timestamp carries an explicit +05:30 offset', () => {
  assert.equal(
    getNseMarketSession(new Date('2026-12-14T03:45:00.000Z')).ist,
    '2026-12-14T09:15:00.000+05:30'
  );
});
