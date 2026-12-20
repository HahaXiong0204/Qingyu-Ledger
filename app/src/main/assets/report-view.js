'use strict';
const reportModes={week:'周报',month:'月报',year:'年报',anniversary:'记账周年'};
const reportColors=['#0b907b','#f2ad51','#639ce3','#f48378','#867adc','#65c6bb','#94b66b','#dc83bb','#508aa6','#bf934a','#9da9c9','#809892'];
let reportMode='month',reportAnchor=Date.now(),report,reportPickerYear;
function monthAnchor(){
 const now=Date.now();
 return month===monthText(now)?now:Math.min(now,new Date(month+'-01T12:00').getTime());
}
function md(t){
 const d=new Date(t);return (d.getMonth()+1)+'月'+d.getDate()+'日';
}
function rangeText(start,end,year=false){
 const a=new Date(start),z=new Date(end-1),cross=a.getFullYear()!==z.getFullYear();
 const s=(year||cross?a.getFullYear()+'年':'')+md(start);
 return dateText(start)===dateText(end-1)?s:s+' – '+(cross?z.getFullYear()+'年':'')+
   (cross||a.getMonth()!==z.getMonth()?md(end-1):z.getDate()+'日');
}
function periodName(r){
 if(reportMode==='week')return rangeText(r.start,r.end,true);
 if(reportMode==='month')return monthName(monthText(r.start));
 if(reportMode==='year')return new Date(r.start).getFullYear()+'年';
 return '记账第 '+r.anniversaryIndex+' 年';
}
function compareTitle(){
 const base={week:'上周',month:'上月',year:'去年',anniversary:'上一记账年'}[reportMode];
 return base+(report.current && report.until<report.end?'同期':'');
}
function delta(type){
 const before=report.previous[type],diff=report[type]-before;
 if(cfg.hidden)return '••••';
 if(!report.previous.count||!report.count)return '—';
 if(!diff)return '持平';
 return (diff>0?'↑ ':'↓ ')+(before>0&&type!=='balance'&&Math.abs(diff)<before*100?
   (Math.abs(diff)*100/before).toFixed(1)+'%':'¥'+money(Math.abs(diff)));
}
function ranking(type){
 const grouped=new Map();
 for(const r of report.list)if(r.type===type){
   const name=r.category||'待确认';
   grouped.set(name,(grouped.get(name)||0)+r.cents);
 }
 return Array.from(grouped.entries()).sort((a,b)=>b[1]-a[1]);
}
function summaryText(){
 const r=report,first=ranking('expense')[0],p=r.previous;
 if(!r.count)return '这一期还没有收入或支出。';
 const parts=[];
 if(first)parts.push(esc(first[0])+'占支出的 '+(first[1]/r.expense*100).toFixed(1)+'%');
 if(r.partialPrevious){
   parts.push('上期记录始于'+md(r.firstRecord)+'，对比仅供参考');
 }else if(p.count && !cfg.hidden && (p.expense||r.expense)){
   const diff=r.expense-p.expense;
   parts.push(diff?'总支出比'+compareTitle()+(diff>0?'多':'少')+' ¥'+money(Math.abs(diff)):'总支出与'+compareTitle()+'持平');
 }else if(!first)parts.push('本期只有收入记录');
 return parts.join('。')+'。';
}
function reportHead(showDates=true){
 const r=report,hasPrev=r.prev>=new Date(1970,0,1).getTime()&&r.anniversaryIndex!==1;
 const ann=reportMode==='anniversary';
 const arrow=(i,enabled)=>btn('reportStep',icon(i===1?'next':'prev',20),'ico',i,`aria-label="${i===1?'下一期':'上一期'}" ${!enabled?'disabled':''}`);
 const heading=`<header class="top"><h1>收支总结</h1><div class="line tools">
 ${!showDates||r.current?'':btn('reportJump','回到本期','chip','now')}
 ${ico('toggle',cfg.hidden?'hide':'eye','切换金额可见性','hidden')}${ico('reportHelp','help','了解统计方式')}</div></header>
 <div class="periods">${tabs('period',reportModes,reportMode)}</div>`;
 if(!showDates)return heading;
 return heading+`<div class="between period-nav">${arrow(-1,hasPrev)}
 ${btn('reportPick',periodName(r)+icon('down',15),'line')}
 ${arrow(1,!r.current && r.end<=Date.now())}</div>
 ${ann?`<p class="ann-time">${rangeText(r.start,r.end,true)} · 从首笔收支起算</p>`:''}`;
}
function reportCard(){
 const r=report,head={week:r.current?'本周':'该周',month:r.current?'本月':'该月',year:'年度',anniversary:'记账年度'}[reportMode];
 const label=r.current && r.until<r.end?'截至'+md(r.until-1):'共 '+r.days+' 天';
 return `<div class="report-total">
 <div class="report-water" aria-hidden="true"><svg viewBox="0 0 156 104" fill="none">
 <circle cx="109" cy="36" r="22" fill="#FFD48D"/><path d="M0 69Q40 37 81 49T160 38V102H0" fill="#3EA894"/>
 <path d="M0 84Q52 48 78 58T162 38V104H0" fill="#228C7F"/>
 <path d="M18 91Q71 67 98 71T158 55V105H0" fill="#147B70"/>
 <path d="M55 29q6-2 9 2 3-6 9-6M72 20q4-1 6 1 2-3 6-3" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>
 <path d="M86 64h28m-37 4h25m-2 5h21" stroke="#B3E2CF" stroke-width="1.3" stroke-linecap="round"/>
 </svg></div>
 <div class="r-head">${head}结余（元）<span>${label}</span></div>
 <div class="r-balance" ${moneyStyle(money(r.balance),34,10)}>${money(r.balance)}</div>
 <div class="r-amounts">${['income','expense'].map(t=>btn('reportRows',`<span class="line">${types[t]}${icon('next',13)}</span>
 <strong ${moneyStyle(money(r[t]),20,11)}>${money(r[t])}</strong>`,'',t)).join('')}</div>
 ${btn('reportCompare',`<span>对比${compareTitle()}</span><span>收入 ${delta('income')}</span><span>支出 ${delta('expense')}</span>${icon('next',14)}`,'r-comparison')}
 </div>
 ${r.count?`<section class="card digest"><div class="r-metrics">${[['日均支出',money(Math.round(r.expense/r.days))],['有收支的天数',r.activeDays+' 天'],['收支笔数',r.count+' 笔']].map(([k,v])=>`<div><small>${k}</small><strong ${moneyStyle(v,16,9)}>${v}</strong></div>`).join('')}</div>
 <div class="r-note">${icon('trend',18)}<span>${summaryText()}</span></div></section>`:''}`;
}
function bucketName(i){
 const b=report.buckets[i],n=report.buckets[i+1];
 if(reportMode==='year')return new Date(b.start).getMonth()+1+'月';
 if(reportMode==='anniversary')return rangeText(b.start,n?n.start:report.end);
 return md(b.start);
}
function formatScale(n){
 if(cfg.hidden)return '';
 if(n>=1000000)return (n/1000000).toFixed(1)+'万';
 return String(Number((n/100).toFixed(n<1000?2:0)));
}
function trend(){
 const r=report,bs=r.buckets,shown=bs.filter(b=>b.start<r.until);
 const year=bs.length===12;
 const top=Math.max(...shown.map(b=>b[statType]),1);
 const peak=bs.findIndex(b=>b[statType]===top);
 const nice=Math.pow(10,Math.floor(Math.log10(top)))/2;
 const cap=Math.ceil(top/nice)*nice;
 const W=320,H=100,left=cfg.hidden?6:41,x=i=>left+(i+.5)*(W-left)/bs.length;
 const y=n=>H-H*n/cap+9;
 const marks=[cap,cap/2,0].map(n=>`<line x1="${left}" x2="${W}" y1="${y(n)}" y2="${y(n)}" stroke="#e4ece8" stroke-dasharray="3 3"/>
 <text x="${left-5}" y="${y(n)+3}" text-anchor="end">${formatScale(n)}</text>`).join('');
 const labels=bs.map((b,i)=>{
    if(bs.length>12 && !([0,4,9,14,19,24,bs.length-1].includes(i)))return '';
    const text=year?(reportMode==='year'?i+1:(new Date(b.start).getMonth()+1)):bs.length===7?'周'+'一二三四五六日'[i]:i+1;
    return `<text x="${x(i)}" y="127" text-anchor="middle" fill="${b.start<r.until?'#607d75':'#adbdb8'}">${text}</text>`;
 }).join('');
 const pts=shown.map((b,i)=>x(i)+','+y(b[statType])).join(' ');
 const data=year?shown.map((b,i)=>`<rect x="${x(i)-6}" y="${y(b[statType])}" width="12" height="${H*b[statType]/cap}" rx="3" fill="${i===peak?'#078373':'#83cbbb'}"/>`).join(''):
 `<defs><linearGradient id="r-grad" x2="0" y2="1"><stop stop-color="#55c2a8" stop-opacity=".45"/><stop offset="1" stop-color="#55c2a8" stop-opacity=".035"/></linearGradient></defs>
 <polygon fill="url(#r-grad)" points="${x(0)},109 ${pts} ${x(shown.length-1)},109"/>
 <polyline points="${pts}" fill="none" stroke="#078373" stroke-width="2.2" stroke-linejoin="round"/>
 ${shown.map((b,i)=>`<circle cx="${x(i)}" cy="${y(b[statType])}" r="${i===peak?4.6:bs.length===7?3.5:2}" fill="${i===peak?'#ffb24f':'#078373'}" stroke="white" stroke-width="1.2"/>`).join('')}`;
 return `<section class="card report-block">
 <div class="between"><h2>${types[statType]}趋势</h2>${tabs('stat',{expense:'支出',income:'收入'},statType)}</div>
 ${r[statType]?`<div class="r-axis">${year?(reportMode==='year'?'按月':'按记账月'):'按日'} · 元</div>
 <div class="plot"><svg viewBox="0 0 320 135" role="img" aria-label="${types[statType]}趋势图">${marks}${labels}${data}</svg>
 <div class="r-hits" style="left:${left/W*100}%">${bs.map((b,i)=>btn('reportDetails','', '',i,`aria-label="查看${bucketName(i)}明细" ${b.start>=r.until?'disabled':''}`)).join('')}</div></div>
 ${btn('reportDetails',`<span class="grow">${types[statType]}最高　${bucketName(peak)}</span><strong>¥${money(top)}</strong>${icon('next',15)}`,'line r-peak',peak)}`:`<p class="sub center r-none">本期暂无${types[statType]}记录</p>`}
 </section>`;
}

