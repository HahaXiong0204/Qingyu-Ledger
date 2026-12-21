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
const sw=(key,on=cfg[key])=>btn('toggle','<i></i>','toggle '+(on?'on':''),key,`role="switch" aria-checked="${!!on}" aria-label="${esc((sources[key]||[])[0]||({auto:'自动记账',prompt:'用途不明时弹窗',promptAll:'已分类也提醒',hidden:'隐藏金额',platforms:'平台通知辅助分类'})[key]||key)}"`);
const item=(name,title,sub,act,arg='',status='')=>btn(act,`<span class="badge">${icon(name)}</span><div class="grow"><b>${title}</b>${sub?'<small>'+sub+'</small>':''}</div><span class="status">${status}${icon('next',16)}</span>`,'row',arg);
const line=(title,sub,action,start='')=>`<div class="row">${start}<div class="grow"><b>${title}</b>${sub?'<small>'+sub+'</small>':''}</div>${action}</div>`;
const closeBtn=()=>ico('close','close','关闭');
const moneyStyle=(s,base,width)=>s.length>width?`style="font-size:${Math.max(11,Math.floor(base*width/s.length))}px"`:'';
let rows=[],cfg={},page='home',month=monthText(Date.now()),filter='all',day='',statType='expense',modal='',draft,bankList=[],year,calMonth,toastTimer;
function toast(s){$('notice').textContent=s;$('notice').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('notice').hidden=true,2300)}
function read(){cfg=JSON.parse(Ledger.settings());rows=JSON.parse(Ledger.rows())}
function setPage(to){page=to;day='';filter='all';render();window.scrollTo(0,0)}
function sheet(kind,title,html){
 modal=kind;$('sheet').className=kind==='edit'||kind==='review'?kind:'';
 $('sheet').innerHTML=`<div class="sheetHead between"><h2>${title}</h2>${closeBtn()}</div>${html}`;
 $('layer').hidden=false;$('sheet').scrollTop=0;document.body.style.overflow='hidden';
}
function closeSheet(){
 if(modal==='review')billReview=null;
 modal='';$('layer').hidden=true;$('sheet').innerHTML='';document.body.style.overflow='';
}
function appBack(){if(modal){closeSheet();return true}if(page==='auto'){setPage('mine');return true}if(page!=='home'){setPage('home');return true}if(day||filter!=='all'){day='';filter='all';render();return true}return false}
function appRefresh(id){
 read();render();
 if(modal==='diagnostics')refreshDiagnostics();
 if(modal==='reminders')reminderSheet();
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
 const list=rows.filter(r=>monthText(r.time)===month);
 $('page').innerHTML=page==='home'?home(list):page==='stats'?stats():page==='auto'&&!Ledger.offline?automatic():mine();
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
function entry(r,when=timeText(r.time)){
 return btn('edit',`${badge(r.category)}<div class="grow"><b class="ell">${esc(entryTitle(r))}${!r.category?'<span class="tag">待确认</span>':''}</b><small class="ell">${esc(entryDetails(r,when))}</small></div><span class="amt ${r.type}">${signed(r)}${money(r.cents)}</span>`,'row entry',r.id);
}
function grouped(list,full=false){
 const groups={};
 for(const r of list){const day=dateText(r.time); if(!groups[day])groups[day]=[];groups[day].push(r)}
 return Object.entries(groups).map(([d,rs])=>{
   const spend=sum(rs,'expense'),inc=sum(rs,'income');
   const summary=[spend?'支 '+money(spend):'',inc?'收 '+money(inc):''].filter(Boolean).join('　');
   const label=(full?d.slice(0,5):'')+d.slice(5).replace('-','月')+'日';
   return `<div class="between group"><span><strong>${dayName(d)}</strong>${label}</span><span>${summary}</span></div><div class="card">${rs.map(r=>entry(r)).join('')}</div>`;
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
 <div class="between filters">${tabs('filter',{all:'全部',expense:'支出',income:'收入'},filter)}
 ${pending?btn('pending',icon('pending',15)+'待确认 '+pending+icon('next',13),'review-link'):''}</div>
 ${day?btn('clearDay',day+icon('close',15),'searchChip'):''}
 ${matches.length?grouped(matches):!rows.length?blank('从第一笔账开始',Ledger.offline?'导入已有账单，或点下方记一笔。':'点下方记一笔，或开启通知自动记账。',Ledger.offline?btn('import','导入账单','chip'):btn('page',icon('auto',16)+'设置自动记账','chip','auto')):blank(day?'当天暂无明细':'本月暂无'+(types[filter]||'明细'),'可切换日期或查看其他月份。')}
 ${Ledger.offline?'<p class="fine center">仅保存在当前浏览器，请定期导出。</p>':''}`;
}
function pendingSheet(){
 const list=rows.filter(r=>!r.category);
 sheet('pending','待确认 · '+list.length+' 笔',list.length?'<p class="sub">这些账单已记入收支，点击补充用途。</p>'+grouped(list,true):blank('用途都已确认','识别不出用途的账单会留在这里'));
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
function autoStatus(){
 if(!cfg.auto)return '未开启';
 if(!cfg.access)return '待授权';
 if(!cfg.connected)return '未连接';
 if(cfg.probe==='failed')return '自检未通过';
 return cfg.last?'上次识别 '+dateText(cfg.last).slice(5)+' '+timeText(cfg.last):'尚未识别交易';
}
function mine(){
 return `${backTop('设置','home')}
 <section class="card compact-settings">
 ${Ledger.offline?'':item('auto','自动记账','','page','auto',autoStatus())}
 ${item('receipt','导入账单','微信、支付宝、历史账本','import')}
 ${item('wallet','每月预算','','budget','',cfg.budget?'¥'+money(cfg.budget):'未设置')}
 ${item('export','导出账单','','export','',rows.length+' 笔')}
 </section>
 <section class="card mt compact-settings">
 ${Ledger.offline?'<p class="pad sub">离线版不读取通知，也不与手机同步。请用同一浏览器打开原文件，清理浏览器数据可能丢失账本。</p>':item('lock','隐私与数据','','privacy')+item('settings','系统应用设置','','permission','app')}</section>
 <p class="fine center">青屿记账 1.4.2　·　${Ledger.offline?'浏览器本地版':'安卓本地版'}</p>`;
}
const permissionRow=(key,title,granted)=>btn('permission',`<div class="grow"><b>${title}</b></div><span class="status ${granted?'good':''}">${granted?'已允许':'去授权'}${icon('next',16)}</span>`,'row',key);
function automatic(){
 const desc=!cfg.auto?'根据新收到的交易通知记账':!cfg.access?'请允许青屿读取通知':!cfg.connected?'通知监听未连接':cfg.last?'上次识别于 '+dateText(cfg.last)+' '+timeText(cfg.last):'监听已连接，尚未识别到交易';
 const alerts=cfg.prompt?cfg.promptAll?'全部交易':'仅用途不明':'已关闭';
 const selected=Object.keys(sources).filter(k=>cfg[k]);
 return `${backTop('自动记账','mine',ico('help','help','帮助'))}
 <div class="enable"><div class="between"><h2 class="line">${icon('auto',21)}通知记账</h2>${sw('auto')}</div><p class="sub">${desc}</p>
 ${cfg.auto&&!cfg.access?btn('permission','允许读取通知','primary full mt','access'):''}</div>
 <section class="card mt compact-settings">
 ${item('search','检查通知','不需要付款','diagnostics')}
 ${item('card','识别来源','按商户和商品自动分类','sources','',selected.length+' 项')}
 ${item('bell','弹窗提醒','','reminders','',alerts)}</section>
 <p class="fine">若鸿蒙 7 上收不到微信或支付宝通知，可在「记一笔」粘贴账单文字，或在设置中导入账单。</p>`;
}
function reminderSheet(){
 sheet('reminders','弹窗提醒',`${line('用途不明时弹窗','先入账，再确认分类',sw('prompt'))}
 ${cfg.prompt?line('已分类也提醒','包括微信、支付宝收款',sw('promptAll'))+
 permissionRow('overlay','悬浮窗',cfg.overlay)+permissionRow('alerts','通知提醒',cfg.alerts)+
 '<p class="fine">部分支付页面会隐藏悬浮窗。回到青屿可确认最近一笔未分类账单。</p>'+btn('testPrompt','测试提醒','secondary full mt'):''}`);
}
function sourceSheet(){
 sheet('sources','识别来源',Object.entries(sources).map(([key,[name,symbol,color]])=>line(name,key==='sms'?'仅限默认短信应用':'',sw(key),`<span class="source" style="color:${color};background:${color}16">${symbol}</span>`)).join('')+
 item('card','添加其他银行应用','','banks')+
 line('平台通知辅助分类','仅补分类，不单独记账',sw('platforms'))+
 '<p class="fine">开启后会读取美团、美团外卖、京东、淘宝、拼多多、淘宝闪购、滴滴和携程的通知。付款信息缺少商户时，尝试匹配 10 秒内同额的支付成功通知。只在本机处理。</p>');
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
 sheet('help','自动记账',`<div class="steps"><b>能识别哪些交易？</b><p>开启通知记账并授权后，青屿会识别有金额、明确结果的人民币交易。仅在支付应用内显示的凭证无法触发记账。</p>
 <b>微信、支付宝没反应？</b><p>用「检查通知」确认青屿能否收到消息。鸿蒙原生支付通知可能无法送达安卓应用。可以在「记一笔」粘贴一笔账单文字，或导入个人对账文件。</p>
 <b>如何自动分类？</b><p>商品用途优先。只看到平台时，美团默认餐饮，京东默认购物。可点开明细修改。若缺少商户，可在「识别来源」开启平台通知辅助分类。</p></div>${btn('test','测试通知文字','secondary full')}`);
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
 <div class="grid" id="categories"></div>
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
function drawCategories(){
 $('typeTabs').innerHTML=tabs('type',types,draft.type);
 $('categories').dataset.kind=draft.type;
 $('categories').innerHTML=cats[draft.type].map(c=>btn('category',badge(c)+c,c===draft.category?'on':'',c)).join('');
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
 if(key==='auto'&&cfg.auto&&!cfg.access){
  sheet('access','开启通知使用权',`<p class="sub">请在系统设置中找到“青屿记账”，允许读取通知。系统授权的范围包括其他通知，应用只处理你选中的来源，不保存原文，不联网。</p>
  <p class="fine">完成后返回这里查看连接状态，随时可在系统设置中撤销。</p><div class="actions">${btn('close','稍后','secondary')}${btn('permission','前往授权','primary','access')}</div>`);
 }
}
document.addEventListener('click',e=>{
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
 case 'sources':sourceSheet();break;
 case 'reminders':reminderSheet();break;
 case 'probe':Ledger.probe();refreshDiagnostics();break;
 case 'edit':edit(rows.find(r=>r.id===+k));break;
 case 'type':if(draft.type!==k){draft.type=k;draft.category='';categoryLocked=false;drawCategories();suggestCategory()}break;
 case 'category':categoryLocked=true;draft.category=k;drawCategories();break;
 case 'save':save();break;
 case 'delete':
    sheet('delete','删除这笔账单？',`<p class="sub">删除后无法恢复，收支统计将同步更新。</p><div class="actions">${btn('edit','取消','secondary',k)}${btn('remove','确认删除','primary',k)}</div>`);break;
 case 'remove':if(Ledger.remove(+k)){closeSheet();appRefresh();toast('已删除')}else toast('删除失败');break;
 case 'search':searchSheet();break;
 case 'pending':pendingSheet();break;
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
 case 'permission':if(!['diagnostics','reminders'].includes(modal))closeSheet();Ledger.permission(k);break;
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
