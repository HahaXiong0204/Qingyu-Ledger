const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {workbook}=require('./BillReaderTest.js');
fs.mkdirSync('build',{recursive:true});
const profile=fs.mkdtempSync(path.resolve('build/chromium-smoke-'));
const html=require('node:url').pathToFileURL(path.resolve('dist/青屿离线账本.html')).href;
const xlsx=path.join(profile,'example.xlsx');
fs.writeFileSync(xlsx,workbook());
const chrome=require('node:child_process').spawn(process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync',
 '--disable-extensions','--disable-component-update','--disable-default-apps','--disable-gpu',
 '--host-resolver-rules=MAP * ~NOTFOUND','--proxy-server=127.0.0.1:1','--user-data-dir='+profile,
 '--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','about:blank'
],{windowsHide:true});
const timer=setTimeout(()=>{console.error('timed out');process.exitCode=1;chrome.kill();},35000);
let start=false;
chrome.on('exit',code=>{clearTimeout(timer);if(!start||code)process.exitCode=1;console.log('isolated chrome exit',code)});
chrome.stderr.on('data',chunk=>{
 const msg=chunk.toString(),m=msg.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
 if (m&&!start){start=true;run(m[1]).catch(e=>{ console.error(e); process.exitCode=1; chrome.kill(); });}
 else if(!start)console.error(msg.slice(0,300));
});
async function run(endpoint){
 const socket=new WebSocket(endpoint);
 await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no;});
 let id=0,sessionId;
 const waits=new Map(),exceptions=[];
 function send(method,params={},session=sessionId){
   return new Promise((resolve,reject)=>{
     waits.set(++id,{resolve,reject});socket.send(JSON.stringify({method,params,id,sessionId:session||undefined}));
   });
 }
 socket.onmessage=e=>{
   const p=JSON.parse(e.data);
   if (p.id) {const w=waits.get(p.id);waits.delete(p.id);p.error?w.reject(p.error):w.resolve(p.result)}
   if (p.method==='Runtime.exceptionThrown'||p.method==='Log.entryAdded'&&p.params.entry.level==='error'){console.error(p.params);exceptions.push(p.method)}
   if(p.method==='Page.javascriptDialogOpening'){console.error('Dialog',p.params.message);send('Page.handleJavaScriptDialog',{accept:true});exceptions.push('alert')}
 };
 console.log((await send('Browser.getVersion')).product);
 const {targetId}=await send('Target.createTarget',{url:'about:blank'});
 sessionId=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
 for (const m of ['Runtime','Page','Log','Network'])await send(m+'.enable');
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 const evalPage=async(expression)=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const delay=n=>new Promise(r=>setTimeout(r,n));
 async function wait(expr){
   for(let i=0;i<50;i++){if(await evalPage(expr))return;await delay(100)}
   throw Error('timeout: '+expr+' / '+await evalPage('document.body?.innerText.slice(-200)'));
 }
 const click=name=>evalPage('document.querySelector(\'[data-action="'+name+'"]\').click()');
 async function touchGesture(x,y,dx,dy){
   const touch=(type,touchPoints)=>send('Input.dispatchTouchEvent',{type,touchPoints});
   await touch('touchStart',[{x,y}]);
   for(const step of [0.2,0.5,0.8,1]){
     await delay(35);
     await touch('touchMove',[{x:x+step*dx,y:y+step*dy}]);
   }
   await touch('touchEnd',[]);
 }
 async function openSwipe(id,dx,dy){
   const selector=`#page .entry[data-arg="${id}"]`;
   const [x,y]=await evalPage(`(() => {
     const entry=document.querySelector(${JSON.stringify(selector)});
     entry.scrollIntoView({block:"center"});
     const rect=entry.getBoundingClientRect();
     return [rect.left+rect.width*0.7, rect.top+rect.height/2];
   })()`);
   await touchGesture(x,y,dx,dy);
 }
 async function tapSwipeDelete(id){
   const selector=`#page .swipe-open [data-action=swipeDelete][data-arg="${id}"]`;
   await wait(`!!document.querySelector(${JSON.stringify(selector)})`);
   await delay(200);
   const [x,y]=await evalPage(`(() => {
     const rect=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
     return [rect.left+rect.width/2, rect.top+rect.height/2];
   })()`);
   assert.equal(await evalPage(`document.elementFromPoint(${x},${y})?.dataset.action`),'swipeDelete');
   await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
   await delay(65);
   await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await wait('!!document.querySelector("#sheet [data-action=remove]")');
 }
 async function upload(){
   // The home shortcut only appears when the ledger is empty.
   if(!await evalPage('!!document.querySelector("[data-action=import]")')){
     await evalPage('document.querySelector("[aria-label=设置]").click()');
     await wait('!!document.querySelector("[data-action=import]")');
   }
   await click('import');
   const {root}=await send('DOM.getDocument');
   const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#billFile'});
   await send('DOM.setFileInputFiles',{nodeId,files:[xlsx]});
   await wait('!document.querySelector("#billFile")');
   console.log((await evalPage('document.querySelector("#sheet").innerText')).slice(0,300));
 }
 try{
   await send('Page.navigate',{url:html});
   const ready='document.readyState==="complete" && !!document.querySelector("[aria-label=设置]")';
   await wait(ready);
   assert.equal(await evalPage('Ledger.rows()'),'[]');
   console.log('offline app loaded, fresh profile');
   await upload();
   const selected=await evalPage('document.querySelectorAll("#reviewList input:checked").length');
   assert.ok(selected>0);
   assert.equal(await evalPage('document.querySelector("#reviewList b").textContent'),'餐饮');
   assert.match(await evalPage('document.querySelector("#reviewList small").textContent'),/微信支付 · 青屿&咖啡$/);
   await click('commitBill');
   const rows=await evalPage('Ledger.rows()');
   assert.equal(JSON.parse(rows).length,selected);
   assert.equal(await evalPage('document.querySelector("#page .entry b").textContent'),'餐饮');
   assert.equal(await evalPage('document.querySelector("#page .entry small").textContent'),'12:36 · 微信支付 · 青屿&咖啡');
   console.log('saved:',selected);
   await evalPage('window.__preReload=true');
   await send('Page.reload',{ignoreCache:true});
   await delay(500);await wait('!window.__preReload && '+ready);
   assert.equal(await evalPage('Ledger.rows()'),rows);
   console.log('rows identical after reload');
   await upload();
   assert.ok(await evalPage('document.querySelector("#sheet").innerText.includes("没有新账单")'));
   assert.equal(await evalPage('Ledger.rows()'),rows);
   await evalPage('closeSheet();setPage("home");searchSheet();$("query").value="青屿&咖啡";$("query").oninput()');
   assert.equal(await evalPage('document.querySelector("#results .entry b").textContent'),'餐饮');
   await evalPage('closeSheet();setPage("stats");navigateReport("month",JSON.parse(Ledger.rows())[0].time)');
   assert.equal(await evalPage('document.querySelector(".report-block .entry b").textContent'),'餐饮');
   assert.match(await evalPage('document.querySelector(".report-block .entry small").textContent'),/微信支付 · 青屿&咖啡$/);
   await evalPage('Ledger.save(JSON.stringify({type:"expense",cents:600,time:Date.now(),merchant:"禾",channel:"微信支付"}));appRefresh();pendingSheet()');
   assert.equal(await evalPage('document.querySelector("#sheet .entry .tag").textContent'),'待确认');
   assert.match(await evalPage('document.querySelector("#sheet .entry small").textContent'),/微信支付 · 禾$/);
   const [first,second,income,unselected]=await evalPage(`["expense","expense","income","expense"].map((type,index)=>
     Ledger.save(JSON.stringify({type,cents:1500+index,time:Date.now(),channel:"银行卡",merchant:"测试商户"+index,note:"测试备注"+index})))`);
   await evalPage('appRefresh()');
   const beforeBatch=JSON.parse(await evalPage('Ledger.rows()'));
   await click('startPendingBatch');
   await click('pendingToggleAll');
   assert.equal(await evalPage('$("pendingChoices").querySelectorAll("input:checked").length'),4);
   await click('pendingToggleAll');
   assert.equal(await evalPage('$("pickPendingCategory").disabled'),true);
   for(const id of [first,second]){
     await evalPage(`document.querySelector('#pendingChoices input[value="${id}"]').click()`);
   }
   await click('pickPendingCategory');
   assert.equal(await evalPage('document.querySelector("[data-action=confirmPendingBatch]").disabled'),true);
   await evalPage(`[...document.querySelectorAll("[data-action=setPendingCategory]")].find(b=>b.dataset.arg==="交通").click()`);
   await click('confirmPendingBatch');
   const afterBatch=JSON.parse(await evalPage('Ledger.rows()'));
   assert.deepEqual(afterBatch,beforeBatch.map(row=>[first,second].includes(row.id)?{...row,category:'交通'}:row));
   assert.ok(afterBatch.some(row=>row.id===income&&row.category===''));
   assert.ok(afterBatch.some(row=>row.id===unselected&&row.category===''));

   await evalPage('closeSheet();setPage("home");month=monthText(Date.now());render()');
   await send('Emulation.setDeviceMetricsOverride',{width:390,height:780,deviceScaleFactor:1,mobile:true});
   await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
   await delay(250);
   await openSwipe(second,0,100);
   await delay(350);
   assert.equal(await evalPage('document.querySelector(".swipe-open")===null && $("layer").hidden'),true);
   await openSwipe(first,-110,2);
   await openSwipe(second,-108,2);
   assert.equal(await evalPage('document.querySelectorAll(".swipe-open").length'),1);
   await tapSwipeDelete(second);
   await evalPage('document.querySelector("#sheet .secondary").click()');
   assert.deepEqual(JSON.parse(await evalPage('Ledger.rows()')),afterBatch);
   await delay(180);
   await openSwipe(second,-108,2);
   await tapSwipeDelete(second);
   await click('remove');
   assert.deepEqual(JSON.parse(await evalPage('Ledger.rows()')),afterBatch.filter(row=>row.id!==second));

   await evalPage('month="2023-02";filter="income";appRefresh(0,false,"new")');
   assert.deepEqual(await evalPage('[modal,draft.type,$("date").value===dateText(Date.now())]'),['edit','expense',true]);
   await evalPage('$("amount").value="49.99";$("merchant").value="示例";$("note").value="保留";$("channel").value="银行卡"');
   await click('addCategory');
   await evalPage('appBack()');
   assert.equal(await evalPage('$("amount").value'),"49.99");
   await click('addCategory');
   const submitName=async label=>{
     await evalPage(`$("customName").value=${JSON.stringify(label)}`);await click('saveCategory');
   };
   for(const value of ['  ','待确认',' 餐饮 ','1234567890123']){
     await submitName(value);
     assert.equal(await evalPage('$("categoryHint").classList.contains("red")'),true);
   }
   await evalPage('document.querySelector("[data-arg=paw]").click()');
   await submitName('  宠物  ');
   assert.deepEqual(await evalPage('[draft.category,$("amount").value,$("merchant").value,$("note").value,$("channel").value]'),
      ['宠物','49.99','示例','保留','银行卡']);
   await evalPage('appRefresh(0,false,"home")');
   assert.equal(await evalPage('modal'),"edit");
   await click('save');
   await evalPage('window.__preReload=true');
   await send('Page.reload',{ignoreCache:true});
   await delay(400);await wait('!window.__preReload && '+ready);
   assert.deepEqual(await evalPage('cfg.customCategories'),[{type:'expense',name:'宠物',icon:'paw'}]);
   assert.equal(await evalPage('categoryNames("income").includes("宠物")'),false);
   assert.equal(await evalPage('document.querySelector("#page .entry b").textContent'),'宠物');
   await evalPage('appRefresh(0,false,"pending")');
   await click('startPendingBatch');await click('pendingToggleAll');await click('pickPendingCategory');
   assert.equal(await evalPage('!!document.querySelector("[data-action=setPendingCategory][data-arg=宠物]")'),true);
   await click('addCategory');await submitName('零食&咖啡');
   assert.equal(await evalPage('pendingCategory'),'零食&咖啡');
   await click('confirmPendingBatch');
   assert.ok(await evalPage('rows.some(r=>r.category==="零食&咖啡")'));
   await evalPage('closeSheet();setPage("stats");navigateReport("month",Date.now())');
   assert.ok(await evalPage('ranking("expense").some(([name,v])=>name==="宠物"&&v===4999)'));
   await evalPage('setPage("mine")');await click('manageCategories');
   for(const type of ['income','transfer']){
     await evalPage(`document.querySelector('[data-action=categoryGroup][data-arg="${type}"]').click()`);
     await click('addCategory');await submitName('<b>测试</b>');
     assert.ok(await evalPage('$("sheet").textContent.includes("<b>测试</b>")'));
   }
   await evalPage('document.querySelector("[data-action=categoryGroup][data-arg=expense]").click()');
   const beforeRemoval=await evalPage('Ledger.rows()');
   await click('removeCategory');await click('confirmRemoveCategory');
   assert.equal(await evalPage('categoryNames("expense").includes("宠物")'),false);
   assert.equal(await evalPage('Ledger.rows()'),beforeRemoval);
   await evalPage('appRefresh(0,false,"home")');
   assert.equal(await evalPage('page'),'home');
   assert.equal(await evalPage('document.querySelector("#page .entry b").textContent'),'宠物');

   // Only the test page gets this simulated Android bridge. Keep real local storage unchanged.
   await evalPage(`window.fakeSettings={background:true,prompt:true,wechat:true,bank:true,
      diagnostics:Object.fromEntries(Object.keys(sources).map(k=>[k,{}]))};
      window.Ledger={...Ledger,offline:false,settings:()=>JSON.stringify(fakeSettings),
      toggle:(k,v)=>fakeSettings[k]=v,permission:k=>window.requested=k};
      appRefresh(0,true)`);
   await click('enable');
   await click('close');
   assert.equal(await evalPage('!!cfg.auto'),false);
   await click('enable');
   await click('authorize');
   assert.equal(await evalPage('window.requested'),'access');
   const headline=()=>evalPage('document.querySelector(".setup-title").textContent');
   assert.match(await headline(),/需要通知使用权/);
   await evalPage('fakeSettings.access=true;appRefresh()');
   assert.match(await headline(),/连接已断开/);
   await evalPage('fakeSettings.connected=true;appRefresh()');
   assert.match(await headline(),/常驻未启动/);
   await evalPage('fakeSettings.running=true;refreshDiagnostics()');
   assert.match(await headline(),/后台运行中/);
   await click('background');
   await evalPage('document.querySelector("#sheet [data-arg=background]").click()');
   assert.equal(await evalPage('cfg.background'),false);
   await click('close');
   await click('reminders');
   for (const mode of ['all','off','pending']){
     await evalPage(`document.querySelector('#sheet [data-arg="${mode}"]').click()`);
     assert.deepEqual(await evalPage('[cfg.auto,cfg.prompt,cfg.promptAll]'),[true,mode!=='off',mode==='all']);
   }
   await click('close');
   await evalPage('fakeSettings.wechat=fakeSettings.bank=false;appRefresh()');
   assert.match(await headline(),/未选择记账来源/);
   await click('diagnostics');
   assert.match(await evalPage('$("diagnosticRows").textContent'),/此来源已关闭/);
   await click('close');
   await evalPage('document.querySelector("[data-arg=auto]").click()');
   assert.equal(await evalPage('!!cfg.auto'),false);
   assert.equal(exceptions.length,0);
   console.log('PASS XLSX import, batch confirmation, swipe, shortcuts, custom categories, setup, background and reminder states');
 } finally {
   await send('Browser.close',{},null);
   socket.close();
 }
}
