'use strict';

const assert = require('node:assert/strict');
const BillReader = require('../app/src/main/assets/bill-reader.js');
const Receipt = require('../app/src/main/assets/receipt.js');

// The same transaction should be categorized identically in a paste and in a statement.
const examples = [
  ['美团', '', '餐饮'], ['京东', '', '购物'], ['京东外卖', '', '餐饮'],
  ['美团酒店', '', '旅行'], ['美团打车', '', '交通'], ['京东健康', '', '医疗'],
  ['美团买药', '', '医疗'], ['美团优选', '', '购物'], ['小象超市', '', '购物'],
  ['京东话费充值', '', '通讯'], ['京东图书', '', '学习'], ['滴滴出行', '', '交通'],
  ['美团', '酒店住宿', '旅行'], ['京东', '外卖午餐', '餐饮'],
  ['京东', '手机话费充值', '通讯'], ['美团', '打车', '交通'],
  ['青屿商行', '订单号：202610123060008', '']
];

async function main() {
  const csv = ['交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号'];
  const expected = [];
  const actual = [];
  for (const [merchant, product, category] of examples) {
    const pasted = Receipt.parse('微信支付凭证\n金额：￥18.50\n商户名称：' + merchant +
      (product ? '\n商品：' + product : ''));
    assert.ok(pasted && pasted.type === 'expense' && pasted.cents === 1850, merchant + product);
    csv.push(['2026-11-20 13:50:00', '商户消费', merchant, product, '支出', '18.50',
      '零钱', '支付成功', 'TEST_' + expected.length].join(','));
    expected.push([merchant, product, category, category, category]);
    actual.push([merchant, product, BillReader.classify('expense', '商户消费', merchant, product), pasted.category]);
  }
  csv.push('2026-11-20 13:51:00,商户消费退款,美团,外卖,收入,18.50,零钱,退款成功,TEST_REFUND',
    '2026-11-20 13:52:00,信用卡还款,京东,信用卡还款,中性,38.00,零钱,还款成功,TEST_REPAY');
  const bill = await BillReader.read(Object.assign(new Blob([csv.join('\n')]),{name:'微信支付账单.csv'}));
  assert.equal(bill.rows.length, examples.length + 2);
  actual.forEach((row, i) => row.push(bill.rows[i].category));
  assert.deepEqual(actual, expected);
  assert.deepEqual(bill.rows.slice(-2).map(r => [r.type, r.category]), [['income', '退款'], ['transfer', '还款']]);
  assert.equal(Receipt.parse('支付宝 已向京东支付18元，点击领3元电费红包。').category, '购物');
  assert.equal(Receipt.parse('支付宝 你有一笔0.01元的支出，点击领3元电费红包。').category, '');
  assert.equal(Receipt.parse('微信支付\n支付成功，金额：￥12306.00').category,'');
  assert.equal(Receipt.parse('支付宝\n京东白条还款成功，金额62.30元').type,'transfer');
  assert.equal(Receipt.parse('微信支付凭证\n支付方式：京东支付\n金额：16.70元').category,'');
  assert.equal(Receipt.parse('微信支付\n支付成功，金额：￥18.50').category, '');
  assert.equal(Receipt.parse('支付宝 京东退款成功，金额：￥18.50').category, '退款');
  assert.equal(Receipt.parse('微信支付 京东信用卡还款成功，金额38元').category, '还款');
  console.log('Platform paste, statement and classification checks passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
