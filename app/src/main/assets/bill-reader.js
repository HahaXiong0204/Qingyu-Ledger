'use strict';

// Wallet statements and historical ledger exports. No network access.
const BillReader = (() => {
  const MB = 1024 * 1024;
  const MAX_ROWS = 20000;
  const tooLarge = '账单过大，请按较短时间范围分别导出（每份不超过 12 MB、2 万笔）。';
  const invalid = '无法读取 Excel 账单，请重新导出未加密的 XLSX 或 CSV。';
  const unzip = '请先在本机解压，再选择里面的 CSV 或 XLSX 账单。';
  const unsupported = '没有找到可导入的明细。请使用微信或支付宝个人对账单，或含账单日期、分类筛选、记账分类、收支类型、备注、金额的历史账本。';
  class BillError extends Error {}
  function check(condition, message = invalid) {
    if (!condition) throw new BillError(message);
  }

  function csv(bytes) {
    let text;
    try { text = new TextDecoder('utf-8', {fatal:true}).decode(bytes); }
    catch (_) {
      try { text = new TextDecoder('gb18030', {fatal:true}).decode(bytes); }
      catch (_) { throw new BillError('账单编码无法识别，请使用 UTF-8 或 GBK 格式的 CSV。'); }
    }
    check(!text.includes('\0'), '请选择 UTF-8 或 GBK 格式的 CSV 文件。');
    const rows = [];
    let row = [], cell = '', quoted = false, count = 0;
    for (let i = 0; i <= text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i+1] === '"') { cell += '"'; i++; }
          else quoted = false;
        } else if (c != null) cell += c;
      } else if (c === '"' && !cell.trim()) {
        quoted = true;
        cell = '';
      } else if (c === ',' || c === '\r' || c === '\n' || c == null) {
        check(row.length < 128 && ++count <= 400000, tooLarge);
        row.push(cell.trim());
        cell = '';
        if (c !== ',') {
          if (row.some(Boolean)) rows.push(row);
          check(rows.length <= MAX_ROWS + 500, tooLarge);
          row = [];
          if (c === '\r' && text[i+1] === '\n') i++;
        }
      } else cell += c;
      check(cell.length <= 32768, tooLarge);
    }
    check(!quoted, 'CSV 引号不完整，请使用原始导出文件。');
    return rows;
  }

  // Read only workbook metadata, strings, and worksheet parts from the ZIP directory.
  // Stored and deflated entries are size-checked before and during inflation.
  function zip(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = i => view.getUint16(i, true), u32 = i => view.getUint32(i, true);
    let end = bytes.length - 22;
    const min = Math.max(0, end-65535);
    while (end >= min && (u32(end)!==0x06054b50 || end+22+u16(end+20)!==bytes.length)) end--;
    check(end >= min && u16(end+4)===0 && u16(end+6)===0);
    const n = u16(end+10), dir = u32(end+16);
    check(n <= 256 && dir+u32(end+12) <= end);
    const entries = new Map();
    let remaining = 24 * MB;
    for (let k = 0, i = dir; k < n; k++) {
      check(i+46 <= end && u32(i) === 0x02014b50);
      const next = i+46+u16(i+28)+u16(i+30)+u16(i+32);
      check(next <= end);
      const name = new TextDecoder().decode(bytes.subarray(i+46, i+46+u16(i+28)));
      if (/^xl\/(?:workbook|sharedStrings|worksheets\/sheet\d+)\.xml$/.test(name)) {
        check(!entries.has(name));
        check(!(u16(i+8)&1), '请先在本机解密，再选择 XLSX 账单。');
        const size = u32(i+24);
        remaining -= size;
        check(size <= 16*MB && remaining >= 0, tooLarge);
        entries.set(name, {method:u16(i+10), crc:u32(i+16), compressed:u32(i+20), size, offset:u32(i+42)});
      }
      i = next;
    }
    const sheets = [...entries.keys()].filter(s=>s.startsWith('xl/worksheets/'));
    check(sheets.length, unzip);
    async function extract(name) {
      if (!entries.has(name)) return '';
      const {method, crc, compressed, size, offset} = entries.get(name);
      check(offset+30 <= dir && u32(offset)===0x04034b50 && u16(offset+8)===method);
      const pos = offset+30+u16(offset+26)+u16(offset+28);
      check(pos+compressed <= dir && (method===0 || method===8));
      const input = bytes.subarray(pos,pos+compressed);
      let output = input;
      if (method===8) {
        let decoder;
        try { decoder = new DecompressionStream('deflate-raw'); }
        catch (_) { throw new BillError('当前系统暂不支持读取 XLSX，请更新浏览器或系统 WebView，或将账单另存为 CSV。'); }
        const reader = new Blob([input]).stream().pipeThrough(decoder).getReader();
        output = new Uint8Array(size);
        let used = 0;
        for (;;) {
          const {value, done} = await reader.read();
          if (done) break;
          if (used + value.length > size) { await reader.cancel(); throw new BillError(tooLarge); }
          output.set(value,used);
          used += value.length;
        }
        check(used === size);
      }
      check(output.length === size && checksum(output) === crc);
      const xml = new TextDecoder('utf-8',{fatal:true}).decode(output);
      check(!/<!DOCTYPE|<!ENTITY/i.test(xml));
      return xml;
    }
    return {sheets, extract};
  }

  function checksum(bytes) {
    const table = new Uint32Array(256);
    for (let i=0; i<256; i++) {
      let v=i;
      for(let j=0; j<8; j++) v = v&1 ? 0xedb88320 ^ (v>>>1) : v>>>1;
      table[i]=v;
    }
    let crc = 0xffffffff;
    for (const b of bytes) crc = table[(crc^b)&255] ^ (crc>>>8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  // Restricted single-pass XML reader. Only SpreadsheetML text is needed; no external
  // entities, relationship resolution, formula execution, or creation of HTML nodes.
  function unescapeXml(value) {
    const named = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
    return value.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);/g, (_,s) =>
      named[s] || String.fromCodePoint(s[1]==='x' ? parseInt(s.slice(2),16) : Number(s.slice(1))));
  }
  function xmlEvents(xml, onOpen, onClose) {
    const stack = [];
    let pos=0;
    for (;;) {
      const open = xml.indexOf('<',pos);
      if(open < 0) break;
      if (xml.startsWith('<!--',open)) {
        const comment = xml.indexOf('-->',open+4);
        check(comment >= 0);
        pos = comment+3;
        continue;
      }
      const close = xml.indexOf('>',open+1);
      check(close>=0 && close-open <= 65536);
      const tag = xml.slice(open+1,close).trim();
      const match = /^\/?(?:[\w.-]+:)?([\w.-]+)/.exec(tag);
      if (match) {
        const name=match[1];
        if (tag.startsWith('/')) {
          check(stack.pop() === name);
          onClose(name, xml.slice(pos,open));
        } else {
          onOpen(name,tag);
          if (tag.endsWith('/')) onClose(name,'');
          else stack.push(name);
          check(stack.length <= 80);
        }
      } else check(tag.startsWith('?'));
      pos=close+1;
    }
    check(!stack.length);
  }
  function strings(xml) {
    const list=[];
    let text='', reading=false, phonetic=false;
    xmlEvents(xml,name=>{
      if(name==='si') { text=''; reading=true; }
      if(name==='rPh') phonetic=true;
    },(name,value)=>{
      if(name==='t' && reading && !phonetic) text+=unescapeXml(value);
      if(name==='rPh') phonetic=false;
      if(name==='si') {
        check(list.length < 300000 && text.length <= 32768,tooLarge);
        list.push(text);
        reading=false;
      }
    });
    return list;
  }
  function worksheet(xml,shared) {
    const rows=[];
    let row=null,col=-1,kind='',value='',cell=false,phonetic=false,chars=0;
    xmlEvents(xml,(name,tag)=>{
      if(name==='row') { row=[]; col=-1; }
      if(name==='c' && row) {
        const ref=/\sr=["']([A-Z]+)\d+["']/.exec(tag);
        col = ref ? [...ref[1]].reduce((a,c)=>a*26+c.charCodeAt(0)-64,0)-1 : col+1;
        kind=(/\st=["'](\w+)["']/.exec(tag)||[])[1]||'';
        cell=true; value='';
      }
      if(name==='rPh') phonetic=true;
    },(name,text)=>{
      if(name==='rPh') phonetic=false;
      if(cell && (name==='v' || (name==='t' && !phonetic))) value+=unescapeXml(text);
      if(name==='c' && cell) {
        cell=false;
        if (kind==='s' && value!=='') {
          check(/^\d+$/.test(value) && +value<shared.length);
          value=shared[+value];
        }
        if (col<128 && value!=='') {
          chars+=value.length;
          check(value.length<=32768 && chars <= 12*MB,tooLarge);
          row[col]=value.trim();
        }
      }
      if(name==='row' && row) {
        if(row.some(Boolean))rows.push(row);
        check(rows.length<=MAX_ROWS+500,tooLarge);
        row=null;
      }
    });
    return rows;
  }

  // Excel serial numbers represent local wall time, not UTC instants.
  function readTime(raw,epoch1904) {
    if (/^\d{4,5}(?:\.\d+)?$/.test(raw)) {
      const d=new Date(Date.UTC(epoch1904?1904:1899,epoch1904?0:11,epoch1904?1:30)+Math.round(Number(raw)*86400)*1000);
      if(d.getUTCFullYear()<1970)return 0;
      return new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),d.getUTCHours(),d.getUTCMinutes(),d.getUTCSeconds()).getTime();
    }
    const m=/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[ T]+(\d{1,2}):(\d\d)(?::(\d\d)(?:\.\d+)?)?)?$/.exec(raw);
    if(!m)return 0;
    const d=new Date(+m[1],+m[2]-1,+m[3],+m[4]||0,+m[5]||0,+m[6]||0);
    return d.getFullYear()===+m[1] && d.getMonth()===+m[2]-1 && d.getDate()===+m[3]
      && d.getHours()===(+m[4]||0) && d.getMinutes()===(+m[5]||0) && d.getSeconds()===(+m[6]||0)?d.getTime():0;
  }
  function readMoney(raw,invalidValue=0) {
    const normalized=raw.normalize('NFKC').replace(/\s/g,'');
    const m=/^(?:[+-]?(?:人民币|CNY|¥)?|(?:人民币|CNY|¥)[+-])(\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(?:\.(\d{1,2})0*)?元?$/.exec(normalized);
    if(!m)return invalidValue;
    return Number(m[1].replace(/,/g,''))*100 + Number(((m[2]||'')+'00').slice(0,2));
  }
  const expenseRules=typeof module!=='undefined'&&module.exports?require('./categories.js'):ExpenseRules;
  function classify(type,kind,merchant,product) {
    if(type==='income') {
      const description=kind+' '+product;
      if(/工资|薪资|薪酬|代发薪/.test(description))return '工资';
      if(/奖金|年终奖/.test(description))return '奖金';
      if(/分红|利息|理财收益|余额宝收益|零钱通收益/.test(description))return '理财';
      if(/红包/.test(description))return '红包';
      if(/收款|收钱/.test(description))return '收款';
      return '';
    }
    return type==='expense'?expenseRules.classify(merchant,kind,product):'';
  }
  function cleanName(raw) {
    if(raw.length>256 || /^(?:\/|-+|无|未知|微信支付|支付宝)$/.test(raw) || /^[=+@-]/.test(raw))return '';
    const value=raw.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,' ')
      .replace(/\S+@\S+|\d[\d *-]{6,}\d|https?:\/\/\S+/gi,'').replace(/\s+/g,' ').trim();
    return Array.from(value).slice(0,30).join('');
  }
  function cleanRef(raw) {
    const text=raw.replace(/^['\x60]/,'').replace(/^="([^"]+)"$/,'$1').trim();
    if(/^\d+(?:\.\d+)?e[+-]?\d+$/i.test(text))return '';
    return /^[A-Za-z0-9_:-]{3,128}$/.test(text)?text:'';
  }
  function headings(table) {
    for(let index=0;index<Math.min(200,table.length);index++) {
      const cells=table[index].map(c=>c.normalize('NFKC').replace(/[\s\ufeff]/g,''));
      const key=(...names)=>cells.findIndex(c=>names.includes(c));
      // A saved ledger has no payment status. Only accept its distinct six-column
      // schema, never a wallet export whose status column is missing.
      const history={time:key('账单日期'),group:key('分类筛选'),kind:key('记账分类'),
        dir:key('收支类型'),note:key('备注'),amount:key('金额','金额(元)')};
      if(cells.filter(Boolean).length===6 && Object.values(history).every(i=>i>=0))
        return {index,columns:history,source:'ledger'};
      const columns={
        time:key('交易时间','付款时间'),fallback:key('交易创建时间'),
        kind:key('交易类型','交易分类','类型'), merchant:key('交易对方','对方名称'),
        product:key('商品','商品说明','商品名称'),dir:key('收/支','收支','收支类型'),
        amount:key('金额(元)','金额','交易金额(元)','交易金额'),
        status:key('当前状态','交易状态'),ref:key('交易单号','交易订单号','交易号')
      };
      if(Math.max(columns.time,columns.fallback)<0 || columns.dir<0 || columns.amount<0 || columns.status<0)continue;
      const preamble=table.slice(0,index).map(r=>r[0]||'').join('\n');
      let source='';
      if(key('当前状态','交易单号')>=0 || preamble.includes('微信支付'))source='wechat';
      else if(key('交易分类','交易订单号','交易号','对方账号','收/付款方式','商品说明')>=0 || preamble.includes('支付宝'))source='alipay';
      else if(key('交易类型')>=0)source='wechat';
      if(source)return {index,columns,source};
    }
    return null;
  }
  const historyExpense=new Map(Object.entries({
    餐饮:'餐饮',购物:'购物',交通:'交通',通讯:'通讯',医疗:'医疗',娱乐:'娱乐',旅行:'旅行',
    住房:'居家',居家:'居家',生活日用:'居家',教育:'学习',学习:'学习',人情:'人情',人情社交:'人情',
    红包:'人情',美容:'购物',转账:'其他',还款:'其他',借出:'其他',投资:'其他',其他:'其他'
  }));
  const historyIncome=new Map(Object.entries({
    薪资:'工资',工资:'工资',奖金:'奖金',理财:'理财',收转账:'收款',收款:'收款',
    收红包:'红包',红包:'红包',退款:'退款',其他:'其他'
  }));
  function historyRows(table,head,epoch1904) {
    const {index,columns,source}=head,rows=[];
    let skipped=0,zero=0;
    for(let i=index+1;i<table.length;i++){
      const row=table[i],field=k=>(row[columns[k]]||'').trim();
      if(!row.some(Boolean)||field('time')==='账单日期')continue;
      if(/^(?:总计|合计|共\s*\d+\s*笔)/.test(field('time')))break;
      check(rows.length+skipped<MAX_ROWS,tooLarge);
      const time=readTime(field('time'),epoch1904),cents=readMoney(field('amount'),null);
      const direction=field('dir');
      const type=direction==='支出'?'expense':direction==='收入'?'income':'';
      if(!type||!(time>0)||!cents){
        if(cents===0)zero++;
        skipped++;
        continue;
      }
      // Preserve the export's direction even for transfers marked as expenses.
      // Display its original subcategory as the entry title, not a guessed shop.
      const group=field('group'),kind=field('kind')||group,note=field('note');
      const mapping=type==='income'?historyIncome:historyExpense;
      const category=mapping.get(group)||mapping.get(kind)||classify(type,group,kind,note)||'其他';
      rows.push({type,cents,time,channel:'历史账本',source,category,merchant:kind,note,reference:''});
    }
    return {rows,source,skipped,zero};
  }
  function transaction(row,columns,source,epoch1904) {
    const get=field=>(row[columns[field]]||'').trim();
    const time=readTime(get('time'),epoch1904) || readTime(get('fallback'),epoch1904);
    const cents=readMoney(get('amount'));
    if(!cents||!(time>0))return null;
    const kind=get('kind'),product=get('product'),merchant=cleanName(get('merchant'));
    const state=get('status').replace(/\s/g,'');
    if(!/^(?:交易成功|交易完成|成功|支付成功|付款成功|收款成功|收钱成功|已完成|已支付|已付款|已收款|已收钱|已到账|到账成功|已入账|转账成功|转入成功|还款成功|已还款|已存入零钱|已转入零钱|已存入余额|已领取|已发放|对方已收款|对方已收钱|对方已领取|已全额收款|已全额收钱|已退款|退款成功|已退还|已退回|退款完成)$/.test(state))return null;
    const direction=get('dir');
    let type=direction==='收入'?'income':direction==='支出'?'expense':'';
    let category='';
    const refund=/退款|退回|退还/.test(kind) || /^(?:退款成功|退款完成|已退还|已退款|已退回)$/.test(state);
    const repay=/信用卡还款|花呗还款|借呗还款|白条还款|月付还款|还信用卡|^还款$/.test(kind) ||
      /^(?:信用卡还款|花呗还款|借呗还款|白条还款|月付还款|还信用卡)/.test(product) || /^(?:还款成功|已还款)$/.test(state);
    if(refund) {
      // Refunded purchase rows are not a second credit. Only import a refund entry.
      if(type==='expense' || (!type && !/退款|退回|退还/.test(kind) && !/^退款(?:成功|完成)$/.test(state)))return null;
      type='income'; category='退款';
    } else if(repay) {
      type='transfer'; category='还款';
    } else {
      if(!type || /提现|充值到零钱|零钱充值|余额充值|余额转入|余额转出|余额宝转[入出]|零钱通转[入出]|理财申购|理财赎回|内部转账|本人账户|^(?:余额|零钱|账户余额|可用余额)$/.test(kind))return null;
      category=classify(type,kind,merchant,product);
    }
    return {type,cents,time,channel:source==='wechat'?'微信支付':'支付宝',source,category,merchant,note:'',reference:cleanRef(get('ref'))};
  }
  function parseTable(table,epoch1904=false) {
    const head=headings(table);
    if(!head)return null;
    if(head.source==='ledger')return historyRows(table,head,epoch1904);
    const {index,columns,source}=head;
    const rows=[];
    let skipped=0;
    for(let i=index+1;i<table.length;i++) {
      const row=table[i],first=(row[0]||'').trim();
      if(/^(?:[-=]{4}|总计|合计|总笔数|共\s*\d+\s*笔|交易记录明细列表结束|说明[:：])/.test(first))break;
      if(!row.some(Boolean) || first==='交易时间' || !(row[columns.amount]||row[columns.status]||row[columns.time]))continue;
      const entry=transaction(row,columns,source,epoch1904);
      if(entry)rows.push(entry);
      else skipped++;
      check(rows.length+skipped<=MAX_ROWS, tooLarge);
    }
    return {rows,skipped,source};
  }
  async function read(file) {
    check(file && file.size,'请选择非空的账单文件。');
    check(file.size<=12*MB,tooLarge);
    const name=file.name||'';
    check(!/\.(?:zip|rar|7z)$/i.test(name),unzip);
    check(!/\.xls$/i.test(name),'请另存为 XLSX 或 CSV 格式后再导入。');
    try {
      const buffer=typeof file.arrayBuffer==='function' ? await file.arrayBuffer() : await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(new BillError('无法读取文件，请检查本机文件权限。'));
        reader.readAsArrayBuffer(file);
      });
      const bytes=new Uint8Array(buffer);
      check(bytes.length<=12*MB,tooLarge);
      if(bytes[0]===80 && bytes[1]===75) {
        const archive=zip(bytes);
        const wb=await archive.extract('xl/workbook.xml');
        const epoch1904=/\bdate1904=["'](?:1|true)["']/.test(wb);
        const shared=strings(await archive.extract('xl/sharedStrings.xml'));
        for(const sheet of archive.sheets) {
          const result=parseTable(worksheet(await archive.extract(sheet),shared),epoch1904);
          if(result)return result;
        }
      } else {
        check(!/\.xlsx$/i.test(name));
        const result=parseTable(csv(bytes));
        if(result)return result;
      }
      throw new BillError(unsupported);
    } catch(error) {
      if(error instanceof BillError)throw error;
      throw new BillError(invalid);
    }
  }
  return {read,classify};
})();
if (typeof module !== 'undefined' && module.exports) module.exports=BillReader;
