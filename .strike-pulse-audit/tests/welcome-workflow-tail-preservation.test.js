'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const marker = '/* Strike Pulse — Premium Home welcome, once every 24 hours */';
const tailMarker = '/* Strike Pulse — Global API loading layer';

function replaceWelcome(source, block) {
  const start = source.indexOf(marker);
  if (start < 0) throw new Error('welcome marker not found');
  const end = source.indexOf(tailMarker, start + marker.length);
  if (end < 0) throw new Error('welcome/global-loader boundary not found; refusing to truncate strike-pulse.js');
  return source.slice(0, start).trimEnd() + '\n\n' + block + '\n\n' + source.slice(end);
}

test('welcome replacement preserves all modules after the welcome block', () => {
  const source = fs.readFileSync('strike-pulse.js', 'utf8');
  const workflow = fs.readFileSync('.github/workflows/welcome-only-fix.yml', 'utf8');
  const replaced = replaceWelcome(source, '/* test welcome block */');
  assert.ok(replaced.includes('/* test welcome block */'));
  assert.ok(replaced.includes(tailMarker));
  assert.ok(replaced.includes('/* Strike Pulse — Isolated Trade Setup analysis'));
  assert.ok(replaced.includes('/* Strike Pulse — Market Intelligence on the same common root loader */'));
  assert.match(workflow, /tail_marker\s*=\s*['"]\/\* Strike Pulse — Global API loading layer/);
  assert.match(workflow, /suffix\s*=\s*s\[end:\]/);
  assert.match(workflow, /p\.write_text\(prefix \+ block \+ ['"]\\n\\n['"] \+ suffix\)/);
});

test('replacement refuses a file without the global-loader boundary', () => {
  assert.throws(() => replaceWelcome(marker + '\nold welcome only', 'new welcome'), /refusing to truncate/);
});