function categories(){
 const data=ranking(statType),total=report[statType];
 if(!total)return '';
 let n=0;
 const stops=data.map(([,value],i)=>{
   const a=n;n+=value/total*100;
   return reportColors[i%reportColors.length]+' '+a+'% '+n+'%';
 }).join(',');
 const major=report.list.filter(r=>r.type===statType).sort((a,b)=>b.cents-a.cents).slice(0,3);
 return `<section class="card report-block">
 <div class="between"><h2>${types[statType]}排行</h2></div>
 <div class="donut" style="background:conic-gradient(${stops})"><div><small>${types[statType]}合计</small><h2 ${moneyStyle(money(total),17,10)}>${money(total)}</h2></div></div>
 ${data.map(([name,v],i)=>btn('breakdown',`<i class="r-dot" style="background:${reportColors[i%reportColors.length]}"></i><b class="grow">${esc(name)}</b><small>${(v/total*100).toFixed(1)}%</small><b>${money(v)}</b>${icon('next',14)}`,'row',name)).join('')}</section>
 <section class="card report-block"><h2>大额${types[statType]}</h2>
 ${major.map(r=>btn('edit',`${badge(r.category)}<div class="grow"><b class="ell">${esc(r.merchant||r.category||'待确认')}</b><small class="ell">${dateText(r.time)} · ${esc(r.channel)}</small></div><b class="${r.type}">${signed(r)}${money(r.cents)}</b>`,'row',r.id)).join('')}</section>`;
}
function budgetBlock(){
 const budget=cfg.budget,spend=report.expense;
 const extra=spend>budget;
 return `<section class="card report-block"><div class="between"><h2>每月预算</h2>${btn('budget',budget?'修改':'设置预算','chip')}</div>
 ${budget?`<p class="mt">${extra?'超出预算':report.current?'剩余预算':'未用预算'} <b class="${extra?'red':'green'}">¥${money(Math.abs(budget-spend))}</b></p>
 <div class="bar"><i style="width:${Math.min(100,spend/budget*100)}%;${extra?'background:#d56657':''}"></i></div>
 <small>支出 ${money(spend)} / 预算 ${money(budget)}</small>`:'<p class="sub mt">设置每月支出上限，查看剩余额度。</p>'}</section>`;
}
function monthTable(){
 const ann=reportMode==='anniversary';
 const head=ann?'记账月':'月份';
 const active=report.buckets.filter(b=>b.count);
 const saved=active.filter(b=>b.income>b.expense);
 const best=saved.reduce((a,b)=>!a||b.income-b.expense>a.income-a.expense?b:a,null);
 const rate=report.income?report.balance*100/report.income:null;
 return `<section class="card report-block">
 <div class="between"><h2>逐月收支</h2>${!cfg.hidden&&rate!==null?'<small>结余率 '+rate.toFixed(1)+'%</small>':''}</div>
 <p class="r-year-note">有记录的 ${active.length} 个月中，${saved.length} 个月有结余。${best?'结余最高的是'+bucketName(report.buckets.indexOf(best))+'，共 ¥'+money(best.income-best.expense)+'。':''}</p>
 <div class="r-table">
 <div class="r-table-row"><small>${head}</small><small>收入</small><small>支出</small><small>结余</small></div>
 ${report.buckets.map((b,i)=>{
    if(b.start>=report.until)return '';
    const values=[b.income,b.expense,b.income-b.expense];
    return btn(ann?'reportDetails':'reportMonth',`<span>${ann?'第'+(i+1)+'月':bucketName(i)}${icon('next',12)}</span>${values.map((n,j)=>`<span class="${j===2?(n<0?'red':'green'):''}">${b.count?money(n):'—'}</span>`).join('')}`,'r-table-row',i);
 }).join('')}
 </div><p class="fine">${ann?'按首笔收支的日期逐月划分，点击查看日期与明细。':'点击月份查看月报。'}横线表示当月无收支。</p></section>`;
}
function stats(){
 report=Reports.build(rows,reportMode,reportAnchor);
 report.firstRecord=rows.reduce((t,r)=>r.type==='transfer'?t:Math.min(t,r.time),Infinity);
 report.partialPrevious=report.previous.count>0 && dateText(report.firstRecord)>dateText(report.previousStart);
 const monthly=reportMode==='month';
 const yearly=reportMode==='year'||reportMode==='anniversary';
 if(reportMode==='anniversary' && !(report.firstRecord<=Date.now())){
   return `<div class="stats">${reportHead(false)}${blank('从第一笔收支开始','有了第一笔收支，记账周年会按这一天起算。',btn('new',icon('add',16)+'记一笔','chip'))}</div>`;
 }
 return `<div class="stats">${reportHead()}${reportCard()}
 ${report.count?trend():blank('本期还没有收支记录','切换时间查看其他报告，或添加账单。')}
 ${monthly&&cfg.budget?budgetBlock():''}${report.count&&yearly?monthTable():''}
 ${categories()}<p class="fine">转账与信用卡还款不计入收支，退款记作收入。${report.current?'当前周期统计至今天。':''}</p></div>`;
}
function navigateReport(mode,anchor){
 reportMode=mode;reportAnchor=Math.min(Date.now(),anchor);
 if(mode==='month')month=monthText(reportAnchor);
 if(modal)closeSheet();
 render();window.scrollTo(0,0);
}
function reportPicker(y){
 const now=new Date(),currentYear=now.getFullYear();
 reportPickerYear=y;
 if(reportMode==='week'){
   sheet('r-date','选择一周',`<p class="sub">选择一周中的任意一天。</p><label class="field"><span>日期</span><input type="date" id="reportDate" min="1970-01-01" max="${dateText(now)}" value="${dateText(report.start)}"></label>
   <div class="actions">${btn('reportJump','回到本周','secondary','now')}${btn('reportJump','查看周报','primary','date')}</div>`);
   return;
 }
 let content='';
 if(reportMode==='anniversary'){
   const current=Reports.build(rows,'anniversary',Date.now());
   let start=current.start;
   for(let i=current.anniversaryIndex;i>0;i--){
     const span=Reports.build(rows,'anniversary',start);
     content+=btn('reportJump',`<div class="grow">第 ${i} 年<small>${rangeText(span.start,span.end,true)}</small></div>${icon(report.start===start?'tick':'next',17)}`,'row',start);
     start=span.prev;
   }
 }else if(reportMode==='year'){
   let first=currentYear-5;
   for(const r of rows)if(r.type!=='transfer')first=Math.min(first,new Date(r.time).getFullYear());
   first=Math.max(1970,Math.min(first,y));
   content='<div class="months">'+Array.from({length:currentYear-first+1},(_,i)=>{
     const year=currentYear-i;
     return btn('reportJump',year+'年',year===y?'on':'',new Date(year,0,1).getTime());
   }).join('')+'</div>';
 }else{
   content=`<div class="between">${ico('reportPick','prev','上一年',-1)}<h2>${y}年</h2>${ico('reportPick','next','下一年',1)}</div>
    <div class="months">${Array.from({length:12},(_,i)=>{
      const t=new Date(y,i,1).getTime();
      return btn('reportJump',(i+1)+'月',report.start===t?'on':'',t,t>now?'disabled':'');
    }).join('')}</div>`;
 }
 sheet('r-date','选择'+reportModes[reportMode],content+`<div class="actions">${btn('reportJump','回到本期','primary','now')}</div>`);
}
function compareReport(){
 const r=report,p=r.previous;
 sheet('compare','对比'+compareTitle(),`<div class="r-ranges"><p>本期　${rangeText(r.start,r.until,true)}</p><p>上期　${rangeText(r.previousStart,r.previousUntil,true)}</p></div>
 ${p.count?`<div class="r-table"><div class="r-table-row"><small>项目</small><small>本期</small><small>上期</small><small>变化</small></div>
 ${['income','expense','balance'].map(t=>`<div class="r-table-row"><span>${types[t]||'结余'}</span><span>${money(r[t])}</span><span>${money(p[t])}</span><span>${delta(t)}</span></div>`).join('')}</div>`:'<p class="sub mt">上期没有收支记录，暂不计算变化幅度。</p>'}
 <p class="fine">${r.partialPrevious?'最早的收支记录是 '+dateText(r.firstRecord)+'，上期数据可能不完整。':''}${r.current?'当前周期与上期相同进度比较，遇到较短月份截止到月末。':'历史周期与上一个完整周期比较。'}金额以元为单位，变化根据已记录账单计算。</p>`);
}
function reportAction(a,k){
 const r=report;
 switch(a){
 case 'period':navigateReport(k,Date.now());break;
 case 'reportStep':navigateReport(reportMode,+k>0?r.next:r.prev);break;
 case 'reportPick':
   reportPicker(k?Math.min(new Date().getFullYear(),Math.max(1970,reportPickerYear+Number(k))):new Date(r.start).getFullYear());break;
 case 'reportJump':{
   const t=k==='now'?Date.now():k==='date'?new Date($('reportDate').value+'T00:00').getTime():Number(k);
   if(!Number.isFinite(t)||t>Date.now()||new Date(t).getFullYear()<1970)return toast('请选择有效日期');
   navigateReport(reportMode,t);break;
 }
 case 'reportMonth':navigateReport('month',r.buckets[+k].start);break;
 case 'reportCompare':compareReport();break;
 case 'stat':statType=k;render();break;
 case 'breakdown':sheet('breakdown',esc(k)+' · '+types[statType],grouped(r.list.filter(x=>x.type===statType&&(x.category||'待确认')===k),true));break;
 case 'reportRows':sheet('breakdown',types[k]+'明细',grouped(r.list.filter(x=>x.type===k),true)||'<p class="sub">本期没有这类记录</p>');break;
 case 'reportDetails':{
   const b=r.buckets[+k];
   const more=reportMode==='year'?btn('reportMonth','查看当月月报'+icon('next',14),'chip',k):'';
   sheet('breakdown',bucketName(+k)+' · 收支',`<div class="r-ranges">收入 ${money(b.income)}　支出 ${money(b.expense)}　共 ${b.count} 笔</div>${more}${grouped(b.list,true)}`);break;
 }
 case 'reportHelp':
    sheet('report-help','总结怎么算？',`<div class="steps"><b>周报、月报、年报</b><p>每周从周一开始，月报和年报按自然月、自然年统计。点击日期选择历史周期。</p>
    <b>记账周年</b><p>从账本里第一笔收入或支出开始，每满一年生成一个完整周期。满年之前也能查看进度。更改最早的记录会改变周年日期。</p>
    <b>结余和日均支出</b><p>结余等于收入减支出。日均支出按已过的日历天数计算，包含零支出的日子。退款记作收入，转账和信用卡还款不计入统计。</p>
    <b>查看变化</b><p>点击对比栏查看两期金额和日期。当前周期与上期同期比较，历史周期与前一个完整周期比较。没有上期记录时不计算涨跌。点击趋势图和分类可查看明细。</p></div>`);break;
 }
}
