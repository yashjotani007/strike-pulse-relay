'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseLtpPacket } = require('./angel-websocket-v2');

function packet({ mode = 1, exchange = 1, token = '99926000', sequence = 123n, timestamp = 456n, ltp = 2456700 } = {}) {
  const buffer = Buffer.alloc(51);
  buffer.writeUInt8(mode, 0);
  buffer.writeUInt8(exchange, 1);
  buffer.write(token, 2, 25, 'utf8');
  buffer.writeBigUInt64LE(sequence, 27);
  buffer.writeBigUInt64LE(timestamp, 35);
  buffer.writeInt32LE(ltp, 43);
  return buffer;
}

test('parses Angel LTP binary packets and preserves raw paise value', () => {
  assert.deepEqual(parseLtpPacket(packet()), {
    subscription_mode: 1,
    exchange_type: 1,
    token: '99926000',
    sequence_number: '123',
    exchange_timestamp: '456',
    last_traded_price: '2456700'
  });
});

test('parses BSE token packets and zero LTP without coercing zero to null', () => {
  const parsed = parseLtpPacket(packet({ exchange: 3, token: '99919000', ltp: 0 }));
  assert.equal(parsed.exchange_type, 3);
  assert.equal(parsed.token, '99919000');
  assert.equal(parsed.last_traded_price, '0');
});

test('ignores short, non-buffer and non-LTP packets', () => {
  assert.equal(parseLtpPacket(Buffer.alloc(50)), null);
  assert.equal(parseLtpPacket('not a packet'), null);
  assert.equal(parseLtpPacket(packet({ mode: 2 })), null);
});

test('ignores packets without a token', () => {
  assert.equal(parseLtpPacket(packet({ token: '' })), null);
});
