import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync,mkdirSync,copyFileSync,mkdtempSync} from 'node:fs';
import {join,dirname,basename,delimiter} from 'node:path';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {work,plugin,maps,home,hostExe,profile,mac,win,local,toolEnv,safe,delay,out,json} from './system.mjs';
export const codec=await import(local(join(plugin,'lib/xmind_codec.mjs')));
export const commands=await import(local(join(plugin,'lib/commands.mjs')));
export const exe=process.env.QA_AGY;
export const wireDir=mkdtempSync(join(work,'rpc-'));
export const statePath=join(wireDir,'preferences');
export const launcher=(file,args,options)=>{
 if(win&&/\.(cmd|bat)$/i.test(file)){
  // Use only our local fixed test paths. No shell input is provided by files or users.
  for(const p of [file,...args])assert.ok(!/["%&\r\n<>|]/.test(p));
  return spawn(process.env.ComSpec||'cmd.exe',['/d','/s','/c','"'+[file,...args].map(t=>'"'+t+'"').join(' ')+'"'],{...options,windowsVerbatimArguments:true});
 }
 return spawn(file,args,options);
};
export const prepareSession=async(dir=maps,state=statePath)=>{
 const cfg=JSON.parse(readFileSync(join(plugin,'mcp_config.json'))).mcpServers.mcp;
 assert.equal(cfg.command,'agy-node');
 const subs=s=>s.replaceAll('$'+'{PLUGIN_ROOT}',plugin).replaceAll('$'+'{PLUGIN_DATA}',state);
 const pending=new Map(),calls=[],unexpected=[];let count=0,err='';
 const env={...toolEnv(),...Object.fromEntries(Object.entries(cfg.env).map(([k,v])=>[k,subs(v)])),PLUGIN_ROOT:plugin,PLUGIN_DATA:state,XMIND_MCP_DEFAULT_OUTPUT_DIR:dir};
 const run=exe||process.execPath;
 const child=launcher(run,cfg.args.map(subs),{env,cwd:dir,stdio:['pipe','pipe','pipe'],windowsHide:true});
 child.stderr.on('data',b=>{err=(err+b.toString()).slice(-240)});
 const closed=once(child,'close');
 child.on('error',e=>{err=safe(e);});
 createInterface({input:child.stdout}).on('line',s=>{try{const data=JSON.parse(s);if(pending.has(data.id)){pending.get(data.id)(data);pending.delete(data.id)}else unexpected.push(data.id)}catch{unexpected.push('non-RPC')}});
 const request=(method,params={})=>new Promise((yes,no)=>{
   const id=++count;const timer=setTimeout(()=>no(Error('RPC timeout '+method+' '+safe(err))),12000);
   pending.set(id,answer=>{clearTimeout(timer);yes(answer)});
   child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
 });
 const rpc=async(method,params)=>{const r=await request(method,params);assert.ok(!r.error,method+': '+r.error?.message);return r.result};
 const invoke=async(name,args={})=>{
  const result=await rpc('tools/call',{name,arguments:args});
  const body=JSON.parse(result.content[0].text);
  const value=result.structuredContent||body.data||body;
  calls.push({name,status:body.status,code:body.code,mode:['metersphere','tapd'].includes(args.platform)?args.platform:args.mode,dry:args.dry_run,file:value.file_path,dest:value.output_filepath,lang:args.lang});
  return {result,value,body};
 };
 const tool=async(name,args={},expected='success')=>{
  const {value,body}=await invoke(name,args);
  assert.equal(body.status,expected,name+' '+safe(body.message||''));
  return value;
 };
 const stop=async()=>{child.stdin.end();await closed;assert.deepEqual(unexpected,[])};
 try{
  const r=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'Xmind 2.4.4 test workstation',version:'1.0'}});
  assert.equal(r.serverInfo.version,'2.4.4');
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  return {rpc,request,invoke,tool,stop,calls};
 }catch(e){child.kill();throw e}
};
export const waitUntil=async(fn,label,msec=8500)=>{
 const start=Date.now();while(!fn()){if(Date.now()-start>msec)throw Error('Timeout: '+label);await delay(55)}
};
export function report(name) {
 const cases=[];
 const save=()=>json(name+'-cases',{launcher:exe?basename(exe):'external Node',cases});
 return {cases,case:async(id,fn)=>{
  try{const details=await fn();cases.push({id,pass:true,details});console.log('PASS',id)}
  catch(e){cases.push({id,pass:false,reason:safe(e)});console.log('FAIL',id,safe(e));process.exitCode=1}
  save();
 },save};
}
