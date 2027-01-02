import { mkdirSync, existsSync, cpSync, copyFileSync, readdirSync, writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve, delimiter } from 'node:path';
import { createHash } from 'node:crypto';
import { platform, arch, release, version, tmpdir, cpus } from 'node:os';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
export const root=resolve(process.env.QA_RELEASE || 'release');
export const out=resolve(process.env.QA_OUT || 'evidence');
export const work=resolve(process.env.QA_WORK || join(tmpdir(),'xmind-qa-'+(process.env.GITHUB_RUN_ID||'local')));
export const uiRoot=join(work,'runtime');
export const profile=join(work,'profile');
export const home=join(work,'home');
export const plugin=join(home,'.gemini','config','plugins','xmind');
export const sample=join(work,'sample');
export const maps=join(work,'测试 计划 #2');
export const hostExe=process.env.ANTIGRAVITY_BIN;
export const sha=process.env.EXPECTED_COMMIT;
export const os=platform(), mac=os==='darwin', win=os==='win32', linux=os==='linux';
export const fileHash=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
export const json=(name,data)=>writeFileSync(join(out,name+'.json'),JSON.stringify(data,null,2)+'\n');
export const delay=ms=>new Promise(r=>setTimeout(r,ms));
export const local=path=>pathToFileURL(path).href;
export const safe=e=>String(e instanceof Error?e.message:e).replace(/ws:\/\/[^\s]+/gi,'[local renderer]').replace(/token=[^ "'&\n]*/gi,'[test]').split('\n').slice(0,7).join('\n').replaceAll(work,'<work>').replaceAll(root,'<src>').slice(0,660);
export function toolEnv(){
 const env={HOME:home,USERPROFILE:home,XMIND_MCP_DEFAULT_OUTPUT_DIR:maps,LANG:'en_US.UTF-8',LC_ALL:'en_US.UTF-8',TEMP:join(work,'temp'),TMP:join(work,'temp'),TMPDIR:join(work,'temp')};
 for(const k of ['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','COMSPEC','OS','PATHEXT','DISPLAY','XAUTHORITY','DBUS_SESSION_BUS_ADDRESS','XDG_RUNTIME_DIR','NUMBER_OF_PROCESSORS','PROCESSOR_ARCHITECTURE','USER','USERNAME','HOMEDRIVE','PROGRAMFILES','ProgramFiles','ProgramFiles(x86)','ProgramData','CommonProgramFiles','LOCALAPPDATA','APPDATA','SystemDrive','__CF_USER_TEXT_ENCODING'])if(process.env[k]!=null)env[k]=process.env[k];
 if(linux)Object.assign(env,{XDG_CONFIG_HOME:join(home,'.config'),XDG_CACHE_HOME:join(home,'.cache'),XDG_DATA_HOME:join(home,'.local/share'),XDG_SESSION_TYPE:'x11'});
 return env;
}
export function restoreFixtures(phase) {
 const src=join(root,'test/browser/fixtures');
 const before=existsSync(maps)?readdirSync(maps).length:-1;
 mkdirSync(maps,{recursive:true});
 const names=readdirSync(src).filter(f=>f.endsWith('.xmind'));
 assert.equal(names.length,7);
 for(const name of names) {
  const path=join(maps,name),source=join(src,name);
  if(!existsSync(path))copyFileSync(source,path);
  assert.equal(fileHash(source),fileHash(path));
 }
 console.log('Fixture integrity',phase,before,'->',names.length);
}
export function prep() {
 for(const p of [out,work,uiRoot,home,sample,maps,profile,join(work,'temp')])mkdirSync(p,{recursive:true});
 const manifest=JSON.parse(readFileSync(join(root,'plugin.json')));
 assert.equal(manifest.version,'2.4.4');
 const versionString=readFileSync(join(root,'lib/interface.mjs'),'utf8');assert.ok(versionString.includes("'2.4.4'"));
 if(!existsSync(join(plugin,'plugin.json')))cpSync(root,plugin,{recursive:true,filter:f=>!['.git','dist','verified','node_modules'].includes(f.split(/[\\/]/).at(-1))});
 for(const f of ['plugin.json','bin/mcp_server.mjs','lib/commands.mjs','lib/files.mjs','lib/text_layout.mjs','lib/xmind_codec.mjs','sidecars/xmind_viewer/ui.html','ui/viewer.html'])assert.equal(fileHash(join(root,f)),fileHash(join(plugin,f)));
 restoreFixtures('before launch');
 writeFileSync(join(sample,'window.html'),'<!doctype html><meta charset="utf-8"><title>Antigravity Xmind 2.4.4 — isolated test</title>');
 const facts={platform:os,arch:arch(),kernel:release(),osVersion:version(),cpuCount:cpus().length,node:process.version,version:process.env.QA_PAIR||'candidate',commit:sha,hostImage:process.env.ImageOS||process.env.QA_GUEST||'local-kvm',hostImageVersion:process.env.ImageVersion,run:process.env.GITHUB_RUN_ID,tests:process.env.GITHUB_SHA};
 assert.match(sha,/^[a-f0-9]{40}$/);
 json('environment',facts);console.log('Target guest',facts);
}
if(import.meta.url===local(process.argv[1]))prep();
