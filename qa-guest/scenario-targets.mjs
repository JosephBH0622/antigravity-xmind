// Side pane: native SDK and backend. All files are disposable and all URLs are local.
import {page,browser,landing,snap,finish} from './attach.mjs';
import {os,work,restoreFixtures,profile,home,plugin,maps,sample,local,toolEnv,delay,safe,out,json,mac,win} from './system.mjs';
import {join,dirname,basename} from 'node:path';
import {spawn} from 'node:child_process';
import {existsSync,readFileSync,copyFileSync,mkdirSync,readdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {codec,commands,report,waitUntil} from './interop.mjs';
const reportQA=report('native');
restoreFixtures('inside native');
const dir=mkdtempSync(join(work,'sandbox-ui-'));
const doc=join(dir,'流程 QA #01.xmind');
const photos=join(dir,'图片 #02.xmind');
const state=join(dir,'state');
const files=join(dir,'exports');mkdirSync(files);
copyFileSync(join(maps,'control.xmind'),doc);
copyFileSync(join(maps,'pictures.xmind'),photos);
const nonce=randomUUID();
const env={...toolEnv(),XMIND_PLUGIN_DATA:state,PLUGIN_DATA:state,XMIND_MCP_DEFAULT_OUTPUT_DIR:dir,
 ANTIGRAVITY_LS_ADDRESS:'127.0.0.1:1',ANTIGRAVITY_CSRF_TOKEN:randomUUID(),ANTIGRAVITY_SIDECAR_WEB_PORT:'0',ANTIGRAVITY_SIDECAR_UI_TOKEN:nonce};
const side=join(plugin,'sidecars','xmind_viewer');
const cfg=JSON.parse(readFileSync(join(side,'sidecar.json')));
assert.equal(cfg.command,'node');
const child=spawn(process.execPath,cfg.args,{env,cwd:side,windowsHide:true,stdio:['ignore','pipe','pipe']});
let stdout='',stderr='';child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);
const summary={requests:[],errors:[],exports:{}};
const tick=async()=>scope.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
let scope=page;
const el=s=>scope.locator(s).first();
const click=async s=>{await el(s).click({timeout:4500});await tick()};
const open=async f=>{
 const u=new URL('/ui.html',origin);u.searchParams.set('token',nonce);u.searchParams.set('lang','en');u.searchParams.set('file',f);
 await page.goto(u.href,{timeout:16000});
 await el('g.topic-node').waitFor({state:'visible',timeout:8500});await tick()
};
const view=async()=>scope.focus('#canvas-viewport');
const key=async k=>{await page.keyboard.press(k);await tick()};
const mod=mac?'Meta':'Control';
const notes=()=>codec.readXmindFile(doc).sheets[0].rootTopic.children[0].children[0].notes;
let origin,host;
try{
 page.setDefaultTimeout(4700);
 await waitUntil(()=>/listening on 127\.0\.0\.1:\d+/.test(stdout)||child.exitCode!=null,'SDK boot');
 if(child.exitCode!=null)throw Error('SDK could not start '+stderr.split('\n').filter(l=>l.includes('Error')).join(' ').slice(0,155));
 origin='http://127.0.0.1:'+stdout.match(/listening on 127\.0\.0\.1:(\d+)/)[1];
 page.on('response',r=>{const u=new URL(r.url());if(u.origin===origin)summary.requests.push([u.pathname,r.status()])});
 page.on('pageerror',e=>summary.errors.push(safe(e).replaceAll(nonce,'[qa]')));
 const {execFileSync}=await import('node:child_process');
 assert.ok(process.env.GITHUB_ACTIONS==='true' && process.env.RUNNER_ENVIRONMENT==='github-hosted' && process.env.QA_KEYS==='synthetic-only');
 assert.ok(['win32','darwin'].includes(os));
 assert.ok(process.env.ANTIGRAVITY_BIN.includes('xmind-official'));
 await open(doc);await page.bringToFront();
 let field=el('#inline-editor');let node=el('g[data-node-id="a1"]>.topic-shape');
 const kb={platform:os,mode:'native',availability:'pending',cases:[],controls:[]};
 const persist=()=>json('keyboard-guest',kb);
 const moveToEditor=async()=>{
  await node.dblclick();await field.waitFor({state:'visible'});await field.focus();await field.selectText();await tick();
  await field.evaluate(e=>{
   e.trace=[];
   if(e.tracked)return;
   for(const t of ['compositionstart','compositionupdate','compositionend','beforeinput','keydown','input','blur'])
    e.addEventListener(t,k=>e.trace.push({type:t,data:k.data,kind:k.inputType,key:k.key,ime:k.isComposing,code:k.keyCode,value:e.value}));
   e.tracked=true
  });
 };
 const currentTitle=()=>codec.readXmindFile(doc).sheets[0].rootTopic.children[0].children[0].title;
 const ready=async()=> (scope===page?new URL(page.url()).origin===origin:page.url()===local(join(sample,'side-host.html'))?scope.url().startsWith(origin+'/ui.html?')&&new URL(scope.url()).searchParams.get('token')===nonce:page.url()===local(join(sample,'host.html'))&&scope.url().startsWith(local(join(sample,'viewer.html'))+'?')) && await field.evaluate(e=>{
  const active=()=>document.activeElement===e&&document.hasFocus()&&!!e.offsetWidth;
  if(active())return true;
  // CGEventPost returns before AppKit necessarily delivers the double click.
  // If it is still en route, fire at the real focus event, or fail closed.
  return new Promise(resolve=>{
   const onFocus=()=>{if(active()){stop();resolve(true)}};
   const observer=new MutationObserver(onFocus);
   const stop=()=>{observer.disconnect();e.removeEventListener('focus',onFocus);clearTimeout(abort)};
   const abort=setTimeout(()=>{stop();resolve(false)},2500);
   observer.observe(e,{attributes:true,attributeFilter:['data-map-keys','style']});
   e.addEventListener('focus',onFocus)
  })
 });
 const keyboard=async mode=>{
  if(!await ready())return ['no-document-focus',''];
  assert.ok(['toggle','select','nihao','zhongwen','space'].includes(mode));
  const args=win?['-NoProfile','-NonInteractive','-File',join(process.cwd(),'native-win.ps1'),mode]:[mode];
  const res=execFileSync(win?'powershell.exe':join(process.cwd(),'native-mac'),args,{encoding:'utf8',windowsHide:true,timeout:24000});
  if(mode==='select')kb.components=res.trim().split(/\r?\n/).slice(0,-1);
  return res.trim().split(/\r?\n/).at(-1).split('|');
 };
 // Every host, including those without OS-level permission, must pass
 // real SDK pre-edit/commit, disk readback and immediate field reuse.
 const cdp=await page.context().newCDPSession(page);
 for(let i=0;i<2;i++){
  await moveToEditor();
  const [spell,want]=i%2?['nihao','你好']:['zhongwen','中文'];
  const steps=i%3===0?[spell]:[spell.slice(0,2),spell];
  for(const text of steps)await cdp.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
  if(i%4!==0)await page.keyboard.press('Enter');
  if(i%3===1)await tick();
  await cdp.send('Input.insertText',{text:want});await tick();
  const entry=await field.evaluate(e=>({value:e.value,open:e.offsetWidth>0,events:e.trace}));
  kb.controls.push({i,spell,want,...entry});persist();
  assert.ok(entry.open);assert.equal(entry.value,want);
  await click('#btn-save');await waitUntil(()=>currentTitle()===want,'control file echo');
  kb.controls[i].disk=currentTitle();persist();
  await page.waitForFunction(()=>!document.querySelector('#btn-save').disabled||!document.querySelector('.dirty-dot'),undefined,{timeout:5000}).catch(()=>{});
 }
 await cdp.detach();
 console.log('PASS initial composition commit and reopen controls');
 if(mac){
  kb.front=execFileSync(join(process.cwd(),'native-mac'),['focus'],{encoding:'utf8',timeout:11000}).trim();
  await page.bringToFront();await delay(600);
 }
 await moveToEditor();await delay(600);
 if(mac){
  kb.foreground=execFileSync(join(process.cwd(),'native-mac'),['focus'],{encoding:'utf8',timeout:11000}).trim();
  await page.bringToFront();await field.focus();await field.selectText();await delay(300);
 }
 const [status,source]=await keyboard('select');
 kb.availability=status;kb.source=source;persist();
 kb.attempts=[];let allowNative=status==='ok';
 if(allowNative&&mac){
  await delay(2300);
  for(let pass=0;pass<5;pass++){
   if(pass>0){
    if(await field.isVisible())await key('Escape');
    await moveToEditor();await delay(300)
   }
   let mode='select',code='ok';
   if(pass===1||pass===3) {
    mode='toggle';
    [code]=await keyboard('toggle');
    if(code==='input-source-not-active')[code]=await keyboard('toggle');
   } else if(pass>0)[code]=await keyboard('select');
   if(code!=='ok'){kb.attempts.push({pass,mode,code});persist();continue;}
   const [start]=await keyboard('nihao');await delay(650);
   const pre=await field.evaluate(e=>({value:e.value,events:e.trace}));
   const composed=pre.events.some(e=>e.type==='compositionstart');
   kb.attempts.push({pass,mode,start,composed,pre});persist();
   if(start!=='ok')continue;
   if(composed){
    await keyboard('space');await delay(500);
    const test=await field.inputValue();kb.first=test;persist();assert.equal(test,'你好');
    await key('Escape');await moveToEditor();await delay(300);
    break
   }
  }
  allowNative=kb.attempts.some(k=>k.composed);
  if(!allowNative)kb.availability='no-system-composition-events';
 }
 const {prepareSession}=await import('./interop.mjs');
 const fullDoc=join(dir,'Full test.xmind');copyFileSync(join(maps,'control.xmind'),fullDoc);
 const bootFull=async()=>{
 host=await prepareSession(dir,join(dir,'full-state'));
 const uri='ui://xmind/viewer.html';
 const {contents}=await host.rpc('resources/read',{uri});
 assert.equal(contents[0].text,readFileSync(join(plugin,'ui/viewer.html'),'utf8'));
 writeFileSync(join(sample,'viewer.html'),contents[0].text);
 await page.exposeFunction('callMcp',async p=>{
  if(!/^app_(load_xmind|get_initial_state|save_xmind|set_lang|export_xlsx)$/.test(p.name))throw Error('unexpected app call');
  return (await host.invoke(p.name,p.arguments)).result
 });
 };
 async function openFull(file){
 const shell=`<!doctype html><html><head><title>QA — Xmind full screen</title><style>body{margin:0}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}</style></head><body>
 <script>window.addEventListener('message',async e=>{let r=e.data;if(e.source!==document.querySelector('iframe').contentWindow||!r?.method||r.id==null)return;
 const result=r.method==='ui/initialize'?{protocolVersion:r.params.protocolVersion,hostInfo:{name:'Xmind local test bridge',version:'1.0'},hostCapabilities:{serverTools:{},logging:{}},hostContext:{displayMode:'fullscreen',locale:'en-US',theme:'dark',styles:{variables:{'--color-background-primary':'#101217','--color-text-primary':'#f8f8fa'}}}}:r.method==='tools/call'?await callMcp(r.params):{};e.source.postMessage({jsonrpc:'2.0',id:r.id,result},'*')})</script>
 <iframe title="Xmind plugin" src="./viewer.html?file=${encodeURIComponent(file)}"></iframe></body></html>`;
 writeFileSync(join(sample,'host.html'),shell);
 await page.goto(local(join(sample,'host.html')),{timeout:14500});
 scope=page.frames().find(r=>r.url().includes('viewer.html'));assert.ok(scope);
 await el('g.topic-node').waitFor({timeout:12000});await tick()
}
 const surface=async(target,file)=>{
   if(target==='full'){if(!host)await bootFull();await openFull(file)}
   else{scope=page;await open(file)}
   await page.bringToFront();
   node=el('g[data-node-id="a1"]>.topic-shape');field=el('#inline-editor');
   await startTrace()
 };
  assert.ok(allowNative,'System Pinyin is required for this run');
 assert.equal(source,'com.apple.inputmethod.SCIM.ITABC');
 const {createInterface}=await import('node:readline');
 const stream=spawn(join(process.cwd(),'native-mac'),['stream'],{stdio:['pipe','pipe','inherit']});
 const lines=createInterface({input:stream.stdout})[Symbol.asyncIterator]();
 const line=async()=>{
  let timer;
  try{const r=await Promise.race([lines.next(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Keyboard not responding')),10000)})]);
   if(r.done)throw Error('Keyboard exited');return r.value
  }finally{clearTimeout(timer)}
 };
 assert.equal(await line(),'ready|'+source);
 const send=async (word,quick=false)=>{
  assert.ok(await ready(),'Only type into the focused synthetic input');
  stream.stdin.write((quick?'quick:':'')+word+'\n');
  assert.equal(await line(),'sent|'+word);
 };
 const startTrace=async()=>scope.evaluate(()=>{
  const editor=document.querySelector('#inline-editor');
  window.testEvents=[];window.trialBegin=performance.now();
  for(const t of ['keydown','keyup','beforeinput','input','compositionstart','compositionupdate','compositionend','focus','blur','selectionchange','select','pointerdown','mousedown','mouseup','click','dblclick']){
   window.addEventListener(t,e=>{
    const n=e.target;
    if(n!==editor&&n!==document&& !['search-input','insp-title','insp-notes'].includes(n.id)&&!n.closest?.('#canvas-viewport,#btn-save,#outline-pane'))return;
    const field=n===editor||n.matches?.('input,textarea')?n:document.activeElement;
    const item={t,trusted:e.isTrusted,owned:document.hasFocus(),at:+(performance.now()-window.trialBegin).toFixed(1),stamp:+(e.timeStamp-window.trialBegin).toFixed(1),name:n.id||n.localName||'doc',focus:document.activeElement?.id,key:e.key,k:e.keyCode,c:e.code,ctrl:e.ctrlKey,meta:e.metaKey,alt:e.altKey,shift:e.shiftKey,repeated:e.repeat,kind:e.inputType,ime:e.isComposing,data:e.data,val:field?.value,sel:[field?.selectionStart,field?.selectionEnd]};
    Object.defineProperty(item, 'prevented', {enumerable:true, get:()=>e.defaultPrevented});window.testEvents.push(item);
   },true)
  }
 });
 const restartTrace=()=>scope.evaluate(()=>{window.testEvents=[];window.trialBegin=performance.now()});
 const snapshot=async()=>field.evaluate(e=>({value:e.value,visible:!!e.offsetWidth,events:window.testEvents}));
 const write=()=>json('trials',kb.cases);
 await key('Escape');
 await startTrace();
 const startEdit=async()=>{await node.dblclick();await field.waitFor({state:'visible'});};
 // The first sample can precede delivery from the OS. Read the actual
 // textarea value at the trusted Space/1 event, before Cocoa commits the
 // candidate. Preserve both observations and all key releases for diagnosis.
 const markedAtConfirmation=events=>{
   const key=events.findLast(t=>t.t==='keydown'&&['Space','Digit1'].includes(t.c));
   assert.ok(key?.trusted&&key.owned&&typeof key.val==='string','missing native selection key or field value');
   return {candidate:key.val,confirmKey:key.c,confirmTime:key.at,
     releases:events.filter(t=>t.t==='keyup'&&/^Key[A-Z]$/.test(t.c)).length};
 };

 // Equal titles can match an old file. A successful save requires an actual
 // acknowledgement from the SDK or MCP process and a settled editor.
 const saveCount=()=>new URL(scope.url()).origin===origin
   ? summary.requests.filter(([path,status])=>path==='/api/save'&&status===200).length
   : host.calls.filter(c=>c.name==='app_save_xmind'&&c.status==='success').length;
 const receipts=[];
 const saveAndVerify=async(shortcut=false)=>{
   const n=saveCount();
   if(shortcut)await page.keyboard.press('Meta+s');else await click('#btn-save');
   const stillPending=saveCount()===n;
   await waitUntil(()=>saveCount()>n,'success response from the document service');
   await scope.waitForFunction(()=>{
     const save=document.querySelector('#btn-save'),dot=document.querySelector('.dirty-dot');
     return !!save&&!save.disabled&&(!dot||dot.hidden)
   },undefined,{timeout:8500});
   const count=saveCount();
   assert.equal(count,n+1,'there should be one successful save response');
   const result={channel:new URL(scope.url()).origin===origin?'SDK':'MCP',count,previous:n,shortcut,stillPending};
   receipts.push(result);json('save-receipts',receipts);return result
 };

 const preserveFailure=async error=>{
   // No work outside the isolated, synthetic UI. Never include credentials,
   // target URLs or host data in the diagnostic snapshot.
   let data=null;
   try{
     const u=new URL(scope.url());
     const testDoc=(u.origin===origin&&u.searchParams.get('token')===nonce)||
       (page.url()===local(join(sample,'host.html'))&&scope.url().startsWith(local(join(sample,'viewer.html'))+'?'));
     if(testDoc)data=await scope.evaluate(()=>{
       const e=document.activeElement;
       const input=/^(inline-editor|insp-title|insp-notes|search-input)$/.test(e.id);
       return {active:e.id,value:input?e.value:undefined,sel:input?[e.selectionStart,e.selectionEnd]:null,focused:document.hasFocus(),visible:document.visibilityState,
        owner:document.querySelector('g.topic-node.selected,.outline-row.selected')?.dataset.nodeId,
        saveDisabled:document.querySelector('#btn-save')?.disabled,dirty:document.querySelector('.dirty-dot')?.hidden===false,
        hint:document.querySelector('#toast')?.textContent?.slice(0,100),events:window.testEvents,init:window.initial};
     });
   }catch{}
   json('interrupted',{message:safe(error),completed:kb.cases.length,requests:summary.requests.slice(-10),data});
 };
 const stopDriver=()=>{stream.stdin.end('finish\n')};
 const observe=async (mode,i,spell,expected,extra={})=>{
  const v=await snapshot(),events=v.events;
  const keydowns=events.filter(e=>e.t==='keydown'&&e.key===spell[0]),begin=events.filter(e=>e.t==='focus').at(-1);
  const commits=events.filter(e=>e.t==='compositionend').map(e=>e.data);
  const pre=events.filter(e=>e.t==='compositionupdate').map(e=>e.data);
  const letters=events.filter(e=>e.t==='keydown'&&e.key?.length===1&&/^[a-z]$/.test(e.key));
  const sequence=pre.filter(s=>s&&s!==expected).map(s=>s.replace(/['\s]/g,''));
  const allPrefixes=sequence.length===spell.length&&sequence.every((s,j)=>s===spell.slice(0,j+1));
  const allKeys=letters.map(e=>e.key).join('')===spell&&letters.every(e=>e.k===229&&e.trusted&&e.owned);
  const valueOK=v.value===expected&&commits.length===1&&commits[0]===expected;
  const queuedSample=extra.candidate,selection=markedAtConfirmation(events);
  const candidateOK=selection.candidate.replace(/['\s]/g,'')===spell;
  const result={mode,i,spell,expected,...extra,queuedSample,...selection,...v,commits,pre,firstKey:keydowns[0]?.key,firstCode:keydowns[0]?.k,toKeyMs:keydowns[0]?.at-(begin?.at||0),allPrefixes,allKeys,candidateOK,valueOK,correct:allKeys&&allPrefixes&&candidateOK&&valueOK};
  kb.cases.push(result);return result;
 };

 const runs=Number(process.env.IME_REPEAT||8);
 const words=[['zhongwen','中文'],['nihao','你好'],['mingtian','明天'],['fangfa','方法'],['beijing','北京'],['kaifa','开发'],['ceshi','测试'],['shuru','输入']];
 const ids=['a1','b1','a2','b2'];
 const suite={results:[],errors:[]};
 const titles=file=>{
  const root=codec.readXmindFile(file).sheets[0].rootTopic;
  return Object.fromEntries(root.children.flatMap(n=>n.children.filter(c=>ids.includes(c.id)).map(c=>[c.id,c.title])))
 };
 const scenario=async(kind,layout,every)=>{
  const file=kind==='side'?doc:fullDoc;
  const baseline=readFileSync(file);const wanted=titles(file);
  await surface(kind,file);
  if(layout==='outline'){
   await click('#btn-layout');await click('[data-layout="outline"]');
  }else if(await el('#outline-pane').isVisible()){
   await click('#btn-layout');await click('[data-layout="balanced"]')
  }
  const result={kind,layout,save:every?'each':'together',attempted:0,correct:0,batches:0,mapping:null};
  suite.results.push(result);
  const testRows=[];
  for(let i=0;i<runs;i++){
   const id=ids[i%4];
   const [spell,want]=words[(i+(every?0:3))%words.length];
   const subject=el(layout==='outline'?'.outline-row[data-node-id="'+id+'"] .outline-title':'g[data-node-id="'+id+'"]>.topic-shape');
   const prev=wanted[id];
   await subject.waitFor({state:'visible',timeout:3500});
   field=el(layout==='outline'?'#insp-title':'#inline-editor');
   await scope.evaluate(()=>{
    window.testEvents=[];window.trialBegin=performance.now();window.priorInput=document.activeElement;
   });
   await subject.dblclick();
   const before=await field.evaluate((e,layout)=>({
    id:layout==='outline'?document.querySelector('#inspector').dataset.topicId:document.querySelector('g.topic-node.selected')?.dataset.nodeId,
    focused:document.hasFocus()&&document.activeElement===e,
    visible:!!e.offsetWidth, old:e.value,selected:e.selectionStart===0&&e.selectionEnd===e.value.length
   }),layout);
   assert.deepEqual(before,{id,focused:true,visible:true,old:prev,selected:true},'active topic and selection before the first native key');
   await send(spell,i%3!==1);
   const candidate=await field.inputValue();
   await send(i%2===0?'space':'1',true);
   await scope.waitForFunction(()=>window.testEvents.some(e=>e.t==='compositionend'),undefined,{timeout:1800}).catch(()=>{});
   const row=await observe(layout+'-'+result.save,i,spell,want,{kind,id,candidate,before});
   row.sameInput=await field.evaluate(el=>el===window.priorInput);
   row.focusDrops=row.events.filter(e=>e.t==='blur'&&['inline-editor','insp-title'].includes(e.name)).length;
   if(layout==='outline'&&(!row.sameInput||row.focusDrops))console.log('LOST FOCUS',kind,layout,row.mode,i);
   wanted[id]=want;result.attempted++;if(row.correct)result.correct++;testRows.push(row);
   if(!row.correct||i===3)await snap(kind+'-'+layout+'-'+result.save+'-'+i);
   if(!every){
    row.originalKeptBeforeSave=baseline.equals(readFileSync(file));assert.ok(row.originalKeptBeforeSave);
   }
   if(every||i===runs-1){
    row.receipt=await saveAndVerify();
    await waitUntil(()=>titles(file)[id]===row.value,'persist '+kind+' '+layout+' '+id);
    const actual=titles(file);
    if(every)row.disk=actual[id];
    else{
     for(const prior of testRows)prior.batch={snapshot:actual,retained:!testRows.slice(prior.i+1).some(t=>t.id===prior.id)};
     for(const prior of testRows.filter(t=>t.batch.retained))prior.disk=actual[prior.id];
    }
    result.batches++;result.mapping=actual;write();
    assert.deepEqual(actual,wanted,'read back all four nodes after each save')
   }
   json('summary',suite);write()
  }
  console.log('OBS',JSON.stringify(result));
 };
 try{
  for(const kind of ['side','full'])for(const layout of ['map','outline'])for(const save of [true,false]){
   try{await scenario(kind,layout,save)}
   catch(e){await preserveFailure(e);suite.errors.push({kind,layout,save,message:safe(e)});console.log('STOP',kind,layout,save,safe(e));await snap(kind+'-'+layout+'-fault').catch(()=>{})}
  }
 }catch(error){await preserveFailure(error);throw error}finally{stopDriver();write();persist();json('summary',suite);if(host)await host.stop()}
 assert.deepEqual(suite.errors,[]);assert.deepEqual(summary.errors,[]);
 assert.equal(kb.cases.length,runs*8);
 assert.ok(kb.cases.every(t=>t.correct&&(!t.mode.startsWith('outline')||(t.sameInput&&t.focusDrops===0))&&(t.disk===t.expected||t.batch?.retained===false)));
}finally{await finish();child.kill();child.unref()}
