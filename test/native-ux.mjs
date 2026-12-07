// Run the built production Helper with an isolated runtime and no Desktop target.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdirSync,mkdtempSync,writeFileSync,readFileSync,existsSync,renameSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertNativeState, nativeArtifact } from './native-artifact.mjs';
const artifact = nativeArtifact();
const results=resolve('test-results');mkdirSync(results,{recursive:true});
const root=mkdtempSync(join(results,'native-ux-process-'));
for(const sub of ['queue','ctrl','events','cache/sound'])mkdirSync(join(root,sub),{recursive:true});
const checks=[];
const kv=t=>Object.fromEntries(t.trim().split(/\r?\n/).map(x=>{let i=x.indexOf('=');return[x.slice(0,i),x.slice(i+1)];}));
let lastState={};
function read(){try{const raw=readFileSync(join(root,'state.kv'),'utf8');lastState={...kv(raw),raw};return lastState;}catch(e){if(e.code!=='ENOENT'&&e.code!=='EBUSY'&&e.code!=='EPERM')throw e;return +lastState.updatedAt>Date.now()-2000?lastState:{};}}
function config(extra=''){writeFileSync(join(root,'config.kv'),'width=380\ntheme=dark\nsound=0\npauseOnHover=0\nprocessName=native-ux-no-real-target\n'+extra);}
function write(dir,msg){const path=join(root,dir,randomUUID()+'.kv');const d={instance:read().instance,deadline:Date.now()+12000,...msg};writeFileSync(path+'.tmp',Object.entries(d).map(([k,v])=>`${k}=${String(v).replace(/\\/g,'\\\\').replace(/\n/g,'\\n')}`).join('\n')+'\n');renameSync(path+'.tmp',path);}
async function until(fn,ms=5000){const deadline=Date.now()+ms;do{const v=fn();if(v)return v;await delay(20);}while(Date.now()<deadline);throw Error('timeout '+ms);}
async function receipt(id){return until(()=>{try{return kv(readFileSync(join(root,'receipts',id+'.kv'),'utf8'));}catch{return null;}});}
async function add(id,extra={}){write('queue',{id,key:id,title:'Isolated process test',durationMs:0,isTest:1,...extra});return receipt(id);}
async function clear(){write('ctrl',{type:'clear'});await until(()=>read().cards==='0');}
async function check(name,fn){try{await fn();checks.push({name,pass:true});console.log('PASS',name);}catch(e){checks.push({name,pass:false,error:e.stack});throw e;}}
config();const child=spawn(artifact.exe,[root,'--allow-file-control'],{stdio:'inherit',windowsHide:true});
const exited=once(child,'exit');
try{
 const state = await until(() => { const value = read(); return value.pid === String(child.pid) && +value.pumpCount > 0 ? value : null; });
  assertNativeState(state, artifact);
 await check('native queue still requires actual paint receipt',async()=>{const r=await add('paint');assert.equal(r.type,'shown');assert.equal(r.instance,read().instance);assert.ok(+r.shownAt>0);assertNativeState(read(), artifact);});
 await check('config.kv updates already-visible controls without reload command',async()=>{config('width=480\nborderless=0\nopacity=0.84\nclickToOpen=0\n');const s=await until(()=>{const x=read();return x.borderStyle==='FixedSingle'&&x.clickToOpen==='0'?x:null;});assert.ok(+s.width>=480);assert.equal(s.opacity,'0.84');assert.match(s.raw,/cardId=paint\n/);});
 await check('zero-duration stack overflow is suppressed, not lost or delayed',async()=>{config('stackLimit=2\n');await add('sticky');const r=await add('overflow',{severity:'success'});assert.equal(r.type,'suppressed');assert.equal(r.reason,'stack-full-sticky');await clear();await delay(250);assert.equal(read().cards,'0');});
 await check('same-key replacement still repaints with a new id',async()=>{await add('first',{key:'same'});const r=await add('second',{key:'same'});assert.equal(r.type,'shown');assert.equal(read().cards,'1');assert.match(read().raw,/same\|2\|/);await clear();});
 await check('stale queue cannot render and stale clear cannot clear',async()=>{await add('live');const r=await add('stale',{instance:'other'});assert.equal(r.type,'suppressed');write('ctrl',{type:'clear',instance:'other'});const before=+read().pumpCount;await until(()=>+read().pumpCount>before+3);assert.equal(read().cards,'1');await clear();});
 await check('sound-only quiet PCM call writes playedAt and never shown',async()=>{const wave=Buffer.alloc(1644);wave.write('RIFF',0);wave.writeUInt32LE(1636,4);wave.write('WAVEfmt ',8);wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22);wave.writeUInt32LE(8000,24);wave.writeUInt32LE(16000,28);wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34);wave.write('data',36);wave.writeUInt32LE(1600,40);const path=join(root,'cache','sound','quiet.wav');writeFileSync(path,wave);write('ctrl',{type:'play-sound',id:'audio',soundFile:path,force:1});const r=await receipt('audio');assert.equal(r.type,'played');assert.ok(+r.playedAt>0);assert.equal(r.shownAt,undefined);assert.equal((await until(()=>read().soundStarts==='1'?read():null)).cards,'0');});
 await check('silent override never calls audio even with force',async()=>{const before=+read().soundStarts;write('ctrl',{type:'play-sound',id:'silent',systemSound:'silent',force:1});const r=await receipt('silent');assert.equal(r.type,'failed');assert.equal(r.reason,'silent');assert.equal(+read().soundStarts,before);});
 await check('expired and other-instance sound controls do nothing',async()=>{const before=+read().soundStarts;write('ctrl',{type:'play-sound',id:'old-audio',systemSound:'success',force:1,instance:'other'});write('ctrl',{type:'play-sound',id:'late-audio',systemSound:'success',force:1,deadline:1});await delay(350);assert.equal(+read().soundStarts,before);assert.ok(!existsSync(join(root,'receipts','old-audio.kv')));assert.ok(!existsSync(join(root,'receipts','late-audio.kv')));});
 await check('native sound rejects outside-root files',async()=>{write('ctrl',{type:'play-sound',id:'outside-audio',soundFile:join(root,'outside.wav'),force:1});const r=await receipt('outside-audio');assert.equal(r.type,'failed');assert.equal(r.reason,'unsafe-or-invalid-sound-file');});
 await check('primary WorkArea contains bordered host at all corners',async()=>{await add('position');for(const position of ['top-left','top-right','bottom-left','bottom-right']){config(`borderless=0\nposition=${position}\nwidth=560\n`);write('ctrl',{type:'reload'});await delay(200);const s=read();const [x,y,w,h]=s.workArea.split('|').map(Number);assert.ok(+s.x>=x&&+s.y>=y&&+s.x+(+s.width)<=x+w&&+s.y+(+s.height)<=y+h,JSON.stringify(s));}await clear();});
}catch(e){console.error(e);process.exitCode=1;}finally{
 if(child.exitCode===null){write('ctrl',{type:'exit'});await Promise.race([exited,delay(2500)]);if(child.exitCode===null)child.kill();}
 await exited;
 writeFileSync(join(results,'native-ux-process.json'),JSON.stringify({artifact:artifact.evidence,checks,root,limitations:['PCM playback input is zero amplitude; receipt proves successful native start, not hearing.','Current single Windows/DPI/topology only.','No real user foreground or cursor mutation.']},null,2));
 console.log(JSON.stringify({passed:checks.filter(x=>x.pass).length,failed:checks.filter(x=>!x.pass).length,root}));
}
