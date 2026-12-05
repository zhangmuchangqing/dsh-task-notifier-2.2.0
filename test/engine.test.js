import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve,dirname } from 'node:path';
import { NotificationEngine,triggerDecision,quietForSound } from '../src/engine.js';
import { normalize } from '../src/config.js';
import { History } from '../src/history.js';
function fixture(t,config={}){
 const dir=resolve(mkdtempSync(join(tmpdir(),'notifier-engine-')));t.after(()=>{assert.equal(dirname(dir),resolve(tmpdir()));rmSync(dir,{recursive:true,force:true});});
 let cfg=config;let shown=[];let controls=[];const state={instance:'unit-fixture',windowKnown:true,windowMode:'background',foreground:false,trayKnown:false,notificationState:5};
 const host={configure(){},readState(){return state;},async ready(){return state;},async show(m){shown.push(m);return {shown:true,id:m.id,shownAt:Date.now(),instance:'unit-fixture'};},control(v){controls.push(v);return true;},drainEvents(){return [];},dispose(){}};
 const history=new History(join(dir,'history.jsonl'));const engine=new NotificationEngine({getConfig:()=>cfg,history,host,sounds:{success:'fixture.wav'}});
 return {engine,history,host,shown,controls,state,setConfig:v=>{cfg=v;}};
}
test('all policy suppressions have history and never count as displayed',async t=>{
 const f=fixture(t,{enabled:false});const a=await f.engine.deliver('chat.completed',{sessionId:'s'});assert.equal(a.reason,'disabled');
 f.setConfig({filters:{mutedSessionIds:['s']}});const b=await f.engine.deliver('chat.completed',{sessionId:'s'});assert.equal(b.reason,'muted-session');
 f.setConfig({filters:{ignoreKeywords:['hello']}});const c=await f.engine.deliver('chat.completed',{objectName:'Hello WORLD',sessionId:'t'});assert.equal(c.reason,'ignored-keyword');
 assert.equal(f.history.read().length,3);assert.ok(f.history.read().every(r=>!r.shown&&r.deliveryState==='suppressed'));assert.equal(f.shown.length,0);
});
test('queue acceptance and render failure are not shown',async t=>{
 const f=fixture(t);f.host.show=async()=>({queued:true});const res=await f.engine.deliver('chat.completed',{sessionId:'s'});
 assert.equal(res.status,'failed');assert.equal(f.history.read()[0].shown,false);assert.match(f.history.read()[0].failureReason,/receipt/i);
});
test('async duplicate reservations prevent duplicate delivery; separate turns and sessions survive',async t=>{
 const f=fixture(t);await Promise.all([f.engine.deliver('chat.completed',{sessionId:'s',eventIdentity:'turn1'}),f.engine.deliver('chat.completed',{sessionId:'s',eventIdentity:'turn1'})]);
 assert.equal(f.shown.length,1);await f.engine.deliver('chat.completed',{sessionId:'s',eventIdentity:'turn2'});await f.engine.deliver('chat.completed',{sessionId:'t',eventIdentity:'turn1'});assert.equal(f.shown.length,3);
});
test('always mode still checks foreground sound suppression',async t=>{
 const f=fixture(t,{trigger:{mode:'always'}});f.state.foreground=true;await f.engine.deliver('chat.completed',{sessionId:'s'});assert.equal(f.shown[0].soundFile,'');
});
test('native state unknown/minimized/hidden cannot masquerade as tray',()=>{
 const cfg=normalize({trigger:{mode:'tray-only'}});
 for(const windowMode of ['unknown','minimized','hidden'])assert.deepEqual(triggerDecision(cfg,{windowMode,trayKnown:false}),{ok:false,reason:'tray-state-unavailable'});
 assert.equal(triggerDecision(normalize({trigger:{mode:'background'}}),{windowKnown:false}).reason,'window-state-unavailable');
 assert.equal(triggerDecision(normalize({trigger:{mode:'background'}}),{windowKnown:true,foreground:true}).reason,'foreground');
});
test('quiet state mutes sound only and never decides display',()=>{
 const cfg=normalize({trigger:{mode:'always'}});
 // Do-Not-Disturb must not suppress the popup; it only silences audio.
 assert.equal(triggerDecision(cfg,{notificationState:2}).ok,true);
 assert.equal(quietForSound(cfg,{notificationState:2}),true);
 assert.equal(quietForSound(cfg,{notificationState:5}),false);
 assert.equal(triggerDecision(normalize({}),{notificationState:2},{force:true}).ok,true);
});
test('disposal cancels a delivery waiting for readiness; no late popup',async t=>{
 const f=fixture(t);let ready;f.host.ready=()=>new Promise(r=>{ready=r;});const pending=f.engine.deliver('chat.completed',{sessionId:'s'});
 f.engine.dispose();ready(f.state);const result=await pending;assert.equal(result.status,'disposed');assert.equal(f.shown.length,0);assert.equal(f.history.read()[0].shown,false);
});
test('readiness rejection is recorded as failure and does not reject the caller',async t=>{
 const f=fixture(t);f.host.ready=async()=>{throw Error('missing executable');};const r=await f.engine.deliver('chat.failed',{sessionId:'s',error:{message:'service unavailable'}});
 assert.equal(r.status,'failed');assert.equal(f.history.read()[0].deliveryState,'failed');assert.match(f.history.read()[0].failureReason,/missing/);
});
test('mute failure never marks muted or closes notification',async t=>{
 const f=fixture(t);const res=await f.engine.deliver('chat.completed',{sessionId:'s'});f.host.drainEvents=()=>[{type:'mute-request',id:res.id,sessionId:'s',instance:'unit-fixture'}];
 await f.engine.drain();assert.equal(f.history.read()[0].muted,false);assert.equal(f.controls.length,0);
});
