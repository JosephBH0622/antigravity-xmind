import {mkdirSync,existsSync,readFileSync,writeFileSync,cpSync,readdirSync,copyFileSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {root,out,work,home,plugin,profile,sample,maps,hostExe,os,mac,linux,win,toolEnv,json,prep,delay,safe,local,restoreFixtures} from './system.mjs';
prep();
const suite=dirname(fileURLToPath(import.meta.url));
const comparison=process.env.QA_PAIR?.startsWith('electron');
const launched={host:basename(hostExe),platform:os,control:!!comparison};
const ctrl={};
const safeAppMsg=s=>s.split('\n').filter(l=>/FATAL|error while loading|not found|missing x server|cannot open display|^Error:|[Pp]ermission denied|[Ff]ailed to launch/i.test(l)&&!/token|secret|http[s]?:|key=|[0-9a-z]{28,}/i.test(l)).slice(0,6).map(l=>l.slice(0,130));
const init=async()=>{
 assert.ok(existsSync(hostExe),'missing application');
 const flags=['--user-data-dir='+profile,'--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding'];
 if(linux)flags.push('--ozone-platform=x11');
 if(mac&&process.env.IME_SCENARIO==='engine'){
  assert.ok(process.env.QA_KEYS==='synthetic-only'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.GITHUB_ACTIONS==='true');
  launched.textInputProfile=process.env.QA_PAIR;
  if(process.env.QA_PAIR==='comparison')flags.push('--disable-features=DelayUpdateWindowsAfterTextInputStateChanged');
 }
 if(mac&&process.env.IME_SCENARIO==='features'&&['stock','immediate','combined'].includes(process.env.QA_PAIR)){
   assert.ok(process.env.QA_KEYS==='synthetic-only'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.GITHUB_ACTIONS==='true');
   const which=process.env.QA_PAIR;
   assert.ok(['stock','immediate','combined'].includes(which));
   flags.push('--enable-automation');
   if(which!=='stock')flags.push('--disable-features=DelayUpdateWindowsAfterTextInputStateChanged');
   launched.overrideRequest=which
 }
 if(comparison){
   assert.ok(hostExe.includes('/xmind-official/electron-control/')&&mac);
   flags.push('--qa-control='+process.env.QA_PAIR,'--qa-sample='+sample,'--enable-automation');
   if(process.env.QA_PAIR==='electronOverwritten')flags.push('--disable-features=DelayUpdateWindowsAfterTextInputStateChanged');
   flags.push(join(suite,'electron-window.cjs'));
 }
 const env={...toolEnv(),XMIND_PLUGIN_DATA:join(work,'viewer-state')};
 if(!process.env.XMIND_REUSE_TEST_APP){
   ctrl.child=spawn(hostExe,flags,{cwd:sample,stdio:['ignore','ignore','pipe'],env,windowsHide:false});
   ctrl.child.on('exit',(code,signal)=>json('exit',{code,signal,closed:'application process',issues:safeAppMsg(log)}));
   let log='';
   ctrl.child.stderr.on('data',b=>log=(log+b.toString()).slice(-10000));
   ctrl.child.on('error',e=>console.error('Launch',safe(e)));
   for(let i=0;i<260&&!existsSync(join(profile,'DevToolsActivePort'));i++){
    if(ctrl.child.exitCode!==null||ctrl.child.signalCode)break;
    await delay(250);
   }
   if(!existsSync(join(profile,'DevToolsActivePort')))throw Error('App did not start ('+ctrl.child.exitCode+', '+ctrl.child.signalCode+') '+safeAppMsg(log).join('\n'));
 }
 await delay(2800);
 const {page,browser,finish}=await import('./attach.mjs');
 await page.waitForFunction(()=>document.body.innerText.trim().length>0,undefined,{timeout:4000}).catch(()=>{});
 launched.renderer=await page.evaluate(()=>({ua:navigator.userAgent,platform:navigator.platform,language:navigator.language,dpr:devicePixelRatio,requiresLogin:/Continue with Google|enterprise SSO|Sign in|登录/.test(document.body.innerText)}));
 const execs = [join(profile,'bin'),join(home,'.gemini','antigravity','bin'),join(home,'.gemini','config','bin')];
 const sdks=[join(home,'.gemini','config','node_modules','sidecar_sdk'),join(home,'.gemini','antigravity','lib','node_modules','sidecar_sdk')];
 if(comparison){
   const anchor=join(work,'..','keyboard-host','home','.gemini','config','node_modules','sidecar_sdk');
   assert.ok(existsSync(join(anchor,'index.mjs')));
   sdks.push(anchor);
   launched.effective=JSON.parse(readFileSync(join(sample,'effective.json'),'utf8'));
 }
 if(process.env.GITHUB_ACTIONS==='true'&&process.env.HOME)sdks.push(join(process.env.HOME,'.gemini','config','node_modules','sidecar_sdk'));
 const exes=()=>execs.flatMap(p=>!existsSync(p)?[]:readdirSync(p).filter(n=>/^agy-node(\.(cmd|bat|exe))?$/i.test(n)).map(n=>join(p,n)));
 let sdk;
 for(let i=0;i<90;i++){
   sdk=sdks.find(s=>existsSync(join(s,'index.mjs'))&&existsSync(join(s,'preload.js')));
   if(sdk&&(exes().length||comparison))break;await delay(300);
 }
 if(sdk){
  const target=sdks[0];
  if(sdk!==target&&!existsSync(target)){mkdirSync(dirname(target),{recursive:true});cpSync(sdk,target,{recursive:true})}
  launched.sdk=JSON.parse(readFileSync(join(sdk,'package.json'),'utf8')).version;
 }
 launched.launchers=exes().map(f=>basename(f));launched.officialHost=!comparison;
 if(exes().length)process.env.QA_AGY=exes()[0];
 json('antigravity',launched);
 console.log(comparison?'Upstream Electron control ready':'Official Antigravity initialized',launched);
 await finish();
};
const result={};
function execute(name,args,base=suite,limit=800000) {
 restoreFixtures('before '+name);
 const child=spawnSync(process.execPath,args,{cwd:base,encoding:'utf8',env:{...process.env,QA_RELEASE:root,QA_OUT:out,QA_WORK:work,UI_CASE:name,XMIND_KEEP_TESTS:'1',XMIND_SKILL_DIR:join(root,'verified','xmind-mindmap')},timeout:limit,maxBuffer:10*1024*1024});
 const text=(child.stdout||'')+(child.stderr||'');
 const cleaned=text.replace(/ws:\/\/[^\s]+/gi,'[local renderer]').replaceAll(work,'<QA>').replaceAll(root,'<source>').replace(/(token=|Bearer )[^ "'\n]*/gi,'$1<redacted>').replaceAll(/\x1b\[[0-9;]*m/g,'');
 writeFileSync(join(out,name+'.log'),cleaned);
 console.log('---',name,'exit',child.status,'---\n',cleaned.slice(-2500));
 result[name]={status:child.status,signal:child.signal,passed:child.status===0,assertionGroups:cleaned.split('\n').filter(l=>l.startsWith('✓')||l.startsWith('PASS ')).length};
 if(child.error)result[name].error=safe(child.error);
 json('suite-status',result);
}
function adapted(){
 // Copy only the test harness. The plugin and all production modules stay at the candidate commit.
 const lab=join(suite,'work');
 mkdirSync(join(lab,'test'),{recursive:true});
 cpSync(join(root,'test/browser'),join(lab,'test/browser'),{recursive:true});
 for(const f of ['lib','sidecars'])cpSync(join(root,f),join(lab,f),{recursive:true});
 const dir=join(lab,'test/browser'),common=join(dir,'common.mjs');
 let code=readFileSync(common,'utf8').replace("import { chromium } from 'playwright';","import {page, browser, landing, snap} from '../../../attach.mjs';\nimport {local,sample,out} from '../../../system.mjs';");
 code=code.slice(0,code.indexOf('const browser = await'))+'export {page};\n'+code.slice(code.indexOf('export const errors'));
 code=code.slice(0,code.indexOf('  await page.route('))+`  const file = join(sample,'side.html');\n  writeFileSync(file,source);\n  await page.goto(local(file));\n`+code.slice(code.indexOf("  await page.waitForSelector('g.topic-node')"));
 code=code.replace("  await browser.close();",`  await snap(process.env.UI_CASE);\n  await page.goto(landing);\n  await browser.close();`)
  .replace("writeFileSync(join(work, name + '.json')","writeFileSync(join(out, name + '.json')")
  .replace("join(shots, name + '.png')","join(out, name + '.png')")
  .replace('page.setDefaultTimeout(3200)','page.setDefaultTimeout(9500)').replaceAll('timeout: 3000','timeout: 8000').replaceAll('timeout: 2000','timeout: 7000');
 for(const file of ['save_faults.mjs','save_recovery.mjs'])copyFileSync(join(root,'test',file),join(lab,'test',file));
 writeFileSync(common,code);
 // Continue independent grouped cases even when one assertion fails. Preserve failures.
 for(const f of ['edits','navigation']){
  const dest=join(dir,f+'.mjs');let script=readFileSync(dest,'utf8');
  script=script.replace(/(await screenshot\('failure[^;]+;\s*)throw e;/g,`$1console.error('FAIL group',e.stack); process.exitCode=1;`);
  writeFileSync(dest,script);
 }
 return dir;
}
try{
 if(mac && process.env.QA_ONLY==='ibus'){
   const prepare=spawnSync(join(suite,'native-mac'),['prepare'],{encoding:'utf8',timeout:15000});
   console.log('Initialize before application',prepare.status,prepare.stdout);
   await delay(2200);
 }
 await init();restoreFixtures("after app launch");
 const dir=process.env.QA_ONLY==='ibus'?null:adapted();
 for(const f of (process.env.QA_ONLY ? [] : ['edits','navigation','composition','recovery','matrix']))execute(f,[join(dir,f+'.mjs')],suite,320000);
 for(const f of ['native','fullscreen','platform','filesystem','workflows','ime','cross','ibus'])if((f!=='ibus'||process.env.QA_ONLY==='ibus')&&(!process.env.QA_ONLY || process.env.QA_ONLY===f)&& existsSync(join(suite,f+'.mjs')))execute(f,[join(suite,f+'.mjs')]);
 if(comparison&&existsSync(join(sample,'context.json')))copyFileSync(join(sample,'context.json'),join(out,'context.json'));
 if(!Object.keys(result).length||!launched.sdk||(!comparison&&!launched.launchers.length)||Object.values(result).some(x=>!x.passed))process.exitCode=1;
}catch(e){launched.error=safe(e);json('antigravity',launched);console.error(safe(e));process.exitCode=1}
finally{
 if(ctrl.child){
  if(win)spawnSync('taskkill',['/PID',String(ctrl.child.pid),'/T','/F'],{stdio:'ignore'});
  else ctrl.child.kill('SIGTERM');
  ctrl.child.stderr.destroy();ctrl.child.unref();
 }
}
