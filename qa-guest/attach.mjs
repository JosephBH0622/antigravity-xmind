import {chromium} from 'playwright';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {profile,sample,local,out,delay,json} from './system.mjs';
import assert from 'node:assert/strict';
const [port,p]=readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n');
assert.ok(/^[0-9]+$/.test(port.trim()));
const connect=async()=>{
 for(let attempt=0;attempt<2;attempt++){
  try{return await chromium.connectOverCDP('ws://127.0.0.1:'+port.trim()+p.trim(),{noDefaults:true,timeout:45000})}
  catch(e){console.log('CDP handshake retry',attempt+1);await delay(2000);}
 }
 throw Error('Cannot attach to isolated application using CDP');
};
export const browser=await connect();
export const page=await (async ()=>{
 for(let i=0;i<100;i++){
  const tabs=browser.contexts().flatMap(c=>c.pages());
  const found=tabs.find(t=>t.url().startsWith(local(sample)+'/')||/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):/.test(t.url()));
  if(found)return found;
  if(i===99){
   const surfaces=tabs.map(t=>({opener:t.url().split(':')[0],diagnostic:t.url().startsWith('chrome-error://')?'error':'initial'}));
   json('bootstrap-targets',surfaces);
   if(tabs.length){
    const app=tabs.find(t=>t.url().startsWith('file:///')||t.url()==='about:blank');
    if(app)return app;
   }
   // Isolated app with no other users. Ask Chromium for an empty local test window.
   if(browser.contexts().length)return await browser.contexts()[0].newPage();
  }
  await delay(250);
 }
 throw Error('No renderer became available in the isolated app');
})();
export const landing=local(join(sample,'window.html'));
export const snap=async name=>{const where=join(out,'screens');mkdirSync(where,{recursive:true});await page.screenshot({path:join(where,name+'.png'),timeout:9000});};
export const finish=async()=>{await page.goto(landing,{timeout:8000}).catch(()=>{});await browser.close()};
const ua=await page.evaluate(()=>navigator.userAgent);
if(process.env.QA_PAIR?.startsWith('electron')){
 assert.ok(!ua.includes('Antigravity/')&&ua.includes('Electron/44.9.1')&&ua.includes('Chrome/152.0.7977.167'));
}else assert.match(ua,/Antigravity\/2\.43\.1/i);
console.log('Rendering inside',ua.match(/(Antigravity|Chrome|Electron)\/[\d.]+/gi));
await page.setViewportSize({width:1137,height:950});
