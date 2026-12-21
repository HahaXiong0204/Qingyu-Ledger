'use strict';
// Reconcile the selected export against the local ledger before any inserts.
const Reconcile = (() => {
 const key=r=>r.type+'/'+r.cents;
 const clean=text=>String(text||'').replace(/[\s·\-—，。:：]/g,'').toLowerCase();
 async function fingerprint(text) {
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
   return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 }
 async function plan(bill,current,known){
   const prior=new Set(known),index=new Map(),used=new Set(),occurrence=new Map();
   const items=[];
   for(const row of current){
     const k=key(row);
     if(!index.has(k))index.set(k,[]);
     index.get(k).push(row);
   }
   let duplicates=0;
   for(let i=0;i<bill.rows.length;i+=64){
     const batch=await Promise.all(bill.rows.slice(i,i+64).map(async r=>{
       const row=Object.assign({},r);
       // No transaction IDs in historical ledgers. Use the exported title and note
       // so two different purchases at the same time remain distinct on reordering.
       const identity=r.source==='ledger'?[r.time,r.merchant,r.note]:r.reference||[r.time,clean(r.merchant)];
       const base=JSON.stringify([r.source,r.type,r.cents,identity]);
       const sequence=occurrence.get(base)||0;
       occurrence.set(base,sequence+1);
       row.importKey=await fingerprint(base+(r.reference?'':'/'+sequence));
       delete row.reference;
       return row;
     }));
     for(const row of batch){
       if(prior.has(row.importKey)){duplicates++;continue}
       prior.add(row.importKey);
       let match=null,score=-1;
       for(const old of index.get(key(row))||[]){
         if(used.has(old.id))continue;
         const dt=Math.abs(old.time-row.time);
         const platform=old.source===row.source||old.channel===row.channel;
         const same=!!clean(row.merchant)&&clean(row.merchant)===clean(old.merchant);
         if(dt>120000 && !(dt<=600000 && (platform||same)))continue;
         const rank=(same?2000000:0)+(platform?1000000:0)+600001-dt;
         if(rank>score){match=old;score=rank}
       }
       if(match)used.add(match.id);
       items.push({row,match,on:!match});
     }
   }
   items.sort((a,b)=>b.row.time-a.row.time);
   return {items,duplicates,skipped:bill.skipped,zero:bill.zero||0,source:bill.source};
 }
 return {plan};
})();
if(typeof module!=='undefined' && module.exports)module.exports=Reconcile;

