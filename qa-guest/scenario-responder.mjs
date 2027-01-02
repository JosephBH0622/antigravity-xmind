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
 let field=el('#inline-editor');let node=el('g[data-node-id="a1"]>.topic-shape');
 const kb={platform:os,mode:'native',availability:'pending',cases:[],controls:[]};
 const persist=()=>json('keyboard-guest',kb);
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
 const helper=(cmd)=>execFileSync(join(process.cwd(),'native-mac'),[cmd],{encoding:'utf8',timeout:17000}).trim();
 const source='com.apple.inputmethod.SCIM.ITABC';
 kb.front=helper('focus');await page.bringToFront();
 kb.before=helper('status');
 if(kb.before!=='current|'+source)kb.select=helper('select').split('\n').at(-1);
 kb.after=helper('status');kb.source=source;
 const allowNative=kb.after==='current|'+source;
 kb.availability=allowNative?'ok':'other';kb.noWarmup=true;persist();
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
  for(const t of ['keydown','keypress','keyup','beforeinput','input','compositionstart','compositionupdate','compositionend','focus','blur','selectionchange','select','pointerdown','mousedown','mouseup','click','dblclick']){
   window.addEventListener(t,e=>{
    const n=e.target;
    if(n!==editor&&n!==document&& !['search-input','insp-title','insp-notes'].includes(n.id)&&!n.closest?.('#canvas-viewport,#btn-save'))return;
    const field=n===editor||n.matches?.('input,textarea')?n:document.activeElement;
    const item={t,epoch:+(performance.timeOrigin+e.timeStamp).toFixed(2),trusted:e.isTrusted,owned:document.hasFocus(),at:+(performance.now()-window.trialBegin).toFixed(1),stamp:+(e.timeStamp-window.trialBegin).toFixed(1),name:n.id||n.localName||'doc',focus:document.activeElement?.id,key:e.key,k:e.keyCode,c:e.code,ctrl:e.ctrlKey,meta:e.metaKey,alt:e.altKey,shift:e.shiftKey,repeated:e.repeat,kind:e.inputType,ime:e.isComposing,data:e.data,val:field?.value,sel:[field?.selectionStart,field?.selectionEnd]};
    Object.defineProperty(item, 'prevented', {enumerable:true, get:()=>e.defaultPrevented});window.testEvents.push(item);
   },true)
  }
 });
 const restartTrace=()=>scope.evaluate(()=>{window.testEvents=[];window.trialBegin=performance.now()});
 const snapshot=async()=>field.evaluate(e=>({value:e.value,visible:!!e.offsetWidth,events:window.testEvents}));
 const write=()=>json('trials',kb.cases);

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
  if(!result.correct || i===0){
    result.TIS=execFileSync(join(process.cwd(),'native-mac'),['status'],{encoding:'utf8',timeout:8000}).trim();
   }
   kb.cases.push(result);return result;
 };

 const num=Number(process.env.IME_REPEAT||12);

 const setFrame=async(type,file)=>{
  const u=new URL('/ui.html',origin);u.searchParams.set('token',nonce);u.searchParams.set('lang','en');u.searchParams.set('file',file);
  const assigned=type==='selected', text=type==='editor'||type==='tabOut';
  const synthetic=`<!DOCTYPE html><html><head><title>Antigravity side pane QA</title><style>*{box-sizing:border-box}body{margin:0}iframe{border:0;position:absolute;inset:42px 0 0;width:100%;height:calc(100vh - 42px)}input{width:500px}</style></head><body>
   <input id="parent-field" value="Synthetic parent value"><button id="parent-button">QA</button>
   <script>
   const f=document.createElement('iframe');
   const input=document.getElementById('parent-field');
   if(${text})input.focus();
   f.id='sdk';
   f.addEventListener('load',()=>{if(${assigned})f.focus();f.contentWindow.postMessage({type:'workspace-change',payload:{workspaceUris:[]}},${JSON.stringify(origin)})});
   f.src=${JSON.stringify(u.href.replace(/</g,'%3C'))};
   document.body.append(f);
   </script></body></html>`;
   writeFileSync(join(sample,'side-host.html'),synthetic);
   await page.goto(local(join(sample,'side-host.html')),{timeout:12000});
   scope=page.frames().find(f=>f.url().startsWith(origin+'/ui.html'));assert.ok(scope,'visible sidecar frame');
   field=el('#inline-editor');node=el('g[data-node-id="a1"]>.topic-shape');
   await node.waitFor({state:'visible',timeout:8000});
   await startTrace();
   if(text)assert.equal(await page.evaluate(()=>document.activeElement.id),'parent-field','embedded preview must not steal focus');
 };

 const pointer=async command=>{
  const primary=scope===page?new URL(page.url()).origin===origin:page.url()===local(join(sample,'side-host.html'))&&new URL(scope.url()).origin===origin;
  const mcp=scope!==page&&page.url()===local(join(sample,'host.html'))&&scope.url().startsWith(local(join(sample,'viewer.html'))+'?');
  assert.ok(mcp||(primary&&new URL(scope.url()).searchParams.get('token')===nonce));
  stream.stdin.write(command+'\n');
  const [type,x,y]=(await line()).split('|');
  assert.equal(type,'pointer');
  return [+x,+y]
 };
 async function activate(){
  await scope.evaluate(()=>{
    window.lastPointer=null;
    if(!window.pointerListening){
      window.pointerListening=true;
      addEventListener('mousemove',e=>{
        if(e.isTrusted)window.lastPointer={time:performance.now(),x:e.clientX,y:e.clientY,sx:e.screenX,sy:e.screenY,topic:e.target.closest('g.topic-node')?.dataset.nodeId,trusted:e.isTrusted}
      },true)
    }
  });
  // Wait for the actual guest pointer to reach the requested screen coordinates.
  // A stale motion or an SVG reflow cannot authorize a click on a different item.
  const sampleAt=async coords=>{
   const handle=await scope.waitForFunction(([sx,sy])=>{
    const p=window.lastPointer;
    if(p?.trusted&&Math.abs(p.sx-sx)<=2&&Math.abs(p.sy-sy)<=2)return p
   },coords,{timeout:1300}).catch(()=>null);
   if(!handle)return null;
   try{return await handle.jsonValue()}finally{await handle.dispose()}
  };
  const history=[];
  for(let attempt=0;attempt<3;attempt++){
    let base=await pointer('locate');
    let got=await sampleAt(base);
    if(!got){
      base=await pointer('move,'+(base[0]+24)+','+(base[1]+16));
      got=await sampleAt(base)
    }
    assert.ok(got?.trusted,'could not identify the synthetic screen-to-map offset');
    const xy=await node.evaluate(n=>{
      const b=n.getBoundingClientRect(),x=b.left+b.width*.5,y=b.top+b.height*.5;
      window.lastPointer=null;
      return [x,y,document.elementFromPoint(x,y)?.closest('g.topic-node')?.dataset.nodeId==='a1']
    });
    if(!xy[2]){
      history.push({attempt,base,got,xy,reason:'not yet on screen'});
      await node.waitFor({state:'visible'});continue
    }
    const x=Math.round(xy[0]+got.sx-got.x),y=Math.round(xy[1]+got.sy-got.y);
    const actual=await pointer('move,'+x+','+y);
    const over=await sampleAt(actual);
    const proof=over?.trusted&&over.topic==='a1'&&await scope.evaluate(p=>
      document.elementFromPoint(p.x,p.y)?.closest('g.topic-node')?.dataset.nodeId==='a1'&&
      window.lastPointer?.topic==='a1'&&window.lastPointer.sx===p.sx&&window.lastPointer.sy===p.sy,over);
    const dial={attempt,base,got,xy,actual,over,proof:!!proof};
    history.push(dial);json('pointer',history);
    if(proof){
     await pointer('double,'+actual.join(','));
     return {...dial,priorMoves:history.slice(0,-1)}
    }
  }
  throw Error('No confirmed hit on the synthetic topic. No double-click sent.')
 }

 const modes=['baseline','ready','active','pageshow'];
 const stats=[];
 const words=[['zhongwen','中文'],['nihao','你好']];
 const events=()=>{
   if(location.pathname!=='/ui.html')return;
   const mode=new URL(location.href).searchParams.get('activation');
   if(!mode)return;
   window.early=[];
   const record=(type,e)=>window.early.push({type,at:performance.now(),focus:document.activeElement?.id,owned:document.hasFocus(),key:e?.key,field:e?.target?.id});
   for(const k of ['keydown','focus','blur','visibilitychange','pageshow','DOMContentLoaded'])addEventListener(k,e=>record(k,e),true);
   const mount=new MutationObserver(()=>{
    const f=document.querySelector('#inline-editor');if(!f)return;mount.disconnect();
    if(mode==='ready'||mode==='active'){
      f.spellcheck=false;
      const watch=new MutationObserver(()=>{
       if(!f.hasAttribute('data-map-keys')&&mode==='active'||(mode==='ready'&&document.querySelector('g.topic-node.selected'))){
        watch.disconnect();f.removeAttribute('spellcheck');record('flag transition');
       }
      });
      if(mode==='ready')watch.observe(document,{childList:true,subtree:true});
      else watch.observe(f,{attributes:true,attributeFilter:['data-map-keys']})
    }
    if(mode==='pageshow')window.addEventListener('pageshow',()=>{
      if(document.hasFocus()&&document.activeElement===f&&f.hasAttribute('data-map-keys')){
        f.blur();f.focus({preventScroll:true});record('reactivate')
      }
    },{once:true});
   });
   mount.observe(document,{childList:true,subtree:true})
 };
 const navigate=async mode=>{
  const u=new URL('/ui.html',origin);u.searchParams.set('token',nonce);u.searchParams.set('lang','en');u.searchParams.set('file',doc);u.searchParams.set('activation',mode);
  scope=page;await page.goto(u.href,{timeout:17000});
  await page.waitForFunction(()=>document.hasFocus()&&!document.hidden&&document.activeElement.matches('#inline-editor[data-map-keys]')&&!!document.querySelector('g.topic-node.selected .topic-shape'));
  node=el('g[data-node-id="a1"]>.topic-shape');field=el('#inline-editor');await startTrace()
 };
 const measure=async (spell)=>{
   await send(spell,true);
   const queued=await field.inputValue();await send('space',true);
   await scope.waitForFunction(()=>testEvents.some(e=>e.t==='keydown'&&e.c==='Space'&&e.trusted&&e.owned)&&testEvents.some(e=>e.t==='compositionend'||(e.t==='input'&&e.data===' ')),undefined,{timeout:3400});
   return queued
 };
 try{
  await page.addInitScript(events);
  const debug=await page.context().newCDPSession(page);
  await debug.send('Emulation.clearDeviceMetricsOverride');await debug.detach();
  for(let i=0;i<num;i++){
   for(let j=0;j<modes.length;j++){
    const mode=modes[(j+i)%modes.length];
    const [spell,expected]=words[i%words.length];
    await setFrame('neutral',doc);
    await node.dblclick();
    assert.ok(await ready());
    await restartTrace();
    const seed=await measure(i%2?'zhongwen':'nihao');
    const previous=await snapshot();
    const seedOK=previous.events.some(e=>e.t==='compositionend'&&e.data===(i%2?'中文':'你好'));
    await navigate(mode);
    const from=await page.evaluate(()=>[document.activeElement.id,document.hasFocus()]);
    await restartTrace();
    let dial;
    if(i%2===0)dial=await activate();
    else await node.dblclick();
    assert.ok(await ready());
    const candidate=await measure(spell);
    const early=await scope.evaluate(()=>window.early);
    const row=await observe(mode,i,spell,expected,{kind:'side',candidate,from,early,dial,previous,seedOK,seed,gesture:i%2?'protocol':'native'});
    if(!i||(!row.correct&&!kb.cases.slice(0,-1).some(t=>t.mode===mode&&!t.correct)))await snap(mode+'-'+i);
    if(!row.pre.length&&row.value.trim()===spell){
      row.probes=[];
      for(const action of ['same','flags','otherField','clear']){
       if(action==='flags')await field.evaluate(f=>{f.spellcheck=!f.spellcheck});
       if(action==='otherField'){await page.focus('#search-input');await field.focus()}
       if(action==='clear'){
         await page.keyboard.press('Escape');await node.dblclick()
       }
       await field.selectText();await restartTrace();
       if(!await ready())break;
       const before=await measure('nihao');
       const result=await snapshot();
       const status=helper('status');
       row.probes.push({action,before,status,...result});
       if(result.value==='你好'&&result.events.some(e=>e.t==='compositionstart'))break
      }
    }
    write()
   }
  }
  for(const mode of modes){
   const all=kb.cases.filter(t=>t.mode===mode);
   stats.push({mode,count:all.length,prior:all.filter(t=>t.seedOK).length,correct:all.filter(t=>t.correct).length,latin:all.filter(t=>!t.pre.length).length});
  }
  console.log('Cross-frame focus',JSON.stringify(stats));
  assert.equal(kb.cases.length,num*modes.length);assert.deepEqual(summary.errors,[]);
 }catch(error){await preserveFailure(error);throw error}
 finally{stopDriver();write();persist();json('summary',stats)}
}finally{await finish();child.kill();child.unref()}
