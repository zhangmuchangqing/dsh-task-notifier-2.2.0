import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as turn, setTimeout as delay } from 'node:timers/promises';
import { ActionAttempts } from '../src/action-attempts.js';

const card = {id:'card',sessionId:'session',deliveryState:'shown',shown:true};
function fixture(overrides = {}) {
  let now = 1000, sequence = 0;
  const sent = [], acked = [], marked = [];
  const attempts = new ActionAttempts({clock:()=>now, execute:async()=>({ok:true}),
    send:(...args)=>{sent.push(args);return true;}, acknowledge:event=>acked.push(event),
    onResult:(w,at)=>{marked.push([w.attemptId,at]);return true;}, ...overrides});
  const event = (action = 'mute', patch = {}) => ({id:card.id,sessionId:card.sessionId,instance:'host-a',type:`${action}-request`,attemptId:String(++sequence).padStart(32,'0'),deadline:'9000',_file:`${sequence}.kv`,...patch});
  return {attempts, event, sent, acked, marked, advance:ms=>{now+=ms;}};
}
const applied = (e,patch={}) => ({...e,type:'action-applied',action:e.type.startsWith('open')?'open':'mute',ok:'1',ts:'1100',stage:e.type.startsWith('open')?'navigation-submitted':'mute-committed',...patch});

test('one attempt executes once and only matching native applied ACK may mark it', async t => {
  let executed = 0;
  const f = fixture({execute:async()=>{executed++;return {ok:true};}});
  t.after(()=>f.attempts.dispose());
  const e = f.event();
  f.attempts.begin(e,card); f.attempts.begin(e,card); f.attempts.begin({...e,_file:'duplicate.kv'},card);
  await turn();
  assert.equal(executed,1);
  assert.deepEqual(f.sent[0][1],{expectedInstance:'host-a',deadline:9000});
  assert.deepEqual(f.acked.map(x=>x._file),['duplicate.kv']);
  for (const patch of [{instance:'host-b'},{action:'open'},{deadline:'8999'},{ok:'0'},{stage:'app-woken'},{ts:'9000'}]) f.attempts.applied(applied(e,patch));
  assert.equal(f.marked.length,0);
  assert.equal(f.attempts.applied(applied(e)),true);
  f.attempts.applied(applied(e));
  assert.deepEqual(f.marked,[[e.attemptId,1100]]);
  assert.deepEqual(f.acked.map(x=>x._file),['duplicate.kv',e._file]);
});

test('cancelled/expired attempt cannot settle a later retry even when business result returns', async t => {
  let resolve;
  const f = fixture({execute:(_action,_row,{signal})=>new Promise(r=>{resolve=r;assert.ok(!signal.aborted);})});
  t.after(()=>f.attempts.dispose());
  const old=f.event('open'); f.attempts.begin(old,card); await turn();
  const oldResolver=resolve;
  f.attempts.cancelCard(card.id,old.instance);
  const next=f.event('open'); f.attempts.begin(next,card); await turn();
  oldResolver({ok:true}); await turn();
  f.attempts.applied(applied(old));
  assert.equal(f.sent.length,0);
  resolve({ok:true}); await turn();
  assert.equal(f.sent[0][0].attemptId,next.attemptId);
  f.advance(8100); f.attempts.tick();
  f.attempts.applied(applied(next));
  assert.deepEqual(f.marked,[[next.attemptId,1100]]); // Native applied before deadline; delivery of ACK was later.
  assert.equal(f.attempts.workers.size,0);
});

test('retries only reported-safe temporary Mute failures and never reruns on result resend', async t => {
  const calls=[];
  const f=fixture({muteDelays:[1,2],execute:async(_a,_r,{attemptId})=>{calls.push(attemptId);return {ok:false,retryable:true,reason:'storage-busy'};}});
  t.after(()=>f.attempts.dispose());
  const e=f.event(); f.attempts.begin(e,card);
  for(let i=0;i<40&&!f.sent.length;i++) await delay(5);
  assert.deepEqual(calls,[e.attemptId,e.attemptId,e.attemptId]);
  assert.equal(f.sent[0][0].reason,'storage-busy');
  for(let i=0;i<6;i++){f.advance(300);f.attempts.tick();}
  assert.equal(f.sent.length,3);
  assert.equal(calls.length,3);
});

test('permanent errors and legacy/replaced requests do not restart a mutation', async t => {
  let runs=0;
  const f=fixture({execute:async()=>{runs++;return {ok:false,reason:'read-only'};}});
  t.after(()=>f.attempts.dispose());
  f.attempts.begin(f.event('mute',{attemptId:undefined}),card);
  f.attempts.begin(f.event('mute'),{...card,deliveryState:'disposed'});
  const e=f.event(); f.attempts.begin(e,card); await turn();
  assert.equal(runs,1);
  f.attempts.applied(applied(e,{ok:'0',stage:''}));
  f.attempts.begin(e,card);
  assert.equal(runs,1);
});
