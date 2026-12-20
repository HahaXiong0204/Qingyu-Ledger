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
   await click('commitBill');
   const rows=await evalPage('Ledger.rows()');
   assert.equal(JSON.parse(rows).length,selected);
   console.log('saved:',selected);
   await evalPage('window.__preReload=true');
   await send('Page.reload',{ignoreCache:true});
   await delay(500);await wait('!window.__preReload && '+ready);
   assert.equal(await evalPage('Ledger.rows()'),rows);
   console.log('rows identical after reload');
   await upload();
   assert.ok(await evalPage('document.querySelector("#sheet").innerText.includes("没有新账单")'));
   assert.equal(await evalPage('Ledger.rows()'),rows);
   assert.equal(exceptions.length,0);
   console.log('PASS repeated XLSX import skipped; no exceptions or console errors');
 } finally {
   await send('Browser.close',{},null);
   socket.close();
 }
}
