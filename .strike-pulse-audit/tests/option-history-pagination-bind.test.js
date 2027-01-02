'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const storePath = path.resolve(__dirname, '../../option-history-v2/relay/option-history-v2-store.js');
const source = fs.readFileSync(storePath, 'utf8');

test('Option History limit and offset are bound as PostgreSQL parameters', () => {
  assert.match(source, /params\.push\(limit \+ 1, offset\)/);
  assert.match(source, /LIMIT \\$\$\{params\.length - 1\} OFFSET \\$\$\{params\.length\}/);
});