let billReview=null,reviewPage=0,reviewFilter='new';
const reviewSize=35;
function importSheet(){
 billReview=null;
 sheet('import','导入账单',`<div class="bill-intro"><b>微信支付 · 支付宝 · 历史账本</b>
 <p>选择 XLSX 或 CSV，压缩包请先解压。支持含「账单日期」「记账分类」的六列历史账本。每份不超过 12 MB。</p></div>
 <label class="primary full pick-file mt">${icon('export',18)}选择账单文件<input type="file" id="billFile" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
 <div id="billStatus" role="status" class="fine"></div>
 <p class="fine">文件仅在本机读取。先核对，再补记。疑似重复的交易默认不选，失败或无法识别的交易会跳过。</p>`);
 $('billFile').onchange=async e=>{
   const input=e.target,file=input.files[0],status=$('billStatus');
   if(!file)return;
   input.disabled=true;status.textContent='正在读取并核对账单…';
   try {
     if(!window.crypto || !window.crypto.subtle)throw new Error('当前浏览器不支持账单去重，请使用新版系统浏览器或电脑浏览器。');
     const bill=await BillReader.read(file);
     const plan=await Reconcile.plan(bill,JSON.parse(Ledger.rows()),JSON.parse(Ledger.importedKeys()));
     if($('billFile')!==input)return;
     billReview=plan;reviewPage=0;reviewFilter=plan.items.some(i=>!i.match)?'new':'maybe';
     drawBillReview();
   }catch(error){
     status.textContent=error.message||'读取失败，请检查文件及浏览器版本。';
     status.classList.add('red');input.disabled=false;input.value='';
   }
 };
}
function drawBillReview(){
 const {items,duplicates,skipped,zero,source}=billReview;
 const safe=items.filter(i=>!i.match),maybe=items.filter(i=>i.match);
 const list=reviewFilter==='new'?safe:maybe;
 const pages=Math.ceil(list.length/reviewSize);
 const history=source==='ledger';
 const reasons=[duplicates&&duplicates+' 笔重复',zero&&zero+' 笔零元',skipped>zero&&(skipped-zero)+' 行未识别'].filter(Boolean);
 const header=`<p class="sub">${history?'历史账本':esc(sources[source][0])} · ${reasons.length?'已跳过 '+reasons.join('、'):'无跳过记录'}</p>`+
   (history&&items.length?'<p class="fine">按原表收支统计，标为支出的转账和还款仍计入支出。</p>':'');
 if(!items.length){
   sheet('review','账单核对结果',header+blank('没有新账单','未对本地账本做任何修改',btn('import','选择其他文件','chip')));
   return;
 }
 sheet('review','核对后补记',header+`<div class="review-tabs">${tabs('reviewFilter',{new:'待补记 '+safe.length,maybe:'疑似重复 '+maybe.length},reviewFilter)}</div>
 <div class="between review-controls"><small>${reviewFilter==='new'?'默认选中，可逐笔取消':'同额且时间相近，核对后可选中'}</small>${list.length?btn('reviewAll',list.every(i=>i.on)?'取消全选':'全选','chip'):''}</div>
 <div id="reviewList">${list.slice(reviewPage*reviewSize,(reviewPage+1)*reviewSize).map((item,i)=>{
    const r=item.row,m=item.match;
    return `<label class="bill-check"><input type="checkbox" value="${reviewPage*reviewSize+i}" ${item.on?'checked':''}>
    <div class="grow"><div class="between"><b class="ell">${esc(entryTitle(r))}${!r.category?'<span class="tag">待确认</span>':''}</b><strong class="${r.type}">${signed(r)}${money(r.cents)}</strong></div>
    <small class="ell">${esc(entryDetails(r,dateText(r.time)+' '+timeText(r.time)))}</small>
    ${m?`<div class="possible">账本已有　${dateText(m.time)} ${timeText(m.time)} · ${esc(m.channel)} · ${esc(m.merchant||m.category||types[m.type])}</div>`:''}</div></label>`;
 }).join('')||'<p class="fine">这一组没有记录</p>'}</div>
 ${pages>1?`<div class="between">${btn('reviewPage','上一页','chip',-1,reviewPage===0?'disabled':'')}${reviewPage+1} / ${pages}${btn('reviewPage','下一页','chip',1,reviewPage===pages-1?'disabled':'')}</div>`:''}
 <div class="review-footer"><small id="billTotals"></small><div class="actions">${btn('close','取消','secondary')}${btn('commitBill','确认补记','primary')}</div></div>`);
 $('reviewList').onchange=e=>{list[Number(e.target.value)].on=e.target.checked;billTotals()};
 billTotals();
}
function billTotals(){
 const selected=billReview.items.filter(i=>i.on).map(i=>i.row);
 $('billTotals').textContent='选中 '+selected.length+' 笔　收入 '+money(sum(selected,'income'))+'　支出 '+money(sum(selected,'expense'));
 document.querySelector('[data-action="commitBill"]').disabled=!selected.length;
 const group=billReview.items.filter(i=>Boolean(i.match)===(reviewFilter==='maybe'));
 const all=document.querySelector('[data-action="reviewAll"]');
 if(all)all.textContent=group.every(i=>i.on)?'取消全选':'全选';
}
function billAction(action,k){
 if(action==='import'){importSheet();return}
 if(!billReview)return;
 if(action==='reviewFilter'){reviewFilter=k;reviewPage=0}
 if(action==='reviewPage')reviewPage+=Number(k);
 if(action==='reviewAll'){
   const list=billReview.items.filter(i=>Boolean(i.match)===(reviewFilter==='maybe'));
   const on=!list.every(i=>i.on);
   for(const i of list)i.on=on;
 }
 if(action==='commitBill'){
   const selected=billReview.items.filter(i=>i.on).map(i=>i.row);
   if(!selected.length)return;
   const n=Ledger.importRows(JSON.stringify(selected));
   if(n<0)return toast('导入未完成，请检查账单或可用空间');
   billReview=null;closeSheet();read();
   if(n)month=monthText(selected[0].time);
   setPage('home');
   toast('已补记 '+n+' 笔'+(selected.length>n?'，跳过 '+(selected.length-n)+' 笔重复记录':''));
   return;
 }
 drawBillReview();
}
function refreshDiagnostics(){
 if(Ledger.offline||page!=='mine'&&modal!=='diagnostics')return;
 cfg=JSON.parse(Ledger.settings());
 if(page==='mine')render();
 if(modal==='background')backgroundSheet();
 if(modal!=='diagnostics')return;
 $('diagnosticRows').innerHTML=diagnosticRows();
 $('probeCard').innerHTML=probeCard();
}
function probeCard(){
 const state=!cfg.auto?'off':!cfg.access?'access':!cfg.connected?'disconnected':cfg.probe||'idle';
 const action=(label,k)=>btn('permission',label,'chip mt',k);
 const probe=btn('probe',state==='idle'?'发送自检通知':'重新自检','chip mt');
 const messages={
   idle:['通知已连接','试发一条通知，无需付款，不会记账。',probe],
   checking:['正在自检…','等待青屿接收测试通知，最多 5 秒。',''],
   passed:['已收到自检通知','自检仅验证青屿自己的通知。下方可查看微信和支付宝有没有送达。',probe],
   failed:['未收到自检通知','当前安卓环境没有传回通知。请检查系统权限和后台运行设置。',probe],
   alerts:['需要允许发送通知','只用于发送自检和账单提醒，不影响接收其他应用的通知。',action('允许发送通知','alerts')],
   access:['未授权读取通知','如果系统没有通知使用权入口，青屿就无法通过此接口记账。',action('打开通知使用权','access')],
   disconnected:['监听未连接','请检查系统通知使用权。若系统不支持该接口，可用粘贴识别。',action('检查系统设置','access')],
   off:['自动记账未开启','请先在设置中开启自动记账。',btn('close','返回','chip mt')]
 };
 const [title,desc,button]=messages[state]||messages.idle;
 return `<b>${title}</b><p>${desc}</p>${button}`;
}
function diagnosticRows(){
 const labels={saved:'已入账',pending:'已入账，待确认',recovered:'重连后已补记',recoveredPending:'已补记，待确认',duplicate:'重复通知，已合并',ignored:'未识别为已完成交易',hidden:'未读到通知详情',error:'处理未完成'};
 return Object.entries(sources).map(([key,[name,symbol,color]])=>{
   const s=cfg.diagnostics[key],time=s.time?recentTime(s.time):'';
   const summaryOnly=s.summary && (!s.time || s.summary>s.time+5000);
   const info=!cfg[key]?'此来源已关闭':summaryOnly?dateText(s.summary)+' '+timeText(s.summary)+'　仅收到合并摘要':time?time+'　'+(labels[s.result]||'已收到'):'暂无通知记录';
   return line(name,info,'',`<span class="source" style="color:${color};background:${color}16">${symbol}</span>`);
 }).join('');
}
function diagnostics(){
 cfg=JSON.parse(Ledger.settings());
 sheet('diagnostics','排查漏记',`<div class="bill-intro" id="probeCard" role="status">${probeCard()}</div>
 <h3 class="pref-label">最近收到的通知（包括普通消息）</h3>
 <div id="diagnosticRows">${diagnosticRows()}</div>
 <p class="fine">支付时没有新通知？请检查支付应用的交易提醒和通知详情。鸿蒙原生通知可能无法送达青屿，可导入账单补记。</p>
 <div class="actions">${btn('import','导入账单','secondary')}${btn('new','记一笔','primary')}</div>`);
}
