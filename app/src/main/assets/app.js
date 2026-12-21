'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const types = {expense:'支出',income:'收入',transfer:'转账'};
const cats = {expense:'餐饮 购物 交通 居家 娱乐 医疗 学习 人情 旅行 通讯 其他'.split(' '),
 income:'工资 奖金 理财 收款 退款 红包 其他'.split(' '),transfer:['还款','转账']};
const sources={wechat:['微信支付','微','#159863'],alipay:['支付宝','支','#1975D3'],bank:['银行卡与信用卡','卡','#B66734'],sms:['银行短信通知','信','#577F9B'],unionpay:['云闪付','云','#C14A4A']};
const pad=n=>String(n).padStart(2,'0');
const dateText=t=>{const d=new Date(t);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
const timeText=t=>{const d=new Date(t);return pad(d.getHours())+':'+pad(d.getMinutes())};
const monthText=t=>dateText(t).slice(0,7);
const monthName=m=>m.slice(0,4)+'年'+Number(m.slice(-2))+'月';
const dayName=d=>d===dateText(Date.now())?'今天':d===dateText(new Date(new Date().setHours(-12)))?'昨天':('周'+'日一二三四五六'[new Date(d+'T12:00').getDay()]);
const signed=r=>r.type==='income'?'+':r.type==='expense'?'−':'';
const sum=(list,type)=>list.reduce((n,r)=>n+(r.type===type?r.cents:0),0);
const num=n=>(n/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const money=n=>cfg.hidden?'••••':num(n);
const parseMoney=str=>/^\d{1,9}(\.\d{0,2})?$/.test(str)?Math.round(Number(str)*100):NaN;
const btn=(act,label,cl='',arg='',extra='')=>`<button type="button" class="${cl}" data-action="${act}" data-arg="${esc(arg)}" ${extra}>${label}</button>`;
const ico=(act,name,label,arg='')=>btn(act,icon(name,22),'ico',arg,`aria-label="${label}"`);
const tabs=(act,choices,current)=>`<div class="tabs">${Object.entries(choices).map(([key,val])=>btn(act,val,current===key?'on':'',key)).join('')}</div>`;
const sw=(key,on=cfg[key])=>btn('toggle','<i></i>','toggle '+(on?'on':''),key,`role="switch" aria-checked="${!!on}" aria-label="${esc((sources[key]||[])[0]||({auto:'自动记账',background:'后台常驻',prompt:'用途不明时弹窗',promptAll:'已分类也提醒',hidden:'隐藏金额',platforms:'平台通知辅助分类'})[key]||key)}"`);
const item=(name,title,sub,act,arg='',status='')=>btn(act,`<span class="badge">${icon(name)}</span><div class="grow"><b>${title}</b>${sub?'<small>'+sub+'</small>':''}</div><span class="status">${status}${icon('next',16)}</span>`,'row',arg);
const line=(title,sub,action,start='')=>`<div class="row">${start}<div class="grow"><b>${title}</b>${sub?'<small>'+sub+'</small>':''}</div>${action}</div>`;
const closeBtn=()=>ico('close','close','关闭');
const moneyStyle=(s,base,width)=>s.length>width?`style="font-size:${Math.max(11,Math.floor(base*width/s.length))}px"`:'';
let rows=[],cfg={},page='home',month=monthText(Date.now()),filter='all',day='',statType='expense',modal='',draft,bankList=[],year,calMonth,toastTimer;
const pendingSelection=new Set();
let pendingType, pendingCategory;
function toast(s){$('notice').textContent=s;$('notice').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('notice').hidden=true,2300)}
function read(){cfg=JSON.parse(Ledger.settings());rows=JSON.parse(Ledger.rows())}
function setPage(to){page=to;day='';filter='all';render();window.scrollTo(0,0)}
function sheet(kind,title,html){
 modal=kind;$('sheet').className=['edit','review','pendingBatch'].includes(kind)?kind:'';
 $('sheet').innerHTML=`<div class="sheetHead between"><h2>${title}</h2>${closeBtn()}</div>${html}`;
 $('layer').hidden=false;$('sheet').scrollTop=0;document.body.style.overflow='hidden';
}
function closeSheet(){
 if($('categoryComposer')){closeCategoryComposer();return}
 if(modal==='review')billReview=null;
 modal='';$('layer').hidden=true;$('sheet').innerHTML='';document.body.style.overflow='';
}
function appBack(){
 if($('categoryComposer')){closeCategoryComposer();return true}
 if(modal==='removeCategory'){manageCategories(managedType);return true}
 if(modal==='pendingCategory'){pendingBatchSheet();return true}
 if(modal==='pendingBatch'){pendingSheet();return true}
 if(modal){closeSheet();return true}
 if(openSwipeRow){setSwipeOpen(openSwipeRow,false);return true}
 if(page!=='home'){setPage('home');return true}
 if(day||filter!=='all'){day='';filter='all';render();return true}
 return false;
}
function appRefresh(id,settings,shortcut){
 read();
 if(shortcut){
   // Do not discard an unsaved entry or a selection when a notification is tapped.
   if($('categoryComposer')||['edit','review','import','pendingBatch','pendingCategory','budget','delete','removeCategory','test'].includes(modal)){
     if(shortcut==='new'&&modal==='edit'&&!draft.id&&!$('categoryComposer'))$('amount').focus();
     else toast('请先完成或关闭当前操作');
     return;
   }
   closeSheet();
   month=monthText(Date.now());setPage('home');
   if(shortcut==='new')edit();
   if(shortcut==='pending')pendingSheet();
   return;
 }
 if(settings&&!modal){page='mine';window.scrollTo(0,0)}
 render();
 if(modal==='background')backgroundSheet();
 if(modal==='diagnostics')refreshDiagnostics();
 if(modal==='reminders')reminderSheet();
 if(modal==='pendingBatch')pendingBatchSheet(true);
 if(modal==='edit' && draft && draft.id && !draft.category){
   const updated=rows.find(r=>r.id===draft.id);
   if(updated && updated.category && updated.type===draft.type){
     draft.category=updated.category;categoryLocked=true;drawCategories();
     if(!$('merchant').value)$('merchant').value=updated.merchant;
     toast('已从另一条通知补全分类');
   }
 }
 if(id){
   const r=rows.find(r=>r.id===id);
   if(!r||(r.category&&!cfg.promptAll))return;
   if(modal && modal!=='pending'){toast(r.category?'已自动记入一笔账单':'新增一笔待确认账单');return}
   edit(r,!r.category);
 }else if(modal==='pending')pendingSheet();
}
function render(){
 if(openSwipeRow)setSwipeOpen(openSwipeRow,false);
 const list=rows.filter(r=>monthText(r.time)===month);
 $('page').innerHTML=page==='home'?home(list):page==='stats'?stats():mine();
 $('nav').hidden=page!=='home'&&page!=='stats';
 $('nav').innerHTML=btn('page',icon('book',22)+'明细','navbtn '+(page==='home'?'on':''),'home')
   +btn('new',icon('add',20)+'记一笔','quick-add')
   +btn('page',icon('chart',22)+'总结','navbtn '+(page==='stats'?'on':''),'stats');
}
function entryTitle(r){return r.category||types[r.type]}
function entryDetails(r,when){
 const merchant=r.source==='ledger'&&r.merchant===r.category?'':r.merchant;
 return [when,r.channel,merchant,r.note].filter(Boolean).join(' · ');
}
function entryContent(r,when){
 return `${badge(r.category,r.type)}<div class="grow"><b class="ell">${esc(entryTitle(r))}${!r.category?'<span class="tag">待确认</span>':''}</b><small class="ell">${esc(entryDetails(r,when))}</small></div><span class="amt ${r.type}">${signed(r)}${money(r.cents)}</span>`;
}
function entry(r,when=timeText(r.time)){
 return btn('edit',entryContent(r,when),'row entry',r.id);
}
function swipeEntry(r){
 return `<div class="swipe-row">${btn('swipeDelete','删除','swipe-delete',r.id,'tabindex="-1" aria-hidden="true"')}${entry(r)}</div>`;
}
function grouped(list,full=false,drawEntry=entry){
 const groups={};
 for(const r of list){const day=dateText(r.time); if(!groups[day])groups[day]=[];groups[day].push(r)}
 return Object.entries(groups).map(([d,rs])=>{
   const spend=sum(rs,'expense'),inc=sum(rs,'income');
   const summary=[spend?'支 '+money(spend):'',inc?'收 '+money(inc):''].filter(Boolean).join('　');
   const label=(full?d.slice(0,5):'')+d.slice(5).replace('-','月')+'日';
   return `<div class="between group"><span><strong>${dayName(d)}</strong>${label}</span><span>${summary}</span></div><div class="card">${rs.map(r=>drawEntry(r)).join('')}</div>`;
 }).join('');
}
function blank(title,sub,action=''){
 return `<div class="card empty"><svg width="104" height="76" viewBox="0 0 104 76" aria-hidden="true">
 <ellipse cx="52" cy="67" rx="38" ry="5" fill="#e7f5f0"/><circle cx="50" cy="34" r="32" fill="#eff9f5"/>
 <path d="M22 19Q22 14 27 14H60Q65 14 65 19V61H22Z" fill="#a6decd" transform="rotate(-10 44 38)"/>
 <rect x="33" y="7" width="42" height="56" rx="7" fill="#fff" stroke="#6ebba6" stroke-width="2"/>
 <path d="M42 22H65M42 31H59M42 40H51" stroke="#9ad7c5" stroke-width="3" stroke-linecap="round"/>
 <circle cx="72" cy="52" r="14" fill="#159a81"/><path d="M66 52l4 4 8-9" stroke="white" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
 <path d="M85 13V23M80 18H90" stroke="#ffae50" stroke-width="3" stroke-linecap="round"/><circle cx="14" cy="40" r="3" fill="#ffc66b"/></svg>
 <h3>${title}</h3><p>${sub}</p>${action}</div>`;
}
function home(list){
 const expense=sum(list,'expense'),income=sum(list,'income'),pending=rows.filter(r=>!r.category).length;
 const matches=list.filter(r=>(filter==='all'||r.type===filter)&&(!day||dateText(r.time)===day));
 return `<header class="top"><div class="line">${icon('logo',25)}<h1>青屿记账</h1></div>
 <div class="tools line">${ico('search','search','搜索账单')}${ico('calendar','date','收支日历')}${ico('page','settings','设置','mine')}</div></header>
 <section class="hero">
 <div class="line">${btn('month',monthName(month)+icon('down',15),'line month')}${ico('toggle',cfg.hidden?'hide':'eye','切换金额可见性','hidden')}</div>
 <div class="hero-total"><div class="info">支出（元）</div><div class="big" ${moneyStyle(money(expense),32,9)}>${money(expense)}</div></div>
 <div class="split">${[['收入',income],['结余',income-expense]].map(([name,n])=>`<div><div class="info">${name}</div><b ${moneyStyle(money(n),18,10)}>${money(n)}</b></div>`).join('')}</div></section>
 ${!Ledger.offline&&cfg.auto&&setupIssue()?btn('page',icon('auto',17)+'<span class="grow">自动记账 · '+setupIssue().title+'</span>'+icon('next',15),'capture-warning','mine'):''}
 <div class="between filters">${tabs('filter',{all:'全部',expense:'支出',income:'收入'},filter)}
 ${pending?btn('pending',icon('pending',15)+'待确认 '+pending+icon('next',13),'review-link'):''}</div>
 ${day?btn('clearDay',day+icon('close',15),'searchChip'):''}
 ${matches.length?grouped(matches,false,swipeEntry):!rows.length?blank('从第一笔账开始',Ledger.offline?'导入已有账单，或点下方记一笔。':cfg.auto?'点下方记一笔，或导入已有账单。':'点下方记一笔，或开启自动记账。',Ledger.offline||cfg.auto?btn('import','导入账单','chip'):btn('page',icon('auto',16)+'设置自动记账','chip','mine')):blank(day?'当天暂无明细':'本月暂无'+(types[filter]||'明细'),'可切换日期或查看其他月份。')}
 ${Ledger.offline?'<p class="fine center">仅保存在当前浏览器，请定期导出。</p>':''}`;
}
function pendingSheet(){
 pendingSelection.clear();
 const list=rows.filter(r=>!r.category);
 sheet('pending','待确认 · '+list.length+' 笔',list.length?
   `<div class="between pending-controls"><p class="sub">点账单可逐笔确认</p>${btn('startPendingBatch','批量确认','chip')}</div>`+grouped(list,true)
   :blank('用途都已确认','识别不出用途的账单会留在这里'));
}
function pendingBatchSheet(keepScroll=false){
 const scroll=keepScroll?$('sheet').scrollTop:0;
 const pending=rows.filter(r=>!r.category);
 if(!pending.length)return pendingSheet();
 const groups=Object.fromEntries(Object.entries(types).filter(([type])=>pending.some(r=>r.type===type)));
 if(!groups[pendingType]){
   pendingType=Object.keys(groups)[0];
   pendingSelection.clear();
 }
 const list=pending.filter(r=>r.type===pendingType);
 const available=new Set(list.map(r=>r.id));
 for(const id of pendingSelection)if(!available.has(id))pendingSelection.delete(id);
 const choice=r=>`<label class="row entry pending-choice">
   <input type="checkbox" value="${r.id}" ${pendingSelection.has(r.id)?'checked':''}>
   ${entryContent(r,timeText(r.time))}</label>`;
 sheet('pendingBatch','批量确认',`
   ${Object.keys(groups).length>1?tabs('pendingType',groups,pendingType):'<p class="sub">'+groups[pendingType]+'</p>'}
   <div class="between pending-controls"><small id="pendingCount" aria-live="polite"></small>${btn('pendingToggleAll','全选','chip','','id="pendingToggleAll"')}</div>
   <div id="pendingChoices">${grouped(list,true,choice)}</div>
   <div class="actions pending-actions">${btn('pending','返回','secondary')}${btn('pickPendingCategory','选择分类','primary','','id="pickPendingCategory"')}</div>`);
 updatePendingSelection();
 $('sheet').scrollTop=scroll;
}
function updatePendingSelection(){
 const count=pendingSelection.size;
 $('pendingCount').textContent='已选 '+count+' 笔';
 $('pickPendingCategory').disabled=count===0;
 $('pickPendingCategory').textContent=count?'选择分类 · '+count+' 笔':'选择分类';
 $('pendingToggleAll').textContent=count===$('pendingChoices').querySelectorAll('input').length?'取消全选':'全选';
}
function toggleAllPending(){
 const checks=$('pendingChoices').querySelectorAll('input');
 const select=pendingSelection.size!==checks.length;
 pendingSelection.clear();
 for(const input of checks){
   input.checked=select;
   if(select)pendingSelection.add(Number(input.value));
 }
 updatePendingSelection();
}
function pendingCategorySheet(){
 if(!pendingSelection.size)return pendingBatchSheet();
 sheet('pendingCategory','选择分类',`<p class="sub">为 ${pendingSelection.size} 笔${types[pendingType]}统一分类</p>
 <div class="grid category-grid">${categoryButtons(pendingType,pendingCategory,'setPendingCategory')}</div>
 <div class="actions pending-actions">${btn('returnPendingBatch','返回','secondary')}${btn('confirmPendingBatch','确认 '+pendingSelection.size+' 笔','primary','',pendingCategory?'':'disabled')}</div>`);
}
function confirmPendingBatch(){
 if(!categoryNames(pendingType).includes(pendingCategory)||!pendingSelection.size)return;
 const count=pendingSelection.size;
 const updated=Ledger.confirmPending(JSON.stringify([...pendingSelection]),pendingType,pendingCategory);
 if(updated<0)return toast('确认失败，请刷新账本后重试');
 pendingSelection.clear();
 pendingCategory='';
 read();render();pendingBatchSheet();
 toast(updated===count?'已确认 '+updated+' 笔':'已确认 '+updated+' 笔，跳过 '+(count-updated)+' 笔已变更账单');
}
function searchSheet(){
 sheet('search','搜索账单',`<label class="box">${icon('search')}<input id="query" placeholder="搜索全部月份的商户、分类、金额或备注"></label><div id="results"></div>`);
 $('query').oninput=()=>{
   const q=$('query').value.trim().toLowerCase();
   const res=q?rows.filter(r=>[r.merchant,r.note,r.channel,r.category||'待确认',types[r.type],(r.cents/100).toFixed(2),dateText(r.time)].join(' ').toLowerCase().includes(q)):[];
   $('results').innerHTML=q?grouped(res,true)||'<p class="fine">没有匹配的记录</p>':'';
 };
 $('query').focus();
}
function pickMonth(y){
 year=y;
 sheet('month','选择月份',`<div class="between">${ico('year','prev','上一年',-1)}<h2>${year}年</h2>${ico('year','next','下一年',1)}</div>
 <div class="months">${Array.from({length:12},(_,i)=>btn('selectMonth',(i+1)+'月',year+'-'+pad(i+1)===month?'on':'',year+'-'+pad(i+1))).join('')}</div>
 <div class="actions">${btn('selectMonth','回到本月','primary',monthText(Date.now()))}</div>`);
}
function calendar(m){
 calMonth=m;
 const d=new Date(m+'-01T12:00'),start=(d.getDay()+6)%7,days=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
 const totals={};
 for(const r of rows.filter(r=>monthText(r.time)===m)){
   const k=dateText(r.time);if(!totals[k])totals[k]={income:0,expense:0,transfer:0};totals[k][r.type]+=r.cents;
 }
 let html=Array.from('一二三四五六日',n=>'<small>'+n+'</small>').join('')+'<div></div>'.repeat(start);
 for(let i=1;i<=days;i++){
    const k=m+'-'+pad(i),v=totals[k];
    html+=btn('day',i+(v?`<small class="green">${v.income?'+'+money(v.income):''}</small><small>${v.expense?'−'+money(v.expense):v.transfer?'转账':''}</small>`:''),k===dateText(Date.now())?'on':'',k);
 }
 sheet('calendar','收支日历',`<div class="between">${ico('calStep','prev','上个月',-1)}<h3>${monthName(m)}</h3>${ico('calStep','next','下个月',1)}</div><div class="calendar">${html}</div><p class="fine">选择日期可查看当天明细</p>`);
}

function backTop(title,target,tool=''){
 return `<header class="top sub-top"><div class="line">${ico('page','prev','返回',target)}<h1>${title}</h1></div>${tool}</header>`;
}
function setupIssue(){
 if(!cfg.access)return {title:'需要通知使用权',detail:'允许青屿读取交易通知，才能自动记账。',action:btn('enable','去授权','setup-action')};
 if(!cfg.connected)return {title:'通知连接已断开',detail:'请重新连接，或检查系统的通知使用权。',action:btn('reconnect','重新连接','setup-action')};
 if(!Object.keys(sources).some(k=>cfg[k]))return {title:'未选择记账来源',detail:'选择微信、支付宝或其他支付渠道。',action:btn('sources','选择来源','setup-action')};
 if(cfg.background&&cfg.restricted)return {title:'后台运行受限',detail:'通知已连接，但锁屏后可能漏记。',action:btn('background','查看设置','setup-action')};
 if(cfg.background&&!cfg.running)return {title:'后台常驻未启动',detail:'通知已连接，请检查后台运行设置。',action:btn('background','查看设置','setup-action')};
 return null;
}
function recentTime(t){
 return (dateText(t)===dateText(Date.now())?'今天':dateText(t).slice(5).replace('-','月')+'日')+' '+timeText(t);
}
function captureCard(){
 const issue=cfg.auto&&setupIssue();
 const last=cfg.last?'上次记账 '+recentTime(cfg.last):'等待第一条交易通知';
 const status=cfg.background&&cfg.running?'后台运行中':'通知已连接';
 const title=issue?issue.title:'自动记账';
 const detail=!cfg.auto?'收到支付或到账通知后，自动记录并分类。':issue?issue.detail:last;
 const action=!cfg.auto?btn('enable','开启自动记账'+icon('next',15),'setup-action'):issue?issue.action:btn('diagnostics','排查漏记'+icon('next',15),'setup-link');
 return `<section class="setup-card ${issue?'needs-attention':''}">
 <div class="between"><div class="line setup-title">${issue?'<i></i>':''}${title}${cfg.auto&&!issue?'<span class="setup-state"><i></i>'+status+'</span>':''}</div>${cfg.auto?sw('auto'):''}</div>
 <p>${detail}</p><div class="line">${action}${issue?btn('diagnostics','排查漏记','setup-link'):''}</div></section>`;
}
function mine(){
 const count=Object.keys(sources).filter(k=>cfg[k]).length;
 const reminders=!cfg.prompt?'关闭':cfg.promptAll?'每笔交易':'仅待确认';
 const bg=!cfg.background?'已关闭':!cfg.access?'待授权':cfg.restricted?'系统有限制':cfg.running?'已常驻':'未运行';
 return `${backTop('设置','home',Ledger.offline?'':ico('help','help','使用帮助'))}
 <div class="preferences">
 ${Ledger.offline?'':captureCard()}
 ${!Ledger.offline&&cfg.auto?`<section class="card compact-settings mt">
 ${item('phone','后台运行',cfg.running&&!cfg.statusVisible?'点此允许显示常驻通知':'','background','',bg)}
 ${item('card','记账来源','','sources','',count+' 项')}
 ${item('bell','账单提醒','','reminders','',reminders)}</section>`:''}
 <h3 class="pref-label">账本管理</h3>
 <section class="card compact-settings">
 ${item('tag','分类管理','','manageCategories','',(cfg.customCategories||[]).length?'自定义 '+cfg.customCategories.length+' 项':'添加分类')}
 ${item('wallet','每月预算','','budget','',cfg.budget?'¥'+money(cfg.budget):'未设置')}
 ${item('receipt','导入账单','','import','',Ledger.offline?'XLSX / CSV':'微信、支付宝等')}
 ${item('export','导出账单','','export','',rows.length+' 笔')}
 </section>
 ${Ledger.offline?'<p class="fine">离线版不读取通知，也不与手机同步。请用同一浏览器打开原文件，清理浏览器数据可能丢失账本。</p>':btn('privacy',icon('lock',14)+'隐私与数据','privacy-link')}
 <p class="version">青屿记账 1.6.0　·　${Ledger.offline?'浏览器本地版':'安卓本地版'}</p></div>`;
}
function enableSheet(){
 if(cfg.access){if(!cfg.auto)toggle('auto');return}
 sheet('access','开启自动记账',`<div class="how-to"><b>在系统里找到「青屿记账」</b><p>允许读取通知，再回到这里。青屿会自动连接并在后台运行。</p></div>
 <p class="fine">系统授权覆盖全部通知。青屿只处理已选来源，不保存通知原文，不联网。</p>
 <div class="actions">${btn('close','稍后','secondary')}${btn('authorize','去系统开启','primary')}</div>`);
}
const permissionRow=(key,title,granted)=>btn('permission',`<div class="grow"><b>${title}</b></div><span class="status ${granted?'good':''}">${granted?'已允许':'去授权'}${icon('next',16)}</span>`,'row',key);
function backgroundSheet(){
 const state=!cfg.background?'关闭后仅靠系统转发通知，可能更容易断开。':!cfg.access?'请先允许青屿读取通知。':!cfg.running?'常驻尚未启动，请检查系统对青屿的后台限制。':!cfg.connected?'后台服务已启动，正在尝试恢复通知连接。':'离开青屿后继续接收交易通知，断开时自动重连。';
 sheet('background','后台运行',`${line('后台常驻',state,sw('background'))}
 ${cfg.background&&cfg.access&&!cfg.running?btn('reconnect','重新启动','primary full mt'):''}
 ${cfg.background&&cfg.access&&!cfg.statusVisible?permissionRow('alerts','在通知栏显示运行状态',false):''}
 <div class="how-to mt"><b>${cfg.restricted?'系统限制了后台运行':'锁屏后容易漏记？'}</b>
 <p>点下方进入应用信息，在「电池」里允许后台运行。若有「自启动」，也请允许青屿自启动。</p>
 ${btn('permission','打开应用信息'+icon('next',15),'setup-link','app')}</div>
 <p class="fine">重连后会检查最近 24 小时内仍在通知栏的交易。强行停止应用后，请重新打开青屿。</p>`);
}
function reminderSheet(){
 const mode=!cfg.prompt?'off':cfg.promptAll?'all':'pending';
 const options=[['pending','仅待确认','分不清用途时提醒我'],['all','每笔交易','收款和已分类的支出也提醒'],['off','关闭提醒','仍然自动记账']];
 sheet('reminders','账单提醒',options.map(([k,title,desc])=>btn('remindMode',`<div class="grow"><b>${title}</b><small>${desc}</small></div><span class="choice">${k===mode?icon('tick',16):''}</span>`,'row option '+(k===mode?'selected':''),k,`aria-pressed="${k===mode}"`)).join('')+
 (cfg.prompt?`<h3 class="pref-label">在其他应用中提醒</h3>
 ${permissionRow('overlay','悬浮弹窗',cfg.overlay)}${permissionRow('alerts','通知栏提醒',cfg.alerts)}
 ${btn('testPrompt','测试提醒','secondary full mt')}`:''));
}
function sourceSheet(){
 sheet('sources','记账来源',Object.entries(sources).map(([key,[name,symbol,color]])=>line(name,key==='sms'?'仅默认短信应用':'',sw(key),`<span class="source" style="color:${color};background:${color}16">${symbol}</span>`)).join('')+
 item('card','添加其他银行应用','','banks')+
 '<h3 class="pref-label">可选</h3>'+
 line('辅助分类','用美团、京东等通知补全用途',sw('platforms'))+
 '<details class="pref-more"><summary>会读取哪些通知？</summary><p>美团、美团外卖、京东、淘宝、拼多多、淘宝闪购、滴滴和携程。仅在本机匹配 10 秒内同金额的付款成功通知，辅助分类不会单独记账。</p></details>');
}
function bankSheet(){
 bankList=JSON.parse(Ledger.banks()).sort((a,b)=>Number(b.on)-Number(a.on)||Number(b.bank)-Number(a.bank)||a.name.localeCompare(b.name));
 sheet('banks','添加银行应用',`<p class="sub">仅添加可信的银行、信用卡应用。微信、支付宝、常用银行等内置来源不会在此重复列出。需打开“银行卡与信用卡”开关。</p>
 <label class="box mt">${icon('search',17)}<input id="bankSearch" placeholder="搜索本机其他应用"></label><div id="bankResults"></div>`);
 const draw=()=>{
   const q=$('bankSearch').value.trim().toLowerCase();
   $('bankResults').innerHTML=bankList.filter(a=>q?(a.name+a.pkg).toLowerCase().includes(q):a.bank||a.on).map(a=>line(esc(a.name),esc(a.pkg),sw('bank:'+a.pkg,a.on))).join('')||'<p class="fine">暂无匹配项，可搜索应用名称。</p>';
 };
 $('bankSearch').oninput=draw;draw();
}
function testSheet(){
 const examples={wechat:['微信支付','你已向美团支付18.00元，商品说明：打车'],alipay:['交易提醒','你有一笔0.01元的支出，点击领3元电费红包。'],bank:['招商银行','您的尾号1234信用卡消费人民币128元，商户：京东，商品：图书，可用额度8200元'],sms:['95588','您尾号1234卡工资收入人民币8,600.00元，余额9,800.00元。'],unionpay:['云闪付','你在中国移动消费30元']};
 sheet('test','测试通知识别',`<p class="sub">切换来源可查看示例。粘贴自己的通知前，请去掉姓名、卡号等个人信息。测试不会写入账本。</p>
 <label class="field"><span>来源</span><select id="testSource">${Object.entries(sources).map(([k,v])=>`<option value="${k}">${v[0]}</option>`).join('')}</select></label>
 <label class="field"><span>标题</span><input id="testTitle" maxlength="256"></label>
 <textarea class="box mt" id="testText" maxlength="2048" rows="4" placeholder="通知内容"></textarea>
 <div class="actions">${btn('parse','识别这条通知','primary')}</div><div id="results" class="enable mt"></div>`);
 $('testSource').onchange=()=>{
   [$('testTitle').value,$('testText').value]=examples[$('testSource').value];$('results').textContent='';
 };
 $('testSource').onchange();
 for(const id of ['testTitle','testText'])$(id).oninput=()=>{$('results').textContent=''};
}
function help(){
 sheet('help','使用帮助',`<div class="steps"><b>怎样开始自动记账？</b><p>点「开启自动记账」，在系统中允许青屿读取通知。回到设置看连接状态。后台常驻默认开启，可在「后台运行」中关闭。</p>
 <b>支付后没有记上？</b><p>点「排查漏记」查看微信或支付宝最近的通知。只有应用内凭证、没有交易通知时，请用「导入账单」或「记一笔 → 粘贴识别」。</p>
 <b>商户怎么分类？</b><p>优先看商品用途。只有平台名时，美团归餐饮，京东归购物。可在「记账来源」开启辅助分类。</p></div>
 ${btn('test','测试通知文字','secondary full')}`);
}

let categoryLocked=false;
function suggestCategory(){
 if(categoryLocked||draft.type!=='expense')return;
 const category=ExpenseRules.classify($('merchant').value,'',$('note').value);
 if(category!==draft.category){draft.category=category;drawCategories()}
}
function edit(r,confirm=false){
 draft=r?Object.assign({},r):{type:filter==='income'?'income':'expense',cents:0,category:'',time:Date.now(),channel:'现金',merchant:'',note:''};
 const d=draft;
 categoryLocked=!!d.category;
 const date=r?dateText(d.time):day||(month===monthText(d.time)?dateText(d.time):month+'-01');
 const channels=Array.from(new Set([d.channel,'现金','微信支付','支付宝','银行卡','信用卡','云闪付','其他'].filter(Boolean)));
 const title=d.id?(confirm||!d.category?'确认用途':'编辑账单'):r?'核对账单':'记一笔';
 sheet('edit',title,`<div id="typeTabs"></div>
 <div class="money"><span>¥</span><input inputmode="decimal" autocomplete="off" aria-label="金额" id="amount" maxlength="12" placeholder="0.00" value="${d.cents?(d.cents/100).toFixed(2):''}">
 ${!r?btn('paste',icon('paste',16)+'粘贴识别','paste-btn'):''}</div>
 <div id="pasteBox" hidden></div>
 <div class="grid category-grid" id="categories"></div>
 ${d.pasted?'<p class="fine">'+(d.noTime?'未识别到时间，已填入当前时间。':'')+'核对后再保存，原文不会保留。</p>':''}
 <details class="optional" ${r&&(!d.id||d.category)?'open':''}><summary>${icon('edit',16)}<span class="grow ell">${esc(d.merchant||'更多信息')}</span><small class="ell" id="meta"></small>${icon('down',15)}</summary>
 <label class="field"><span>${d.source==='ledger'?'原分类':'商户'}</span><input id="merchant" maxlength="48" placeholder="商户或对方（选填）" value="${esc(d.merchant)}"></label>
 <label class="field"><span>账户</span><select id="channel">${channels.map(s=>`<option>${esc(s)}</option>`).join('')}</select></label>
 <div class="field"><span>时间</span><input id="date" aria-label="日期" type="date" value="${date}"><input id="clock" aria-label="时间" type="time" value="${timeText(d.time)}"></div>
 <label class="field"><span>备注</span><input id="note" maxlength="120" placeholder="添加备注" value="${esc(d.note)}"></label></details>
 <p id="duplicateAlert" class="fine red" hidden></p>
 <div class="actions">${d.id?btn('delete','删除','secondary red',r.id):''}${btn('save',d.id?d.category?'保存修改':'确认分类':'保存账单','primary')}</div>`);
 const meta=()=>{$('meta').textContent=$('channel').value+' · '+($('date').value===dateText(Date.now())?'今天':$('date').value)+' '+$('clock').value};
 for(const id of ['date','clock','channel'])$(id).onchange=meta;
 meta();drawCategories();
 $('merchant').oninput=suggestCategory;
 $('note').oninput=suggestCategory;
 if(!d.category && d.id)suggestCategory();
 if(!r){
   $('amount').addEventListener('paste',event=>{
     const text=event.clipboardData && event.clipboardData.getData('text/plain');
     if(text&&/[\u4e00-\u9fff]/.test(text)){event.preventDefault();pasteReceipt(text)}
   });
   $('amount').focus();
 }
}
function pasteReceipt(input,replace=false){
 let text=input;
 if(!text && !Ledger.offline && Ledger.pasteReceipt)text=Ledger.pasteReceipt();
 const parsed=Receipt.parse(text||'');
 if(parsed){
   if(!replace && ($('amount').value||$('note').value||$('merchant').value||draft.category)){
     $('pasteBox').hidden=false;
     $('pasteBox').innerHTML='<p class="fine">用识别结果替换正在填写的账单？</p><button type="button" class="chip" id="replacePaste">替换</button>';
     $('replacePaste').onclick=()=>pasteReceipt(text,true);return;
   }
   edit({...parsed,channel:parsed.channel||'其他',noTime:!parsed.time,time:parsed.time||Date.now(),pasted:true,note:''});
   return;
 }
 const box=$('pasteBox');
 box.hidden=false;
 box.innerHTML=`<textarea id="receiptText" rows="3" placeholder="请在这里粘贴一笔交易的文字" aria-label="粘贴账单文字" autocomplete="off" class="box mt"></textarea>
 <p class="fine">${text?'未识别到单笔已完成交易，请保留金额和收支方向。':'可从微信或支付宝账单详情复制文字。鸿蒙也可用图库提取文字。'}</p>`;
 $('receiptText').oninput=e=>{
   const value=e.target.value;
   if(Receipt.parse(value))pasteReceipt(value);
   else box.querySelector('p').textContent='请只粘贴一笔已完成的人民币交易，保留金额和收支方向。';
 };
 $('receiptText').focus();
}
let managedType='expense',composerScroll=0;
function customFor(type){return (cfg.customCategories||[]).filter(c=>c.type===type)}
function categoryNames(type){return cats[type].concat(customFor(type).map(c=>c.name))}
function categoryButtons(type,selected,action){
 const names=categoryNames(type);
 // A category removed from the picker can still belong to an old transaction.
 if(selected&&!names.includes(selected))names.push(selected);
 const choices=names.map(name=>btn(action,badge(name,type)+'<span class="ell">'+esc(name)+'</span>',
   name===selected?'on':'',name,`aria-pressed="${name===selected}" aria-label="${esc(name)}"`)).join('');
 return choices+btn('addCategory','<span class="badge">'+icon('add',21)+'</span>添加','add-category',type,'aria-label="添加分类"')+
   (selected&&[...selected].length>4?'<small class="picked-name">已选 · '+esc(selected)+'</small>':'');
}
function manageCategories(type='expense'){
 managedType=type;
 const list=customFor(type);
 const custom=list.map(c=>line(esc(c.name),'',btn('removeCategory','移除','remove-category',c.name),badge(c.name,type))).join('');
 sheet('manageCategories','分类管理',tabs('categoryGroup',types,type)+
   `<div class="between"><h3>自定义分类</h3>${btn('addCategory',icon('add',16)+'添加分类','chip',type)}</div>
   ${custom||'<p class="fine">添加后，在记一笔和批量确认时都能选用。</p>'}
   <h3 class="pref-label">默认分类</h3><div class="grid category-grid">
   ${cats[type].map(c=>`<div class="default-category">${badge(c,type)}${esc(c)}</div>`).join('')}</div>`);
}
function addCategory(type){
 const host=$('sheet');
 if($('categoryComposer')||!Object.prototype.hasOwnProperty.call(types,type))return;
 // Keep the original inputs and event handlers intact under the category editor.
 composerScroll=host.scrollTop;
 const examples={expense:'例如 咖啡、宠物、健身',income:'例如 兼职、稿费、租金',transfer:'例如 存钱、家庭账户'};
 host.classList.add('composing');
 host.insertAdjacentHTML('beforeend',`<div id="categoryComposer" data-type="${type}">
   <div class="sheetHead between"><h2>添加${types[type]}分类</h2>${closeBtn()}</div>
   <label class="box category-name">${customBadge('tag')}<input id="customName" aria-label="分类名称" placeholder="${examples[type]}" autocomplete="off" enterkeyhint="done"></label>
   <p class="fine" id="categoryHint" role="status">最多 12 个字</p>
   <h3 class="pref-label">选择图标</h3><div class="grid category-icons">
   ${Object.entries(customIcons).map(([key,[label]])=>btn('pickIcon',customBadge(key),key==='tag'?'on':'',key,
       `aria-label="${label}" aria-pressed="${key==='tag'}"`)).join('')}</div>
   <div class="actions">${btn('saveCategory',modal==='manageCategories'?'保存分类':'添加并选用','primary')}</div></div>`);
 host.scrollTop=0;
 const name=$('customName');
 name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();saveCategory()}};
 name.oninput=()=>{$('categoryHint').textContent='最多 12 个字';$('categoryHint').classList.remove('red')};
 name.focus();
}
function closeCategoryComposer(){
 $('categoryComposer').remove();
 $('sheet').classList.remove('composing');
 $('sheet').scrollTop=composerScroll;
}
function pickIcon(target){
 const prev=$('categoryComposer').querySelector('.category-icons .on');
 prev.classList.remove('on');prev.setAttribute('aria-pressed','false');
 target.classList.add('on');target.setAttribute('aria-pressed','true');
 $('categoryComposer').querySelector('.category-name .badge').outerHTML=customBadge(target.dataset.arg);
}
function writeCategories(list){
 if(!Ledger.saveCategories(JSON.stringify(list))){toast('未能保存分类，请重试');return false}
 cfg.customCategories=list;
 render();
 return true;
}
function saveCategory(){
 const type=$('categoryComposer').dataset.type;
 const name=$('customName').value.trim();
 const warn=message=>{$('categoryHint').textContent=message;$('categoryHint').classList.add('red')};
 if(!name||!name.replace(/[\u200B-\u200F\u2060\uFEFF]/g,''))return warn('请输入分类名称');
 if([...name].length>12)return warn('分类名称最多 12 个字');
 if(name==='待确认'||categoryNames(type).some(n=>n.toLowerCase()===name.toLowerCase()))return warn('此分类已存在，请换个名称');
 const icon=$('categoryComposer').querySelector('.category-icons .on').dataset.arg;
 if(!writeCategories([...(cfg.customCategories||[]),{type,name,icon}]))return;
 closeCategoryComposer();
 if(modal==='edit'){
   categoryLocked=true;draft.category=name;drawCategories();
 }else if(modal==='pendingCategory'){
   pendingCategory=name;pendingCategorySheet();
 }else return manageCategories(type);
 const picked=$('sheet').querySelector('.category-grid .on');
 if(picked)picked.scrollIntoView({block:'nearest'});
}
function removeCategory(name){
 sheet('removeCategory','移除「'+esc(name)+'」？',`<p class="sub">从${types[managedType]}分类中移除。已有账单和统计仍保留这个分类名称。</p>
 <div class="actions">${btn('categoryGroup','取消','secondary',managedType)}${btn('confirmRemoveCategory','确认移除','primary danger',name)}</div>`);
}
function drawCategories(){
 $('typeTabs').innerHTML=tabs('type',types,draft.type);
 $('categories').dataset.kind=draft.type;
 $('categories').innerHTML=categoryButtons(draft.type,draft.category,'category');
}
function save(){
 const cents=parseMoney($('amount').value.trim());
 const value=$('date').value+'T'+$('clock').value;
 const time=value===dateText(draft.time)+'T'+timeText(draft.time)?draft.time:new Date(value).getTime();
 if(!cents)return toast('请输入大于零的金额，最多两位小数');
 if(!time||time<1)return toast('请检查记账日期和时间');
 if(draft.id && !draft.category)return toast('请选择这笔账的分类');
 if(draft.pasted){
   const similar=rows.find(r=>r.cents===cents&&r.type===draft.type&&Math.abs(r.time-time)<120000);
   const warning=$('duplicateAlert');
   const identifier=cents+'/'+time+'/'+draft.type;
   if(similar && warning.dataset.seen!==identifier){
     warning.dataset.seen=identifier;warning.hidden=false;
     warning.textContent='已有一笔相近的同额账单。确认是另一笔后，再点一次保存。';
     warning.scrollIntoView({block:'center'});return;
   }
 }
 const id=Ledger.save(JSON.stringify(Object.assign({},draft,{cents,time,channel:$('channel').value,merchant:$('merchant').value.trim(),note:$('note').value.trim()})));
 if(!id)return toast('未能保存，请重试');
 closeSheet();month=monthText(time);read();setPage('home');toast(draft.id?'账单已更新':draft.category?'已记入账本':'已入账，可稍后确认用途');
}
function budgetSheet(){
 sheet('budget','每月支出预算',`<label class="money"><span>¥</span><input id="amount" aria-label="预算金额" maxlength="12" inputmode="decimal" placeholder="0.00" value="${cfg.budget?(cfg.budget/100).toFixed(2):''}"></label>
 <p class="fine">每月使用同一预算，不含转账和信用卡还款。</p>
 <div class="actions">${cfg.budget?btn('resetBudget','取消预算','secondary'):''}${btn('saveBudget','保存预算','primary')}</div>`);
 $('amount').focus();
}
function toggle(key,element){
 if(key.startsWith('bank:')){
   const app=bankList.find(a=>'bank:'+a.pkg===key);
   app.on=!app.on;Ledger.toggle(key,app.on);element.classList.toggle('on',app.on);
   element.setAttribute('aria-checked',app.on);return;
 }
 Ledger.toggle(key,!cfg[key]);cfg=JSON.parse(Ledger.settings());render();
 if(modal==='reminders')reminderSheet();
 if(modal==='sources')sourceSheet();
 if(modal==='background')backgroundSheet();
}

