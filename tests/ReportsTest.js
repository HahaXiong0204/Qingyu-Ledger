'use strict';

const assert = require('node:assert/strict');
const {build} = require('../app/src/main/assets/reports.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { console.error(name); throw e; }
}

const time = (date, clock = '00:00:00') => new Date(date + 'T' + clock).getTime();
function entry(date, cents = 1, type = 'expense') {
  return Object.freeze({time: typeof date === 'number' ? date : time(date), cents, type});
}
function checkBuckets(r) {
  assert.equal(r.start, r.buckets[0].start);
  assert.equal(r.end, r.next);
  assert.equal(r.prev, r.previousStart);
  for (const key of ['income', 'expense', 'count']) {
    assert.equal(r[key], r.buckets.reduce((s, b) => s + b[key], 0));
  }
  assert.equal(r.income - r.expense, r.balance);
  assert.equal(r.count, r.list.length);
  r.buckets.forEach((b, i) => {
    const end = i + 1 < r.buckets.length ? r.buckets[i + 1].start : r.end;
    assert.ok(b.start < end);
    assert.equal(b.count, b.list.length);
    assert.deepEqual(b.list, r.list.filter(e => e.time >= b.start && e.time < end));
  });
}

process.env.TZ = 'Asia/Shanghai';

test('周一开始，跨年星期日最后一毫秒仍在本周', () => {
  const start = time('2024-12-30'), end = time('2025-01-06');
  const rows = Object.freeze([entry(end, 900), entry(end - 1, 15), entry(start, 42), entry(start - 1, 10)]);
  const r = build(rows, 'week', end - 1, end);
  assert.equal(r.start, start);
  assert.equal(r.until, end);
  assert.equal(r.end, end);
  assert.equal(r.current, false);
  assert.equal(r.days, 7);
  assert.equal(r.buckets.length, 7);
  assert.equal(r.previous.expense, 10);
  assert.equal(r.expense, 57);
  assert.deepEqual(r.list, [rows[1], rows[2]]);
  checkBuckets(r);
});

test('当前周截止今天，对比上周同星期，不混入将来日期', () => {
  const rows = [entry('2025-01-02', 100), entry('2025-01-01', 50), entry('2024-12-26', 60), entry('2024-12-25', 45)];
  const r = build(rows, 'week', time('2024-12-30'), time('2025-01-01', '14:27:00'));
  assert.equal(r.current, true);
  assert.equal(r.days, 3);
  assert.equal(r.previousStart, time('2024-12-23'));
  assert.equal(r.previousUntil, time('2024-12-26'));
  assert.equal(r.previous.expense, 45);
  assert.equal(r.expense, 50);
  assert.equal(r.buckets[2].expense, 50);
  checkBuckets(r);
});

test('月度分单位汇总，排除转账，未分类计入支出，退款计入收入', () => {
  const rows = [
    entry('2025-04-15', 99999999999), entry('2025-04-15', 22, 'income'),
    entry('2025-04-15', 31), entry('2025-04-14', 121, 'transfer'),
    entry('2025-04-12', 90, 'income'), entry('2025-03-31', 1000, 'income'),
    entry('2025-03-03', 101), entry('2025-03-02', 700, 'transfer')
  ];
  const r = build(rows, 'month', time('2025-04-01'), time('2025-05-01'));
  assert.equal(r.days, 30);
  assert.equal(r.count, 4);
  assert.equal(r.activeDays, 2);
  assert.equal(r.expense, 100000000030);
  assert.equal(r.income, 112);
  assert.equal(r.balance, -99999999918);
  assert.deepEqual(r.previous, {count: 2, expense: 101, income: 1000, balance: 899});
  checkBuckets(r);
});

test('当月上期对齐至上月同一日，排除上月剩余天数', () => {
  const now = time('2024-02-29');
  const r = build([entry('2024-01-29', 99), entry('2024-01-30', 10)], 'month', now, now);
  assert.equal(r.previousUntil, time('2024-01-30'));
  assert.equal(r.previous.expense, 99);
  assert.equal(r.days, 29);
  assert.equal(r.buckets.length, 29);
});

test('3 月 31 日对比 2 月，截断至闰年或平年月底', () => {
  for (const y of [2024, 2025]) {
    const now = time(y + '-03-31');
    const r = build([entry(time(y + '-03-01') - 1, 71)], 'month', now, now);
    assert.equal(r.previousUntil, r.start);
    assert.equal(r.previous.expense, 71);
    assert.equal(r.days, 31);
    checkBuckets(r);
  }
});

test('当前年度闰日对齐去年二月底，按自然月分组', () => {
  const now = time('2024-02-29', '11:10:59');
  const r = build([entry('2023-02-28', 7), entry('2023-03-01', 88), entry('2024-02-29', 31), entry('2024-03-01', 11)], 'year', now, now);
  assert.equal(r.days, 60);
  assert.equal(r.previousUntil, time('2023-03-01'));
  assert.equal(r.previous.expense, 7);
  assert.equal(r.buckets.length, 12);
  assert.equal(r.buckets[1].expense, 31);
  assert.equal(r.buckets[2].expense, 0);
  checkBuckets(r);
});

