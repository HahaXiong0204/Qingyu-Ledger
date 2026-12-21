'use strict';

// node tools/offline.js          build a single offline HTML file from the Android UI
// node tools/offline.js --test   exercise the browser bridge with an isolated memory store
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

// This function runs inside the HTML file. Nothing in it depends on Node or Android.
function installOffline() {
  const key = 'cn.qingyu.ledger.offline.v1';
  const sourceNames = {wechat:'微信支付', alipay:'支付宝', bank:'银行应用', sms:'银行短信',
    unionpay:'云闪付', manual:'手动记账', ledger:'历史账本'};
  const types = {income:'收入', expense:'支出', transfer:'转账'};
  const maxCents = 99999999999;
  const validKey = value => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
  const known = (table,value) => typeof value === 'string' && Object.prototype.hasOwnProperty.call(table,value);
  const integer = n => Number.isSafeInteger(n) && n > 0;
  const validBudget = n => Number.isSafeInteger(n) && n >= 0 && n <= maxCents;
  const field = text => text == null ? '' : text.trim();
  let book = {next:1, budget:0, hidden:false, customCategories:[], rows:[]};
  function categories(list) {
    const names = new Set();
    return list.map(({type,name,icon})=>{
      if (!known(types,type) || typeof name!=='string' || !name.trim() || [...name].length>12 ||
          name==='待确认' || !/^[a-z]{1,20}$/.test(icon) || names.has(type+'/'+name))
        throw new Error('无效分类');
      names.add(type+'/'+name);
      return {type,name,icon};
    });
  }
  let snapshot = null, blocked = '';

  // Whitelist fields rather than retaining the original file, reference or notification text.
  function entry(r, id, source, importKey) {
    if (!integer(id) || !known(types, r.type) || !integer(r.cents) || r.cents > maxCents ||
        !integer(r.time) || r.time > 8640000000000000 || !known(sourceNames, source) ||
        (source === 'manual' ? importKey !== '' : !validKey(importKey))) throw new Error('无效账单');
    return {id, time:r.time, type:r.type, cents:r.cents, category:field(r.category),
      merchant:field(r.merchant), channel:field(r.channel), note:field(r.note), source,
      importKey:importKey.toLowerCase()};
  }
  // Compact rows reduce the cost of storing a full year of transactions in localStorage.
  function encode({next, budget, hidden, customCategories, rows}) {
    return JSON.stringify({next, budget, hidden, customCategories, rows:rows.map(r => [
      r.id, r.time, r.type, r.cents, r.category, r.merchant, r.channel, r.note, r.source, r.importKey
    ])});
  }
  function decode(text) {
    const {next, budget, hidden, rows, customCategories=[]} = JSON.parse(text);
    if (!integer(next) || !validBudget(budget) || typeof hidden !== 'boolean' || !Array.isArray(rows))
      throw new Error('无效账本');
    const ids = new Set();
    return {next, budget, hidden, customCategories:categories(customCategories), rows:rows.map(values => {
      const [id,time,type,cents,category,merchant,channel,note,source,hash] = values;
      if (ids.has(id) || id >= next) throw new Error('无效编号');
      ids.add(id);
      return entry({time,type,cents,category,merchant,channel,note}, id, source, hash);
    })};
  }
  const unavailable = '浏览器无法保存本地账本，本页暂时只读。请用普通窗口打开文件并允许网站存储。';
  try {
    const store = window.localStorage;
    snapshot = store.getItem(key);
    if (snapshot != null) {
      try { book = decode(snapshot); }
      catch (_) { blocked = '无法读取已有账本。已停止写入，请保留浏览器数据以便恢复。'; }
    } else {
      // Verify real writes on first use. Some browsers expose a read-only store on file://.
      snapshot = encode(book);
      store.setItem(key, snapshot);
      if (store.getItem(key) !== snapshot) blocked = unavailable;
    }
  } catch (_) { blocked = unavailable; }
  if (blocked) window.alert(blocked);

  // One replacement per batch. Do not update the displayed book until storage confirms it.
  function commit(changes) {
    if (blocked) { window.alert(blocked); return false; }
    const candidate = {...book, ...changes};
    try {
      const store = window.localStorage;
      const text = encode(candidate);
      if (store.getItem(key) !== snapshot) {
        window.alert('本地账本已在其他窗口更改或被清除。本次操作未保存，请刷新页面后重试。');
        return false;
      }
      store.setItem(key, text);
      if (store.getItem(key) !== text) throw new Error('读回失败');
      book = candidate;
      snapshot = text;
      return true;
    } catch (error) {
      window.alert(error.name === 'QuotaExceededError'
        ? '浏览器存储空间不足，本次操作未保存。请先导出已有账单，再尝试分批导入。'
        : '浏览器未能确认保存结果，请检查存储权限并刷新页面核对账单。');
      return false;
    }
  }

  function ordered() {
    return book.rows.slice().sort((a,b) => b.time - a.time || b.id - a.id);
  }
  function keys() {
    return book.rows.map(r => r.importKey).filter(Boolean);
  }
  function csv() {
    const pad = n => String(n).padStart(2, '0');
    function quote(value) {
      if (/^[=+@-]/.test(value.trim())) value = "'" + value;
      return '"' + value.replace(/"/g,'""') + '"';
    }
    const lines = ['\ufeff时间,收支,金额（元）,分类,商户或对方,账户,备注,来源'];
    for (const r of ordered()) {
      const d = new Date(r.time);
      const date = [d.getFullYear(), pad(d.getMonth()+1), pad(d.getDate())].join('-');
      const time = pad(d.getHours()) + ':' + pad(d.getMinutes());
      const amount = Math.floor(r.cents/100) + '.' + pad(r.cents%100);
      const fields = [r.category || '待确认', r.merchant, r.channel, r.note, sourceNames[r.source]];
      lines.push([date+' '+time, types[r.type], amount, ...fields.map(quote)].join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }
  window.Ledger = {
    offline:true,
    settings:() => JSON.stringify({budget:book.budget, hidden:book.hidden, customCategories:book.customCategories}),
    saveCategories(json) {
      try { return commit({customCategories:categories(JSON.parse(json))}); }
      catch (_) { return false; }
    },
    rows:() => JSON.stringify(ordered().map(({importKey, ...r}) => ({...r, imported:!!importKey}))),
    importedKeys:() => JSON.stringify(keys()),
    toggle(name, value) { return name === 'hidden' && commit({hidden:!!value}); },
    budget(cents) { return validBudget(cents) && commit({budget:cents}); },
    save(json) {
      try {
        const r = JSON.parse(json);
        const rows = book.rows.slice();
        const id = r.id == null ? 0 : r.id;
        if (id === 0) {
          rows.push(entry(r, book.next, 'manual', ''));
          const next = book.next+1;
          return commit({rows,next}) ? next-1 : 0;
        }
        const at = rows.findIndex(item => item.id === id);
        if (at < 0) return 0;
        rows[at] = entry(r, id, rows[at].source, rows[at].importKey);
        return commit({rows}) ? id : 0;
      } catch (_) { return 0; }
    },
    confirmPending(json,type,category) {
      try {
        const ids = JSON.parse(json);
        const label = field(category);
        if (!Array.isArray(ids) || !ids.every(integer) || !known(types,type) || !label || label.length > 32) return -1;
        const selected = new Set(ids);
        let updated = 0;
        const rows = book.rows.map(r => {
          if (!selected.has(r.id) || r.type !== type || r.category) return r;
          updated++;
          return {...r, category:label};
        });
        if (!updated) return 0;
        return commit({rows}) ? updated : -1;
      } catch (_) { return -1; }
    },
    remove(id) {
      const rows = book.rows.filter(r => r.id !== id);
      return rows.length < book.rows.length && commit({rows});
    },
    importRows(json) {
      try {
        const items = JSON.parse(json);
        if (!Array.isArray(items)) return -1;
        const existing = new Set(keys());
        const batch = [];
        for (const r of items) {
          if (r.source === 'manual') return -1;
          const item = entry(r, book.next+batch.length, r.source, r.importKey);
          if (existing.has(item.importKey)) continue;
          existing.add(item.importKey);
          batch.push(item);
        }
        if (!batch.length) return 0;
        return commit({rows:book.rows.concat(batch), next:book.next+batch.length}) ? batch.length : -1;
      } catch (_) { return -1; }
    },
    exportCsv() {
      try {
        const d = new Date();
        const stamp = [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv()], {type:'text/csv;charset=utf-8'}));
        a.download = '青屿账本-' + stamp + '.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      } catch (_) { window.alert('未能导出账单，请检查浏览器的下载权限。'); }
    }
  };
}

function build() {
  const root = path.resolve(__dirname, '..');
  const read = name => fs.readFileSync(path.join(root,'app/src/main/assets',name),'utf8').replace(/\r\n?/g,'\n');
  const output = path.join(root,'dist','青屿离线账本.html');
  const image = 'data:image/svg+xml;base64,' + Buffer.from(read('island.svg')).toString('base64');
  const sources = new Set(), hashes = [];
  function inline(code) {
    code = code.replace(/\r\n?/g,'\n').replace(/<\/script/gi,'<\\/script');
    new vm.Script(code); // Fail the build before replacing a working file on syntax errors.
    hashes.push("'sha256-" + crypto.createHash('sha256').update(code).digest('base64') + "'");
    return '<script>' + code + '</script>';
  }
  const bridge = inline('(' + installOffline.toString() + ')();');
  const html = read('index.html')
    .replace(/<title>.*?<\/title>/, '<title>青屿离线账本</title>')
    .replace(/<link rel="stylesheet" href="([\w-]+\.css)"\s*\/?>/g, (_,name) => {
      sources.add(name);
      return '<style>' + read(name).replace(/url\((['"]?)island\.svg\1\)/g,'url(' + image + ')') + '</style>';
    })
    .replace(/<script src="([\w-]+\.js)"><\/script>/g, (_,name) => {
      sources.add(name);
      return inline(read(name));
    })
    .replace('<body>', () => '<body>\n' + bridge)
    .replace(/<meta http-equiv="Content-Security-Policy" content="[^"]+">/, () =>
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; connect-src \'none\'; ' +
      'base-uri \'none\'; form-action \'none\'; style-src \'unsafe-inline\'; img-src data:; script-src ' +
      hashes.join(' ') + '">');
  for (const name of ['style.css','reports.css','capture.css','icons.js','reports.js','report-view.js',
      'categories.js','bill-reader.js','receipt.js','reconcile.js','app.js']) {
    if (!sources.has(name)) throw new Error('index.html 缺少 ' + name);
  }
  if (!html.includes(bridge) || !html.includes(image) || !html.includes(hashes.join(' ')) ||
      /<script\s+src=|<link\s+rel="stylesheet"/i.test(html)) throw new Error('请核对 index.html 的资源和安全策略');
  fs.mkdirSync(path.dirname(output), {recursive:true});
  fs.writeFileSync(output, html, 'utf8');
  console.log('已生成 ' + output);
}

function test() {
  const assert = require('node:assert/strict');
  const messages = [];
  let stored = null, quota = false, csv = '';
  const store = {
    getItem() { return stored; },
    setItem(_, value) {
      if (quota) throw Object.assign(new Error(), {name:'QuotaExceededError'});
      stored = value;
    }
  };
  function open(localStorage=store) {
    const window = {localStorage, alert:msg => messages.push(msg)};
    const document = {body:{appendChild(){}}, createElement:()=>({click(){}, remove(){}})};
    vm.runInNewContext('(' + installOffline.toString() + ')();', {window,document,
      Blob:class { constructor(data) { csv = data[0]; } },
      URL:{createObjectURL:()=> 'blob:test'},setTimeout(){}});
    return window.Ledger;
  }
  const source = {time:1800000000000,type:'expense',cents:2045,merchant:'泡泡,"茶"',note:'=测试'};
  const imported = {...source,time:source.time+1,source:'wechat',importKey:'A'.repeat(64),reference:'do-not-save'};
  const l = open();
  assert.equal(l.offline, true);
  assert.equal(l.rows(), '[]');
  assert.equal(l.save(JSON.stringify(source)), 1);
  assert.equal(l.importRows(JSON.stringify([imported,imported])), 1);
  assert.equal(stored.includes(imported.reference), false);
  assert.deepEqual(JSON.parse(l.importedKeys()), ['a'.repeat(64)]);
  assert.ok(l.budget(50000) && l.toggle('hidden',true));
  const again = open();
  assert.deepEqual(JSON.parse(again.settings()), {budget:50000,hidden:true,customCategories:[]});
  const pet={type:'expense',name:'宠物',icon:'paw'};
  assert.equal(again.saveCategories(JSON.stringify([pet,pet])),false);
  assert.equal(again.saveCategories(JSON.stringify([pet])),true);
  assert.deepEqual(JSON.parse(open().settings()).customCategories,[pet]);
  const [first,second] = JSON.parse(again.rows());
  assert.ok(first.id === 2 && first.imported && !first.importKey && !second.imported);
  assert.equal(again.save(JSON.stringify({...first, source:'manual',category:'餐饮'})), 2);
  assert.equal(again.importRows(JSON.stringify([imported])), 0);
  assert.equal(again.importRows(JSON.stringify([{...imported,importKey:'b'.repeat(64)},source])), -1);
  assert.equal(JSON.parse(again.rows()).length, 2);
  again.exportCsv();
  assert.ok(csv.startsWith('\ufeff时间,') && csv.includes('支出,20.45,"餐饮","泡泡,""茶"""') &&
    csv.includes('"\u0027=测试","微信支付"') && !csv.includes(imported.importKey));
  assert.equal(l.remove(1), false); // stale window
  assert.equal(again.remove(2), true);
  assert.equal(again.importedKeys(), '[]');
  assert.equal(again.importRows(JSON.stringify([imported])), 1);
  const historical={...source,source:'ledger',channel:'历史账本',category:'学习',merchant:'教育',importKey:'d'.repeat(64)};
  assert.equal(again.importRows(JSON.stringify([historical])),1);
  assert.equal(JSON.parse(open().rows()).find(r=>r.source==='ledger').note,historical.note);
  assert.equal(again.importRows(JSON.stringify([historical])),0);
  const before = stored;
  quota = true;
  assert.equal(again.saveCategories('[]'), false);
  assert.equal(again.save(JSON.stringify(source)), 0);
  assert.equal(again.importRows(JSON.stringify([{...imported,importKey:'b'.repeat(64)}])), -1);
  assert.equal(stored, before);
  assert.equal(again.rows(), open().rows());
  assert.equal(open(null).save(JSON.stringify(source)), 0);
  stored = '{malformed';
  assert.equal(open().save(JSON.stringify(source)), 0);
  assert.equal(stored, '{malformed');
  assert.ok(messages.some(s=>s.includes('其他窗口')) && messages.some(s=>s.includes('空间不足')) &&
    messages.some(s=>s.includes('只读')) && messages.some(s=>s.includes('停止写入')));
  console.log('离线账本测试通过：增删改、导入去重、重开、隐私、导出、并发冲突及存储失败。');
}

if (process.argv.includes('--test')) test();
else build();