let openSwipeRow, swipe, skipDragClick=false;
function setSwipeOpen(row,open){
 row.classList.toggle('swipe-open',open);
 const action=row.querySelector('.swipe-delete');
 action.tabIndex=open?0:-1;
 action.setAttribute('aria-hidden',String(!open));
 openSwipeRow=open?row:null;
}
document.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0)return;
 skipDragClick=false;
 const row=e.target.closest('.swipe-row');
 if(openSwipeRow&&openSwipeRow!==row)setSwipeOpen(openSwipeRow,false);
 const surface=e.target.closest('.swipe-row > .entry');
 if(surface)swipe={row,surface,id:e.pointerId,x:e.clientX,y:e.clientY,wasOpen:row===openSwipeRow,width:row.firstElementChild.offsetWidth,dragging:false};
});
document.addEventListener('pointermove',e=>{
 if(!swipe||e.pointerId!==swipe.id)return;
 const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;
 if(!swipe.dragging){
   if(Math.max(Math.abs(dx),Math.abs(dy))<9)return;
   if(Math.abs(dx)<=Math.abs(dy)*1.25||(!swipe.wasOpen&&dx>0)){swipe=null;return}
   swipe.dragging=true;
   swipe.row.classList.add('swipe-dragging');
   if(swipe.surface.isConnected)swipe.surface.setPointerCapture(e.pointerId);
 }
 const offset=(swipe.wasOpen?-swipe.width:0)+dx;
 swipe.surface.style.transform=`translateX(${Math.max(-swipe.width,Math.min(0,offset))}px)`;
});
function finishSwipe(e){
 if(!swipe||e.pointerId!==swipe.id)return;
 const {row,surface,x,wasOpen,dragging}=swipe;
 swipe=null;
 if(!dragging)return;
 row.classList.remove('swipe-dragging');
 surface.style.removeProperty('transform');
 skipDragClick=true;
 if(!row.isConnected)return;
 const dx=e.clientX-x;
 const open=e.type==='pointercancel'?wasOpen:wasOpen?dx<34:dx<=-34;
 setSwipeOpen(row,open);
}
document.addEventListener('pointerup',finishSwipe);
document.addEventListener('pointercancel',finishSwipe);
document.addEventListener('change',e=>{
 if(modal!=='pendingBatch'||!e.target.matches('#pendingChoices input'))return;
 const id=Number(e.target.value);
 if(e.target.checked)pendingSelection.add(id);
 else pendingSelection.delete(id);
 updatePendingSelection();
});
function deleteSheet(id,fromEdit){
 const r=rows.find(r=>r.id===id);
 if(!r)return toast('账单已不存在');
 if(openSwipeRow)setSwipeOpen(openSwipeRow,false);
 const info=[entryTitle(r),r.merchant!==r.category?r.merchant:'',signed(r)+money(r.cents)].filter(Boolean).join(' · ');
 sheet('delete','删除这笔账单？',`<p class="sub">${esc(info)}</p><p class="fine">删除后无法恢复，收支统计将同步更新。</p>
 <div class="actions">${btn(fromEdit?'edit':'close','取消','secondary',id)}${btn('remove','确认删除','primary danger',id)}</div>`);
}
document.addEventListener('click',e=>{
 if(skipDragClick&&e.detail>0){skipDragClick=false;return}
 if(e.target===$('layer'))return closeSheet();
 const target=e.target.closest('button[data-action]');
 if(!target)return;
 const {action:a,arg:k}=target.dataset;
 switch(a){
 case 'page':
   if(k==='stats' && page==='home' && reportMode==='month')reportAnchor=monthAnchor();
   setPage(k);break;
 case 'close':closeSheet();break;
 case 'toggle':toggle(k,target);break;
 case 'filter':filter=k;render();break;
 case 'new':edit();break;
 case 'paste':pasteReceipt();break;
 case 'enable':enableSheet();break;
 case 'authorize':closeSheet();if(!cfg.auto)toggle('auto');Ledger.permission('access');break;
 case 'reconnect':Ledger.reconnect();toast('正在尝试重新连接');break;
 case 'background':backgroundSheet();break;
 case 'remindMode':
   Ledger.toggle('promptAll',k==='all');Ledger.toggle('prompt',k!=='off');
   cfg=JSON.parse(Ledger.settings());render();reminderSheet();break;
 case 'sources':sourceSheet();break;
 case 'reminders':reminderSheet();break;
 case 'probe':Ledger.probe();refreshDiagnostics();break;
 case 'edit':
   if(openSwipeRow&&openSwipeRow.contains(target)){setSwipeOpen(openSwipeRow,false);break}
   {const r=rows.find(r=>r.id===+k);if(r)edit(r);else toast('账单已不存在')}break;
 case 'type':if(draft.type!==k){draft.type=k;draft.category='';categoryLocked=false;drawCategories();suggestCategory()}break;
 case 'category':categoryLocked=true;draft.category=k;drawCategories();break;
 case 'manageCategories':manageCategories();break;
 case 'categoryGroup':manageCategories(k);break;
 case 'addCategory':addCategory(k);break;
 case 'pickIcon':pickIcon(target);break;
 case 'saveCategory':saveCategory();break;
 case 'removeCategory':removeCategory(k);break;
 case 'confirmRemoveCategory':
   if(writeCategories(cfg.customCategories.filter(c=>c.type!==managedType||c.name!==k)))manageCategories(managedType);
   break;
 case 'save':save();break;
 case 'delete':case 'swipeDelete':deleteSheet(+k,a==='delete');break;
 case 'remove':if(Ledger.remove(+k)){closeSheet();appRefresh();toast('已删除')}else toast('删除失败');break;
 case 'search':searchSheet();break;
 case 'pending':pendingSheet();break;
 case 'startPendingBatch':
   pendingType='';pendingCategory='';pendingSelection.clear();pendingBatchSheet();break;
 case 'pendingType':
   pendingType=k;pendingSelection.clear();pendingBatchSheet();break;
 case 'pendingToggleAll':toggleAllPending();break;
 case 'pickPendingCategory':pendingCategory='';pendingCategorySheet();break;
 case 'setPendingCategory':pendingCategory=k;pendingCategorySheet();break;
 case 'returnPendingBatch':pendingBatchSheet();break;
 case 'confirmPendingBatch':confirmPendingBatch();break;
 case 'month':pickMonth(+month.slice(0,4));break;
 case 'year':pickMonth(Math.max(1970,Math.min(9999,year+Number(k))));break;
 case 'selectMonth':month=k;day='';closeSheet();render();break;
 case 'calendar':calendar(month);break;
 case 'calStep':{const d=new Date(calMonth+'-01T12:00');d.setMonth(d.getMonth()+Number(k));if(d.getFullYear()>=1970&&d.getFullYear()<=9999)calendar(monthText(d));break}
 case 'day':month=k.slice(0,7);day=k;filter='all';closeSheet();render();break;
 case 'clearDay':day='';render();break;
 case 'stat':case 'breakdown':case 'period':case 'reportStep':case 'reportPick':case 'reportJump':
 case 'reportHelp':case 'reportCompare':case 'reportDetails':case 'reportMonth':case 'reportRows':
   reportAction(a,k);break;
 case 'permission':if(!['diagnostics','reminders','background'].includes(modal))closeSheet();Ledger.permission(k);break;
 case 'budget':budgetSheet();break;
 case 'resetBudget':case 'saveBudget':{
    const b=a==='resetBudget'?0:parseMoney($('amount').value.trim());
    if(a==='saveBudget'&&!b)return toast('请填写正确的预算金额');
    Ledger.budget(b);closeSheet();appRefresh();break;
 }
 case 'test':testSheet();break;
 case 'import':case 'reviewAll':case 'reviewFilter':case 'reviewPage':case 'commitBill':billAction(a,k);break;
 case 'diagnostics':diagnostics();break;
 case 'testPrompt':Ledger.testPrompt();break;
 case 'prefill':{
    const r=JSON.parse(Ledger.parse($('testSource').value,$('testTitle').value,$('testText').value));
    if(r)edit(Object.assign(r,{id:0,note:'',time:Date.now()}));break;
 }
 case 'parse':{
    const r=JSON.parse(Ledger.parse($('testSource').value,$('testTitle').value,$('testText').value));
    $('results').innerHTML=r?`<h3>${types[r.type]}　¥${num(r.cents)}　·　${r.category||'待确认'}</h3><p class="sub">${esc([r.channel,r.merchant].filter(Boolean).join(' · '))}</p>${btn('prefill','用此结果补记','chip mt')}`:'未识别到已完成的人民币交易，请检查通知来源、标题和金额。';
    break;
 }
 case 'banks':bankSheet();break;
 case 'help':help();break;
 case 'export':sheet('export','导出全部账单',`<p class="sub">文件包含所有账单的明文金额、商户与备注。请选择可信的保存位置。</p><div class="actions">${btn('close','取消','secondary')}${btn('csv','选择保存位置','primary')}</div>`);break;
 case 'csv':closeSheet();Ledger.exportCsv();break;
 case 'privacy':sheet('privacy','隐私与数据',`<div class="steps"><b>账本保存在手机上</b><p>应用没有联网权限。卸载或清除应用数据会删除账本。导出的 CSV 可供查阅，请妥善保管。</p><b>本机识别</b><p>仅处理启用来源的新通知。点「粘贴识别」时才读取剪贴板文字。账本保留商户、金额、渠道、可能的卡尾号等字段，不保存整段凭证或通知原文。</p><b>关闭通知记账</b><p>关闭自动记账会停止处理新通知。可在系统设置中撤销通知使用权。</p></div>`);break;
 }
});
appRefresh();