test('完整闰年计 366 天并与完整上年比较', () => {
  const r = build([entry('2023-12-31'), entry('2024-12-31'), entry('2025-01-01')], 'year', time('2024-09-01'), time('2025-01-01'));
  assert.equal(r.days, 366);
  assert.equal(r.previous.count, 1);
  assert.equal(r.previousUntil, r.start);
  assert.equal(r.count, 1);
  assert.equal(r.buckets[11].count, 1);
  checkBuckets(r);
});

test('空账本保留所有图表刻度，周年默认今天起', () => {
  const now = time('2025-04-21', '13:00:00');
  for (const [mode, count] of [['week', 7], ['month', 30], ['year', 12], ['anniversary', 12]]) {
    const r = build([], mode, now, now);
    assert.equal(r.buckets.length, count);
    assert.equal(r.count, 0);
    assert.equal(r.activeDays, 0);
    assert.equal(r.income, 0);
    assert.equal(r.expense, 0);
    assert.equal(r.previous.count, 0);
    if (mode === 'anniversary') {
      assert.equal(r.start, time('2025-04-21'));
      assert.equal(r.anniversaryIndex, 1);
      assert.equal(r.days, 1);
    }
    checkBuckets(r);
  }
});

test('未来周期和对比区间均为空', () => {
  for (const mode of ['week', 'month', 'year', 'anniversary']) {
    const r = build([entry('2024-12-01'), entry('2025-12-01')], mode, time('2025-12-10'), time('2024-12-25'));
    assert.equal(r.days, 0);
    assert.equal(r.until, r.start);
    assert.equal(r.previousUntil, r.previousStart);
    assert.equal(r.count, 0);
    assert.equal(r.previous.count, 0);
    checkBuckets(r);
  }
});

test('周年以首笔收支本地日期起算，忽略更早的转账，不依赖排序', () => {
  const rows = [entry('2025-01-11'), entry('2022-07-02', 50, 'transfer'), entry(time('2023-09-13', '23:59:59'), 80, 'income')];
  const now = time('2025-03-05');
  const r = build(rows, 'anniversary', now, now);
  assert.equal(r.anniversaryIndex, 2);
  assert.equal(r.start, time('2024-09-13'));
  assert.equal(r.end, time('2025-09-13'));
  assert.equal(r.previousUntil, time('2024-03-06'));
  assert.equal(r.previous.income, 80);
  assert.equal(r.buckets[3].count, 1);
  assert.equal(build(rows, 'anniversary', r.prev, now).anniversaryIndex, 1);
  assert.equal(build(rows, 'anniversary', 0, now).start, time('2023-09-13'));
  checkBuckets(r);
});

test('周年月段独立对齐，月底不会逐月漂移', () => {
  const rows = ['2024-01-31','2024-02-28','2024-02-29','2024-03-30','2024-03-31','2025-01-30','2025-01-31'].map(d => entry(d));
  const r = build(rows, 'anniversary', time('2025-01-30'), time('2025-02-01'));
  assert.equal(r.days, 366);
  assert.equal(r.buckets[1].start, time('2024-02-29'));
  assert.equal(r.buckets[2].start, time('2024-03-31'));
  assert.deepEqual(r.buckets.map(b => b.count), [2,2,1,0,0,0,0,0,0,0,0,1]);
  checkBuckets(r);
});

test('2 月 29 日周年平年归到 28 日，下个闰年回到 29 日', () => {
  const rows = [entry('2024-02-29'), entry('2025-02-28'), entry('2028-02-28'), entry('2028-02-29')];
  const d = time('2025-02-28');
  const r = build(rows, 'anniversary', d, d);
  assert.equal(r.days, 1);
  assert.equal(r.anniversaryIndex, 2);
  assert.equal(r.previous.count, 1);
  const leap = build(rows, 'anniversary', time('2028-02-28'), time('2028-03-01'));
  assert.equal(leap.anniversaryIndex, 4);
  assert.equal(leap.end, time('2028-02-29'));
  assert.equal(leap.buckets[11].count, 1);
  assert.equal(build(rows, 'anniversary', leap.next, leap.next).anniversaryIndex, 5);
  checkBuckets(leap);
});

test('夏令时切换周与冬令时切换周保留 7 个本地日期', () => {
  process.env.TZ = 'America/New_York';
  for (const [date, hours] of [['2024-03-10', 23], ['2024-11-03', 25]]) {
    const now = time(date, '23:59:59');
    const r = build([entry(now), entry(time(date))], 'week', now, now);
    assert.equal((r.end - time(date)) / 3600000, hours);
    assert.equal(r.days, 7);
    assert.equal(r.activeDays, 1);
    assert.equal(r.buckets[6].count, 2);
    checkBuckets(r);
  }
  process.env.TZ = 'Asia/Shanghai';
});

console.log('Report tests passed: ' + passed);
