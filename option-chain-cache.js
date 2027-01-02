'use strict';

function createBoundedTtlCache(options = {}) {
  const ttlMs = options.ttlMs ?? 5000;
  const maxEntries = options.maxEntries ?? 100;
  const now = typeof options.now === 'function' ? options.now : Date.now;
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 1) throw new Error('ttlMs must be a positive safe integer');
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1) throw new Error('maxEntries must be a positive safe integer');

  const entries = new Map();

  function pruneExpired() {
    const current = now();
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= current) entries.delete(key);
    }
  }

  return {
    get(key) {
      pruneExpired();
      const entry = entries.get(key);
      if (!entry) return undefined;
      // Refresh LRU position without extending the original TTL.
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },
    set(key, value) {
      pruneExpired();
      entries.delete(key);
      entries.set(key, { value, expiresAt: now() + ttlMs });
      while (entries.size > maxEntries) {
        entries.delete(entries.keys().next().value);
      }
    },
    clear() {
      entries.clear();
    },
    get size() {
      pruneExpired();
      return entries.size;
    }
  };
}

module.exports = { createBoundedTtlCache };
