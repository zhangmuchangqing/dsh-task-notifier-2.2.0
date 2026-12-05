import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ActionJournal,ActionJournalError} from '../src/action-journal.js';

const event=(instance='h',attemptId='a'.repeat(32),id='card')=>({instance,attemptId,id,deadline:Date.now()+60_000});
function fixture(t){const root=mkdtempSync(join(tmpdir(),'g5-journal-ownership-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return root;}

test('G5-D only one fresh disk claim succeeds and token fences start/result',t=>{
 const root=fixture(t),a=new ActionJournal(root),b=new ActionJournal(root),e=event();
 const first=a.reserve(e,{generation:'g1',action:'open'});const second=b.reserve(e,{generation:'g2',action:'open'});
 assert.equal(first.created,true);assert.equal(second.created,false);
 const c1=a.claim(first.record.key,{owner:'owner-a',action:'open',deadline:e.deadline});
 const c2=b.claim(first.record.key,{owner:'owner-b',action:'open',deadline:e.deadline});
 assert.equal(c1.ok,true);assert.equal(c2.ok,false);assert.equal(a.markStarted(first.record.key,c2.token),false);assert.equal(a.markStarted(first.record.key,c1.token),true);
 assert.equal(a.markResult(first.record.key,{ok:true,stage:'navigation-submitted'},c2.token),false);
 assert.equal(a.markResult(first.record.key,{ok:true,stage:'navigation-submitted'},c1.token),true);
});

test('G5-D recovery write failure is observable and leaves unresolved record fenced',t=>{
 const root=fixture(t),j=new ActionJournal(root),r=j.reserve(event('h','b'.repeat(32)),{generation:'g',action:'mute'}).record;
 assert.equal(j.claim(r.key,{owner:'o',action:'mute',deadline:r.deadline}).ok,true);
 const failing=new ActionJournal(root,{io:{renameSync(){const e=new Error('rename denied');e.code='EACCES';throw e;}}});
 assert.throws(()=>failing.recover(),e=>e instanceof ActionJournalError&&e.code==='journal-recovery-failed');
 const durable=JSON.parse(readFileSync(join(root,r.key+'.json'),'utf8'));assert.equal(durable.state,'claimed');
});

test('G5-D repeated recovery is terminal and does not reauthorize an old token',t=>{
 const root=fixture(t),j=new ActionJournal(root),r=j.reserve(event('h','c'.repeat(32)),{generation:'g',action:'mute'}).record;
 const c=j.claim(r.key,{owner:'o',action:'mute',deadline:r.deadline});assert.equal(c.ok,true);assert.equal(j.recover().length,1);assert.equal(j.read(r.key).state,'unknown');assert.equal(j.recover().length,0);assert.equal(j.markStarted(r.key,c.token),false);
});

test('G5-D Engine fail-closes action admission when Journal recovery fails',async()=>{
 let calls=0;const controls=[];const history={markById(){return true;},lookup(){return {status:'ok',record:{}};},read(){return [];},limit:200};
 const host={lastState:{instance:'h'},control(result){controls.push(result);return true;},ackEvent(){}};
 const journal={recover(){const e=new Error('rename denied');e.code='journal-recovery-failed';throw e;}};
 const {NotificationEngine}=await import('../src/engine.js');
 const engine=new NotificationEngine({getConfig:()=>({}),history,host,actionJournal:journal,epoch:{generation:'g',startedAt:0,helperInstance:'h'},persistMute:async()=>{calls++;return {ok:true};}});
 const now=Date.now();
 engine.actions.begin({type:'mute-request',id:'card',sessionId:'s',instance:'h',attemptId:'d'.repeat(32),deadline:String(now+5000),_file:'event.kv'}, {id:'card',sessionId:'s',instance:'h',deliveryState:'shown',shown:true});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls,0);
  assert.equal(controls.length,1);
  assert.equal(controls[0].reason,'journal-recovery-failed');
 engine.dispose();
});
