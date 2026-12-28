'use strict';

// Read exchange clock fields directly in Asia/Kolkata. Never parse a locale date
// string back into Date: that silently applies the host machine timezone.
function getNseMarketSession(instant = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', weekday: 'short', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(instant);
  const values = Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  const day = ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 })[values.weekday];
  const minutes = Number(values.hour) * 60 + Number(values.minute);
  const weekday = day >= 1 && day <= 5;
  const open = weekday && minutes >= 555 && minutes < 930;
  const preOpen = weekday && minutes >= 540 && minutes < 555;
  const ist = values.year + '-' + values.month + '-' + values.day + 'T' + values.hour + ':' + values.minute + ':' + values.second + '.000+05:30';
  return { open, preOpen, session: open ? 'LIVE' : preOpen ? 'PRE-OPEN' : 'CLOSED', ist };
}

module.exports = { getNseMarketSession };
