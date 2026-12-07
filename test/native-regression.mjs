// Real compiled WinForms host, isolated per run. No production data or fake shown=true.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdirSync,mkdtempSync,writeFileSync,readFileSync,readdirSync,existsSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseKv as kv, stringifyKv, writeAtomic } from '../src/hostlink.js';
import { assertNativeState, nativeArtifact } from './native-artifact.mjs';
const artifact = nativeArtifact();
const { exe } = artifact;
const results=resolve('test-results');mkdirSync(results,{recursive:true});
const checks=[];const children=[];const roots=[];const metrics={};
function root(){const r=mkdtempSync(join(results,'native-regression-'));roots.push(r);for(const sub of ['queue','ctrl','events'])mkdirSync(join(r,sub));writeFileSync(join(r,'config.kv'),'width=380\ntheme=dark\nsound=0\nidleMinutes=10\nstackLimit=3\nprocessName=dsh-native-regression-fixture-no-target\n');return r;}
function read(r){try{const text=readFileSync(join(r,'state.kv'),'utf8');return {...kv(text),raw:text};}catch{return {};}}
function write(root, directory, message) {
 const path = join(root, directory, randomUUID() + '.kv');
 const instance = message.instance || read(root).instance;
 assert.ok(instance, 'fixture state is required before writing IPC');
 writeAtomic(path, stringifyKv({ instance, deadline: Date.now() + 12000, ...(directory === 'queue' ? { isTest: 1 } : {}), ...message }));
 return path;
}
function launch(r){const p=spawn(exe,[r,'--allow-file-control'],{stdio:'inherit',windowsHide:true});children.push(p);p.on('error',e=>{p.failure=e;});return p;}
async function restart(root,oldChild) {
 const before=read(root);
 write(root,'ctrl',{type:'exit'});
 await until(()=>oldChild.exitCode!==null,5000);
 const child=launch(root); const state=await ready(root,child);
 assert.notEqual(state.instance,before.instance);
 return {child,state};
}
async function until(fn,ms=8000){const start=performance.now();do{const v=fn();if(v)return v;await delay(25);}while(performance.now()-start<ms);throw Error('Timed out after '+ms+'ms');}
async function ready(root, child) {
 const state = await until(() => {
  if (child.failure) throw child.failure;
  if (child.exitCode !== null || child.signalCode !== null) throw Error('Host exited before ready: ' + child.exitCode);
  const value = read(root);
  return value.pid === String(child.pid) && +value.pumpCount > 0 ? value : null;
 });
 assertNativeState(state, artifact);
 return state;
}
async function receipt(r,id,instance){return until(()=>{try{const v=kv(readFileSync(join(r,'receipts',id+'.kv'),'utf8'));assert.equal(v.instance,instance);assert.equal(v.id,id);return v.type==='shown'?v:null;}catch(e){if(e.code==='ENOENT')return null;throw e;}});}
async function send(r,instance,m){write(r,'queue',{id:m.id,key:m.key||m.id,severity:'info',title:'DSH test - auto closes',detail:'Isolated regression',meta:'test',durationMs:0,...m});return receipt(r,m.id,instance);}
async function clear(r){const before=+read(r).stateCount;const file=write(r,'ctrl',{type:'clear'});return until(()=>!existsSync(file)&&+read(r).stateCount>before&&read(r).cards==='0'&&read(r).visible==='0');}
async function check(name,fn){try{await fn();checks.push({name,pass:true});console.log('PASS',name);}catch(e){checks.push({name,pass:false,error:e.stack});console.error('FAIL',name,e.message);throw e;}}
try {
 const r=root();const p=launch(r);const start=performance.now();const st=await ready(r,p);metrics.readyMs=Math.round(performance.now()-start);const instance=st.instance;
 await check('empty host hidden; UI timer pumping',()=>{assert.equal(st.visible,'0');assert.equal(st.cards,'0');assert.ok(+st.pumpCount>0);assert.equal(st.trayKnown,'0');});
 await check('same-root launch exits; another root remains independent',async()=>{const duplicate=launch(r);await once(duplicate,'exit');assert.equal(duplicate.exitCode,0);assert.equal(read(r).pid,String(p.pid));const r2=root(),p2=launch(r2);const s2=await ready(r2,p2);assert.notEqual(s2.instance,instance);write(r2,'ctrl',{type:'exit',instance:s2.instance});await until(()=>p2.exitCode!==null,5000);assert.equal(p2.exitCode,0);assert.ok(!existsSync(join(r2,'state.kv')));const next=launch(r2);const restartedState=await ready(r2,next);assert.notEqual(restartedState.instance,s2.instance);await send(r2,restartedState.instance,{id:'after-empty-shutdown'});write(r2,'ctrl',{type:'exit',instance:restartedState.instance});await until(()=>next.exitCode!==null,5000);});
 await check('native paint receipt matches notification id and instance',async()=>{const a=performance.now();const rec=await send(r,instance,{id:'one',key:'same',title:'DSH test 1',detail:'first content'});metrics.firstPaintMs=Math.round(performance.now()-a);assert.ok(+rec.shownAt>0);await until(()=>read(r).cards==='1');assert.equal(read(r).visible,'1');assert.ok(read(r).raw.includes('cardTitle=DSH test 1'));});
 await check('same key replaces content and id; counter increments',async()=>{await send(r,instance,{id:'two',key:'same',title:'DSH test 2',detail:'updated content'});const s=await until(()=>{const v=read(r);return v.raw?.includes('cardId=two')?v:null;});assert.equal(s.cards,'1');assert.ok(s.raw.includes('same|2|'));assert.ok(s.raw.includes('cardDetail=updated content'));assert.ok(!s.raw.includes('cardId=one\n'));});
 await check('zero duration is persistent; tick heartbeat continues',async()=>{const before=+read(r).pumpCount;await delay(1000);const s=read(r);assert.equal(s.cards,'1');assert.ok(+s.pumpCount>before+3,'WinForms poll heartbeat advanced fewer than four times during the one-second sample');assert.ok(+s.maxStateMs<250,'Window probes must not block the message loop: '+s.maxStateMs);});
 await check('capacity 3 for 5 distinct expiring ids',async()=>{await clear(r);for(let i=0;i<5;i++)await send(r,instance,{id:'burst-'+i,durationMs:30000});const s=await until(()=>read(r).raw?.includes('cardId=burst-4')?read(r):null);assert.equal(s.cards,'3');assert.ok(s.raw.includes('cardId=burst-2'));assert.ok(s.raw.includes('cardId=burst-3'));assert.ok(!s.raw.includes('cardId=two\n'));});
 await check('dismiss existing id and clear are acknowledged in events',async()=>{write(r,'ctrl',{type:'dismiss',id:'burst-3'});await until(()=>read(r).cards==='2');const found=readdirSync(join(r,'events')).some(f=>{const v=kv(readFileSync(join(r,'events',f),'utf8'));return v.type==='closed'&&v.id==='burst-3';});assert.ok(found);await clear(r);});
 await check('warm notification receipt latency and bounded state sample',async()=>{const a=performance.now();await send(r,instance,{id:'warm'});metrics.warmPaintMs=Math.round(performance.now()-a);assert.ok(metrics.warmPaintMs<1000,'warm latency '+metrics.warmPaintMs);await clear(r);});
 await check('duration timeout closes and emits closed',async()=>{const a=performance.now();await send(r,instance,{id:'timeout',durationMs:700});await until(()=>read(r).cards==='0');metrics.timerCloseMs=Math.round(performance.now()-a);assert.ok(metrics.timerCloseMs>=650);assert.ok(metrics.timerCloseMs<2500);});
 await check('invalid payload quarantined; subsequent valid payload still renders',async()=>{write(r,'queue',{id:'../../bad',title:'bad'});await until(()=>readdirSync(join(r,'rejected')).length>0);await send(r,instance,{id:'after-bad'});assert.ok(existsSync(join(r,'receipts','after-bad.kv')));await clear(r);});
 await check('sticky confirmations are not silently evicted by new success',async()=>{
  await clear(r);for(let i=0;i<3;i++)await send(r,instance,{id:'sticky-'+i,severity:'warn',durationMs:0});
  write(r,'queue',{id:'overflow',key:'overflow',severity:'success',title:'overflow',durationMs:3000});
  const answer=await until(()=>{try{return kv(readFileSync(join(r,'receipts','overflow.kv'),'utf8'));}catch{return null;}});
  assert.equal(answer.type,'suppressed');assert.equal(answer.reason,'stack-full-sticky');assert.equal(read(r).cards,'3');await clear(r);
 });
 await check('stale instance, expired queue and unverified tray policy cannot display',async()=>{
  for(const [id,patch,expected] of [['stale',{instance:'old-instance'},'host-instance-changed'],['expired',{deadline:Date.now()-1000},'expired'],['tray',{isTest:0,triggerMode:'tray-only',respectQuiet:0},'tray-state-unavailable']]){
    write(r,'queue',{id,key:id,title:'must not render',durationMs:0,...patch});
    const answer=await until(()=>{try{return kv(readFileSync(join(r,'receipts',id+'.kv'),'utf8'));}catch{return null;}});
    assert.equal(answer.type,'suppressed');assert.equal(answer.reason,expected);assert.equal(read(r).cards,'0');
  }
 });
 await check('stale exit command cannot stop another host instance',async()=>{
  write(r,'ctrl',{type:'exit',instance:'old-instance'});const count=+read(r).pumpCount;await until(()=>+read(r).pumpCount>count+2);assert.equal(p.exitCode,null);
 });
 await check('quiet audio preference does not suppress an ordinary native popup',async()=>{
  await clear(r);
  await send(r,instance,{id:'ordinary-quiet-policy',isTest:0,triggerMode:'always',respectQuiet:1,soundFile:''});
  assert.equal(read(r).cards,'1');await clear(r);
 });
 await check('owned helper crash rejects the previous instance after restart', async () => {
   const fixture = root(), original = launch(fixture);
   const before = await ready(fixture, original);
   const exited = once(original, 'exit');
   assert.equal(original.kill(), true);
   await exited;
   write(fixture, 'queue', { id: 'before-crash', title: 'Stale fixture', instance: before.instance });
   const next = launch(fixture), after = await ready(fixture, next);
   assert.notEqual(after.instance, before.instance);
   const stale = await until(() => {
    const path = join(fixture, 'receipts', 'before-crash.kv');
    return existsSync(path) ? kv(readFileSync(path, 'utf8')) : null;
   });
   assert.equal(stale.type, 'suppressed');
   assert.equal(stale.reason, 'host-instance-changed');
   await send(fixture, after.instance, { id: 'restarted-host' });
   const closed = once(next, 'exit');
   write(fixture, 'ctrl', { type: 'exit' });
   assert.deepEqual(await closed, [0, null]);
  });
  await check('IPC epoch change uses a fresh state identity after an owned restart',async()=>{const r2=root(), first=launch(r2), state1=await ready(r2,first);write(r2,'ctrl',{type:'exit'});await until(()=>first.exitCode!==null,5000);const second=launch(r2),state2=await ready(r2,second);assert.notEqual(state2.instance,state1.instance);write(r2,'ctrl',{type:'exit'});await until(()=>second.exitCode!==null,5000);});
  await check('safe shutdown clears state file',async()=>{write(r,'ctrl',{type:'exit'});await once(p,'exit');assert.equal(p.exitCode,0);assert.ok(!existsSync(join(r,'state.kv')));});
} catch (error) {console.error(error);process.exitCode=1;} finally {
 for(let i=0;i<roots.length;i++){try{write(roots[i],'ctrl',{type:'exit'});}catch{}}
 for(const p of children){if(p.exitCode===null&&p.signalCode===null&&!p.killed){const finished=once(p,'exit');await Promise.race([finished,delay(2500)]);if(p.exitCode===null)p.kill();await finished;}}
 writeFileSync(join(results,'native-regression.json'),JSON.stringify({artifact:artifact.evidence,checks,metrics,roots,limitations:['Shown receipt proves native paint/visibility, not human attention.','Mouse hover/click and multiple display DPI require interactive test.']},null,2));
 console.log(JSON.stringify({passed:checks.filter(x=>x.pass).length,failed:checks.filter(x=>!x.pass).length,metrics}));
}
