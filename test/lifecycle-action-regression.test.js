import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {History} from '../src/history.js';
import {NotificationEngine} from '../src/engine.js';
import {ActionJournal} from '../src/action-journal.js';

function fixture(t, actions={}) {
  const root=resolve(mkdtempSync(join(tmpdir(),'notifier-action-reg-')));t.after(()=>rmSync(root,{recursive:true,force:true}));
  const history=new History(join(root,'history.jsonl')); const journal=actions.actionJournal===null?null:new ActionJournal(join(root,'actions'),{clock:Date.now});const state={instance:'host-a',pid:1,windowKnown:true,foreground:false,notificationState:5};
  const events=[],controls=[];const host={lastState:state,configure(){},readState:()=>state,ready:async()=>state,
    show:async m=>({shown:true,id:m.id,instance:state.instance,shownAt:Date.now()}),control:m=>(controls.push(m),true),
    drainEvents:()=>events.slice(),ackEvent:e=>{const i=events.indexOf(e);if(i>=0)events.splice(i,1);return true;},ackReceipt:()=>true,
    dispose:async()=>{for(const r of history.read())if(r.deliveryState==='shown')events.push({_file:'close-'+r.id,type:'closed',id:r.id,instance:state.instance,ts:String(Date.now())})}};
  const engine=new NotificationEngine({getConfig:()=>({}),history,host,epoch:{generation:'g',startedAt:0,helperInstance:'host-a'},actionJournal:journal,...actions});
  return {engine,history,events,controls,state};
}
async function shown(f,session){const r=await f.engine.deliver('chat.completed',{sessionId:session});assert.equal(r.status,'shown');return r;}
function event(r,action,sessionId='session'){const now=Date.now();return {_file:randomUUID()+'.kv',type:action+'-request',id:r.id,sessionId,instance:'host-a',attemptId:randomUUID().replaceAll('-',''),deadline:String(now+6000),ts:String(now)};}

test('Mute permanent failure is attempted once and acknowledged without hidden retries',async t=>{
  let calls=0;
  const f=fixture(t,{actionJournal:null,epoch:{generation:'g',startedAt:0,helperInstance:'host-a'},persistMute:async()=>{calls++;return {ok:false,reason:'read-only'};}});
  const r=await shown(f,'session');const e=event(r,'mute','session');f.engine.epoch.helperInstance=f.state.instance;f.events.push(e);
  await f.engine.drain(); await new Promise(setImmediate);await f.engine.drain();
  assert.equal(calls,1);assert.equal(f.controls.length,1);assert.equal(f.controls[0].type,'action-result');assert.equal(f.controls[0].reason,'read-only');
});

test('Mute with journal invokes the business writer and records result-ready',async t=>{
  let calls=0;
  const f=fixture(t,{epoch:{generation:'g',startedAt:0,helperInstance:'host-a'},persistMute:async()=>{calls++;return {ok:true};}});
  const r=await shown(f,'journal-session');const e=event(r,'mute','journal-session');f.events.push(e);
  await f.engine.drain();await new Promise(setImmediate);await f.engine.drain();
  assert.equal(calls,1);assert.equal(f.controls.find(x=>x.type==='action-result')?.ok,1);
  assert.equal([...f.engine.actionJournal.records.values()][0].state,'result-ready');
});

test('Open remains pending until business completion and its applied ACK is recorded',async t=>{
  let finish;
  const f=fixture(t,{onOpenRequested:()=>new Promise(resolve=>{finish=resolve;})});
  const r=await shown(f,'session');const e=event(r,'open','session');f.events.push(e);await f.engine.drain();
  assert.equal(typeof finish,'function');finish({ok:true});await new Promise(setImmediate);await f.engine.drain();
  const result=f.controls.find(x=>x.type==='action-result');assert.ok(result);
  f.events.push({...e,_file:'applied.kv',type:'action-applied',action:'open',ok:'1',stage:'navigation-submitted'});await f.engine.drain();
  assert.equal(f.history.read()[0].clicked,true);assert.equal([...f.engine.actionJournal.records.values()][0].state,'applied');
});
