// Real engine + real receipt transport + compiled host; no Cordis/mock rendering.
import assert from 'node:assert/strict';
import { mkdtempSync,mkdirSync,writeFileSync,existsSync,readFileSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { nativeArtifact } from './native-artifact.mjs';
import { rawManagedLauncher } from './managed-spawn-fixture.mjs';
import { managedLauncher } from '../src/managed-process.js';
import { HelperSupervisor } from '../src/helper-supervisor.js';
import { HostLink } from '../src/hostlink.js';
import { EventRouter } from '../src/events.js';
import { History } from '../src/history.js';
import { NotificationEngine } from '../src/engine.js';
const artifact = nativeArtifact();
const dir=resolve('test-results');mkdirSync(dir,{recursive:true});const root=mkdtempSync(join(dir,'engine-native-'));
// Launch through the managed handle contract; real Job/range proof needs the DSH
// subprocess service, so tests use the direct-child adapter documented above.
const host=new HostLink({root:join(root,'runtime'),supervisorRoot:join(root,'versions'),spawnProcess:managedLauncher({spawn:rawManagedLauncher()})});
const history=new History(join(root,'history.jsonl'));
const engine=new NotificationEngine({host,history,getConfig:()=>({trigger:{mode:'always'},sound:{enabled:false},behavior:{durationMs:{success:3000,failure:3000},dedupeMs:0}})});
const router = new EventRouter({ engine, getTitle: () => 'DSH error test' });
const checks=[];
async function check(name,fn){try{await fn();checks.push({name,pass:true});console.log('PASS',name);}catch(e){checks.push({name,pass:false,error:e.stack});console.error('FAIL',name,e.message);throw e;}}
async function until(fn){const end=Date.now()+6000;while(Date.now()<end){const v=fn();if(v)return v;await delay(40);}throw Error('Timeout');}
try{
 await check('cold-start engine resolves only after native paint acknowledgement',async()=>{
  const result=await engine.deliver('chat.completed',{sessionId:'session-test-real',objectName:'DSH test: real receipt',eventIdentity:'turn1'},{force:true});
  assert.equal(result.status,'shown',JSON.stringify(result));const r=history.read().find(x=>x.id===result.id);assert.equal(host.readState()?.protocol,Number(artifact.protocol));assert.ok(r.shown&&r.shownAt&&r.hostInstance);assert.ok(Number.isSafeInteger(r.enqueuedAt) && result.shownAt >= r.enqueuedAt);
 });
 await check('native failure detail survives and produces distinct record',async()=>{
  const result=await router.accept({id:'session-test-real2'}, {type:'turn/end',seq:1,data:{turn:1,reason:{kind:'error',error:{message:'workspace not found: test'}}}});
  assert.ok(result.ok,JSON.stringify(result));const r=history.read().find(x=>x.id===result.id);assert.ok(r.shown);assert.match(r.detail,/workspace not found/);
 });
 await check('native close receipt changes history to disposed without erasing prior display',async()=>{
  host.control({type:'clear'});await until(()=>host.readState()?.cards===0);await engine.drain();assert.ok(history.read().every(x=>x.deliveryState==='disposed'&&x.shown&&x.closedAt));
 });
 await check('absent renderer cannot produce shown history',async()=>{
  const missingSupervisor = new HelperSupervisor({bundledPath:join(root,'missing.exe'), metadataPath:join(root,'missing.metadata.json'), installRoot:join(root,'missing-versions')});
   const missingHost=new HostLink({root:join(root,'missing-runtime'),supervisor:missingSupervisor,spawnProcess:managedLauncher({spawn:rawManagedLauncher()})});
  const h=new History(join(root,'missing-history.jsonl'));const e=new NotificationEngine({host:missingHost,history:h,getConfig:()=>({trigger:{mode:'always'}})});
  const result=await e.deliver('chat.completed',{sessionId:'missing'});assert.equal(result.status,'failed');assert.equal(h.read()[0].shown,false);assert.equal(h.read()[0].deliveryState,'failed');await e.dispose();
 });
 } catch(error){console.error(error);process.exitCode=1;}finally{
  router.dispose();
  try { await engine.dispose(); } catch(error) {
    console.error(error);process.exitCode=1;
    const child = host.child;
    if (child?.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      if (child.kill()) await exited;
    }
  }
  writeFileSync(join(dir,'engine-native.json'),JSON.stringify({artifact:artifact.evidence,checks,root},null,2));
 console.log(JSON.stringify({passed:checks.filter(x=>x.pass).length,failed:checks.filter(x=>!x.pass).length}));
}
