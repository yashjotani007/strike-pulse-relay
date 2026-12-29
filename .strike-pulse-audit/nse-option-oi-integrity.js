'use strict';

function complete(rows, side, field, nonNegative = false) {
  return Array.isArray(rows) && rows.length > 0 && rows.every(row => {
    const value = row?.[side]?.[field];
    return Number.isFinite(value) && (!nonNegative || value >= 0);
  });
}

function total(rows, side, field, nonNegative = false) {
  if (!complete(rows, side, field, nonNegative)) return null;
  return rows.reduce((sum, row) => sum + row[side][field], 0);
}

function maxPain(rows) {
  if (!complete(rows, 'ce', 'oi', true) ||
      !complete(rows, 'pe', 'oi', true) ||
      !rows.every(row => Number.isFinite(row.strike) && row.strike > 0)) return null;
  let best = null, bestLoss = Infinity;
  for (const candidate of rows) {
    let loss = 0;
    for (const row of rows) {
      loss += row.ce.oi * Math.max(0, candidate.strike - row.strike);
      loss += row.pe.oi * Math.max(0, row.strike - candidate.strike);
    }
    if (loss < bestLoss) { bestLoss = loss; best = candidate.strike; }
  }
  return best;
}

function summarize(rows, allRows = rows) {
  const callOI = total(rows, 'ce', 'oi', true);
  const putOI = total(rows, 'pe', 'oi', true);
  const callOIChange = total(rows, 'ce', 'oiChange');
  const putOIChange = total(rows, 'pe', 'oiChange');
  return {
    callOI,
    putOI,
    callOIChange,
    putOIChange,
    pcr: callOI !== null && callOI > 0 && putOI !== null ? putOI / callOI : null,
    maxPain: maxPain(allRows)
  };
}

module.exports = { summarize };
