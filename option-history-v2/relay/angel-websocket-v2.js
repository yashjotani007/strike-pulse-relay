'use strict';

const EventEmitter = require('node:events');
const WebSocket = require('ws');

const STREAM_URL = 'wss://smartapisocket.angelone.in/smart-stream';
const HEARTBEAT_MS = 10000;
const ACTION = Object.freeze({ Subscribe: 1, Unsubscribe: 0 });
const MODE = Object.freeze({ LTP: 1, Quote: 2, SnapQuote: 3, Depth: 4 });
const EXCHANGES = new Set([1, 2, 3, 4, 5, 7, 13]);

function parseLtpPacket(input) {
  if (!Buffer.isBuffer(input) || input.length < 51) return null;
  const subscriptionMode = input.readUInt8(0);
  if (subscriptionMode !== MODE.LTP) return null;

  const token = input.subarray(2, 27).toString('utf8').replace(/\0+$/g, '');
  if (!token) return null;

  return {
    subscription_mode: subscriptionMode,
    exchange_type: input.readUInt8(1),
    token,
    sequence_number: input.readBigUInt64LE(27).toString(),
    exchange_timestamp: input.readBigUInt64LE(35).toString(),
    last_traded_price: input.readInt32LE(43).toString()
  };
}

class WebSocketV2 extends EventEmitter {
  constructor(params = {}) {
    super();
    const { clientcode, jwttoken, apikey, feedtype } = params;
    if (![clientcode, jwttoken, apikey, feedtype].every(value => typeof value === 'string' && value.length > 0)) {
      throw new TypeError('Angel Smart Stream credentials are incomplete');
    }
    this.headers = {
      'x-client-code': clientcode,
      Authorization: jwttoken,
      'x-api-key': apikey,
      'x-feed-token': feedtype
    };
    this.socket = null;
    this.heartbeat = null;
    this.pendingSubscriptions = [];
    this.closedByUser = false;
  }

  connect() {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) return Promise.resolve();
    this.closedByUser = false;
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(STREAM_URL, { headers: this.headers, perMessageDeflate: false });
      this.socket = socket;
      let settled = false;

      socket.once('open', () => {
        settled = true;
        this.heartbeat = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) socket.send('ping');
        }, HEARTBEAT_MS);
        for (const request of this.pendingSubscriptions.splice(0)) this._send(request);
        resolve();
      });

      socket.on('message', (data, isBinary) => {
        if (!isBinary) return;
        const tick = parseLtpPacket(Buffer.from(data));
        if (tick) this.emit('tick', tick);
      });

      socket.on('error', error => {
        this.emit('error', error);
        if (!settled) {
          settled = true;
          reject(error);
        }
      });

      socket.on('close', (code, reason) => {
        this._clearHeartbeat();
        this.emit('close', code, reason);
      });
    });
  }

  fetchData(request) {
    if (!request || ![ACTION.Subscribe, ACTION.Unsubscribe].includes(request.action)) {
      throw new Error('Invalid Action value passed');
    }
    if (![MODE.LTP, MODE.Quote, MODE.SnapQuote, MODE.Depth].includes(request.mode)) {
      throw new Error('Invalid Mode value passed');
    }
    if (!EXCHANGES.has(request.exchangeType)) throw new Error('Invalid Exchange type passed');
    if (!Array.isArray(request.tokens) || request.tokens.length === 0) {
      throw new Error('At least one token is required');
    }
    if (request.mode === MODE.Depth && (request.exchangeType !== 1 || request.tokens.length > 50)) {
      throw new Error('Depth mode requires NSE cash and at most 50 tokens');
    }

    if (this.socket && this.socket.readyState === WebSocket.OPEN) this._send(request);
    else this.pendingSubscriptions.push(request);
  }

  _send(request) {
    const { correlationID, action, mode, exchangeType, tokens } = request;
    const payload = {
      action,
      params: { mode, tokenList: [{ exchangeType, tokens }] }
    };
    if (correlationID) payload.correlationID = correlationID;
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
    }
  }

  _clearHeartbeat() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
  }

  close() {
    this.closedByUser = true;
    this._clearHeartbeat();
    if (this.socket && this.socket.readyState < WebSocket.CLOSING) this.socket.close();
  }
}

module.exports = { WebSocketV2, parseLtpPacket };
