'use strict';

// Run with node tools/preview.js. This file and its sample data stay outside the APK.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const asset = name => fs.readFileSync(path.join(root, 'app/src/main/assets', name), 'utf8');
const output = path.join(root, 'dist', '收支总结体验.html');

// Runs in the exported page. Generate a stable history relative to the reader's local day.
function installPreview() {
  const now = Date.now(), today = new Date(now);
  const start = new Date(today.getFullYear(), today.getMonth() - 33, 6);
  const samples = [];
  const channels = {wechat: '微信支付', alipay: '支付宝', bank: '银行卡', sms: '信用卡', unionpay: '云闪付'};
  const restaurants = ['青屿面包店', '小禾食堂', '桥西面馆', '午间便当', '山岚咖啡', '一碗馄饨'];
  const leisure = ['星空影城', '城市游泳馆', '小剧场', '周末羽毛球'];
  const shops = ['街角便利店', '生鲜超市', '四季果蔬', '生活百货'];
  for (const day = new Date(start); day <= today; day.setDate(day.getDate() + 1)) {
    const y = day.getFullYear(), m = day.getMonth(), d = day.getDate(), w = day.getDay();
    let seed = Math.imul(y * 10000 + (m + 1) * 100 + d, 2654435761) >>> 0;
    function random(n) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return Math.floor(seed / 4294967296 * n);
    }
    const pick = values => values[random(values.length)];
    const wallet = () => pick(['wechat', 'alipay', 'wechat', 'sms', 'unionpay']);
    function add(hour, type, cents, category, merchant, source) {
      const time = Math.min(now, new Date(y, m, d, hour, random(60)).getTime());
      samples.push({id:samples.length+1, type, cents, time, category, merchant, source,
        channel:channels[source], note:''});
    }
    if (d === 1) add(9, 'income', 830000 + (y - start.getFullYear()) * 40000 + random(30)*1000, '工资', '工资入账', 'bank');
    if (d === 3) add(10, 'expense', 235000, '居家', '房租', 'bank');
    if (d === 8) add(17, 'expense', 5900, '通讯', '手机月租', 'alipay');
    if (d === 12 && m % 3 === 2) add(14, 'income', 85000 + random(21)*5000, '奖金', '季度奖金', 'bank');
    if (d === 14) add(21, 'expense', 9700 + random(1350)*10, '居家', '水电燃气', 'wechat');
    if (d === 17) add(11, 'transfer', 70000 + random(58000), '还款', '信用卡还款', 'bank');
    if (d === 19) add(15, 'income', 3000 + random(8800), '退款', '商品退款', 'alipay');
    if (d === 23 && m % 4 === 1) add(19, 'expense', 56000 + random(320)*100, '旅行', '周末短途游', 'alipay');
    if (d === 26) add(8, 'income', 1200 + random(3500), '理财', '理财收益', 'bank');
    if (w === 5 && random(4)) add(20, 'income', 3200 + random(450)*10, '收款', '聚餐分摊', 'wechat');
    if (now - day > 8*86400000 && random(9) === 0) continue;
    add(12, 'expense', 1300 + random(325)*10, '餐饮', pick(restaurants), wallet());
    if (w !== 0 && w !== 6) {
      if (random(3)) add(8, 'expense', 300 + random(5)*100, '交通', '地铁乘车码', 'alipay');
      if (!random(7)) add(19, 'expense', 1900 + random(240)*10, '交通', '网约车', 'wechat');
    } else {
      if (random(3)) add(17, 'expense', 3600 + random(118)*100, '娱乐', pick(leisure), wallet());
      if (!random(3)) add(14, 'expense', 2200 + random(50)*100, '学习', '湖畔书店', wallet());
    }
    if (!random(3)) add(18, 'expense', 1450 + random(1360)*10, '购物', pick(shops), wallet());
    if (!random(4)) add(19, 'expense', 1900 + random(430)*10, '餐饮', '巷口小馆', wallet());
  }
  samples.sort((a, b) => b.time - a.time || b.id - a.id);
  const history = JSON.stringify(samples);
  const settings = {budget:640000, hidden:false};
  window.Ledger = {
    settings: () => JSON.stringify(settings),
    rows: () => history,
    toggle(key, value) { if (key === 'hidden') settings.hidden = Boolean(value); }
  };
  document.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const {action, arg} = button.dataset;
    if (['edit', 'new', 'delete', 'remove', 'save', 'budget', 'saveBudget', 'resetBudget', 'page'].includes(action)
        || (action === 'toggle' && arg !== 'hidden')) {
      event.stopImmediatePropagation();
      toast('示例仅供查看，账单和预算可在手机上修改');
    }
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !document.getElementById('layer').hidden) closeSheet();
  });
}

const app = asset('app.js');
const entry = /\bappRefresh\(\);\s*$/;
if (!entry.test(app)) throw new Error('app.js 的启动入口已变化，请核对预览入口。');
const scripts = [
  asset('icons.js'), asset('reports.js'), asset('report-view.js'),
  '(' + installPreview.toString() + ')();',
  app.replace(entry, "page='stats';appRefresh();"),
  "document.getElementById('previewLogo').innerHTML=icon('logo',23);"
].map(source => '<script>' + source.replace(/<\/script/gi, '<\\/script') + '</script>');
const island = Buffer.from(asset('island.svg')).toString('base64');
const css = [asset('style.css'),asset('reports.css')].join('\n')
  .replace(/url\((['"]?)island\.svg\1\)/g, 'url(data:image/svg+xml;base64,' + island + ')');
const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f6f8f7">
<title>青屿记账 · 收支总结互动示例</title>
<style>
${css}
#page{padding-bottom:38px}
#nav,button[data-action=budget],button[data-action=new]{display:none}
.preview-label{max-width:620px;margin:auto;display:flex;align-items:center;justify-content:space-between;gap:5px;flex-wrap:wrap;padding:16px 17px 8px}
.preview-label strong{font-size:14px;color:#116357;display:flex;gap:7px;align-items:center}
.preview-label small{font-size:12px;color:#54766f}
@media(max-width:360px){.preview-label{padding:12px 12px 6px}}
@media(hover:hover){button:hover{filter:brightness(.93)}}
</style>
</head>
<body>
<aside class="preview-label"><strong><span id="previewLogo"></span>青屿记账 · 互动示例</strong><small>虚构数据，不会写入手机</small></aside>
<main id="page"></main>
<nav id="nav" hidden></nav>
<div id="layer" hidden><section id="sheet" role="dialog" aria-modal="true"></section></div>
<div id="notice" role="status" hidden></div>
${scripts.join('\n')}
</body>
</html>
`;
fs.mkdirSync(path.dirname(output), {recursive:true});
fs.writeFileSync(output, html, 'utf8');
console.log('已生成 ' + output);
