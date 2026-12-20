'use strict';

// All public boundaries are timestamps. Ranges include their start and exclude their end.
const Reports = (() => {
  function shiftDay(time, offset) {
    const d = new Date(time);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
  }

  // Always use the original day, so Jan 31 -> Feb 28 -> Mar 31.
  function aligned(year, month, day) {
    const last = new Date(year, month + 1, 0).getDate();
    return new Date(year, month, Math.min(last, day)).getTime();
  }

  // Count local calendar days, even when a DST transition makes a day 23 or 25 hours.
  function dayNumber(time) {
    const d = new Date(time);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
  }

  function isCashFlow(row) {
    return row.type === 'expense' || row.type === 'income';
  }

  function period(rows, mode, anchor, now) {
    const d = new Date(anchor), y = d.getFullYear(), m = d.getMonth();
    let boundary, anniversaryIndex;
    if (mode === 'week') {
      const monday = shiftDay(anchor, -((d.getDay() + 6) % 7));
      boundary = i => shiftDay(monday, 7 * i);
    } else if (mode === 'month') {
      boundary = i => new Date(y, m + i, 1).getTime();
    } else if (mode === 'year') {
      boundary = i => new Date(y + i, 0, 1).getTime();
    } else if (mode === 'anniversary') {
      let first = Infinity;
      for (const r of rows) if (isCashFlow(r) && r.time < first) first = r.time;
      const origin = new Date(first === Infinity ? now : first);
      const anniversary = year => aligned(year, origin.getMonth(), origin.getDate());
      const base = Math.max(origin.getFullYear(), y - (anchor < anniversary(y) ? 1 : 0));
      anniversaryIndex = base - origin.getFullYear() + 1;
      boundary = i => anniversary(base + i);
    } else {
      throw new RangeError('未知的报表周期');
    }
    const start = boundary(0), end = boundary(1), prev = boundary(-1);
    const current = start <= now && now < end;
    let until = end, previousUntil = start;
    if (current) {
      until = shiftDay(now, 1);
      const today = new Date(now);
      let sameDay;
      if (mode === 'week') sameDay = shiftDay(now, -7);
      else if (mode === 'month') sameDay = aligned(today.getFullYear(), today.getMonth() - 1, today.getDate());
      else sameDay = aligned(today.getFullYear() - 1, today.getMonth(), today.getDate());
      // A Feb 29 anniversary in a non-leap year can otherwise map outside the prior period.
      previousUntil = Math.min(start, shiftDay(Math.max(prev, sameDay), 1));
    } else if (now < start) {
      until = start;
      previousUntil = prev;
    }
    return {
      start, end, prev, next: end, until, previousStart: prev, previousUntil, current,
      days: dayNumber(until) - dayNumber(start), anniversaryIndex
    };
  }

  function build(rows, mode, anchor, now = Date.now()) {
    const span = period(rows, mode, anchor, now);
    const {start, end, until, previousStart, previousUntil} = span;
    const byMonth = mode === 'year' || mode === 'anniversary';
    const base = new Date(start);
    const slots = byMonth ? 12 : dayNumber(end) - dayNumber(start);
    const buckets = Array.from({length: slots}, (_, i) => ({
      start: byMonth ? aligned(base.getFullYear(), base.getMonth() + i, base.getDate()) : shiftDay(start, i),
      expense: 0, income: 0, count: 0, list: []
    }));
    const previous = {expense: 0, income: 0, balance: 0, count: 0};
    const active = new Set();
    const list = [];
    let expense = 0, income = 0;
    for (const row of rows) {
      if (!isCashFlow(row)) continue;
      const {time, cents, type} = row;
      if (time >= previousStart && time < previousUntil) {
        previous[type] += cents;
        previous.count++;
      }
      if (time < start || time >= until) continue;
      list.push(row);
      active.add(dayNumber(time));
      if (type === 'income') income += cents;
      else expense += cents;
      // At most 31 buckets. Compare real boundaries for variable-length anniversary months.
      let index = buckets.length - 1;
      while (index > 0 && buckets[index].start > time) index--;
      const bucket = buckets[index];
      bucket[type] += cents;
      bucket.count++;
      bucket.list.push(row);
    }
    previous.balance = previous.income - previous.expense;
    return Object.assign(span, {
      count: list.length, income, expense, balance: income - expense, activeDays: active.size,
      previous, list, buckets
    });
  }

  return {build};
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Reports;
