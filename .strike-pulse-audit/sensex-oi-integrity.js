'use strict';

// Preserve unavailable source OI as null. A side total is publishable only when
// every returned strike has a numeric, non-negative OI for that side.
function summarize(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { callOI: null, putOI: null, pcr: null, maxPain: null };
  }

  const complete = side => rows.every(row =>
    Number.isFinite(row?.[side]?.oi) && row[side].oi >= 0
  );
  const callComplete = complete('ce');
  const putComplete = complete('pe');

  const callOI = callComplete
    ? rows.reduce((sum, row) => sum + row.ce.oi, 0)
    : null;
  const putOI = putComplete
    ? rows.reduce((sum, row) => sum + row.pe.oi, 0)
    : null;

  let maxPain = null;
  if (callComplete && putComplete) {
    let bestLoss = Infinity;
    for (const candidate of rows) {
      let loss = 0;
      for (const row of rows) {
        loss += row.ce.oi * Math.max(0, candidate.strike - row.strike);
        loss += row.pe.oi * Math.max(0, row.strike - candidate.strike);
      }
      if (loss < bestLoss) {
        bestLoss = loss;
        maxPain = candidate.strike;
      }
    }
  }

  return {
    callOI,
    putOI,
    pcr: callOI !== null && callOI > 0 && putOI !== null
      ? putOI / callOI
      : null,
    maxPain
  };
}

module.exports = { summarize };
