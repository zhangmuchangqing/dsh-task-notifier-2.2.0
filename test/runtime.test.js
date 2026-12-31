import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,readFileSync } from 'node:fs';
import { join,dirname,resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { createRuntime } from '../src/runtime.js';
function setup(t){const dir=resolve(mkdtempSync(join(tmpdir(),'notifier-runtime-')));const listeners=new Map(),cleanup=[],routes=[];let config={trigger:{mode:'always'},sound:{enabled:false},advanced:{residentHost:false}};const events=[],shown=[];
 const ctx={fiber:{entry:{options:{config:{}}}},get(name){if(name==='sessionTitle')return {get:()=>({title:'来自标题服务'})};if(name==='sessions')return {get:id=>id==='session-known'?{id}:null};},on(n,cb){listeners.set(n,cb);return ()=>listeners.delete(n);},inject(names,cb){if(names.includes('connection'))cb({...ctx,connection:{fetch:{register(d){routes.push(d);return ()=>{};}}}});},effect(fn){cleanup.push(fn());}};
 const state={pid:123,instance:'runtime-fixture',windowKnown:true,foreground:false,windowMode:'background'};
 const host={root:join(dir,'runtime'),configure(v){this.cfg=v;},readState:()=>state,async ready(){return state;},async show(m){shown.push(m);return {shown:true,id:m.id,shownAt:Date.now(),instance:state.instance};},control(){return true;},drainEvents(){return events;},ackEvent(e){events.splice(events.indexOf(e),1);return true;},ackReceipt(){return true;},async dispose(){for(const m of shown)events.push({id:m.id,type:'closed',instance:state.instance,ts:String(Date.now())});}};
 const runtime=createRuntime(ctx,()=>config,{dataDir:dir,host});runtime.start();
 t.after(async()=>{await runtime.dispose();for(const fn of cleanup)if(typeof fn==='function')await fn();assert.equal(dirname(dir),resolve(tmpdir()));rmSync(dir,{recursive:true,force:true});});
 return {runtime,routes,listeners,shown,host,setConfig:v=>{config=v;}};
}
test('Host observer uses real title service and structured failure fields',async t=>{const f=setup(t);f.listeners.get('session/event')({id:'session-known',header:{cwd:'D:\\project'}},{type:'turn/end',data:{turn:1,reason:{kind:'error',error:{message:'model not found',code:'UNKNOWN'}}}});for(let i=0;i<40&&!f.runtime.history.read().some(r=>r.shown);i++)await delay(10);const row=f.runtime.history.read()[0];assert.equal(row.object,'来自标题服务');assert.equal(row.detail,'model not found');assert.equal(row.shown,true);});
test('settings callbacks return explicit receipt DTOs, live preferences and limited status',async t=>{const f=setup(t);const result=await f.runtime.callbacks.testNotification({kind:'chat.completed',soundOnly:false});assert.equal(result.ok,true);assert.equal(result.value.shown,true);assert.equal(result.value.deliveryState,'shown');assert.equal(result.value.played,false);assert.ok(f.routes.some(r=>r.path==='/api/task-notifier/test'));assert.ok(f.routes.some(r=>r.path==='/api/task-notifier/navigation/poll'));f.setConfig({enabled:false,advanced:{residentHost:false}});assert.equal(f.runtime.callbacks.getStatus().enabled,false);f.listeners.get('session/event')({id:'session-known',header:{}},{type:'turn/end',data:{turn:2,reason:{kind:'completed'}}});await delay(20);assert.ok(f.runtime.history.read().some(r=>r.suppressed==='disabled'));});
test('history replay creates a distinct notification record',async t=>{const f=setup(t);const first=await f.runtime.callbacks.testNotification({kind:'chat.failed',soundOnly:false});const second=await f.runtime.callbacks.replayNotification({id:first.value.id});assert.equal(second.value.shown,true);assert.notEqual(first.value.id,second.value.id);assert.equal(f.runtime.history.read().length,2);});
test('a user prompt does not display a card; its completed turn displays once', async t => {
  const f = setup(t);
  const observe = f.listeners.get('session/event');
  const session = { id:'session-known', header:{cwd:'D:\\project'} };
  observe(session, { type:'user/message', seq:1, data:{source:{kind:'user'}, content:[{type:'text',text:'请回复 OK'}]} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.shown.length, 0);
  assert.equal(f.runtime.history.read().length, 0);
  const completion = { type:'turn/end', seq:2, data:{turn:1, reason:{kind:'completed'}} };
  observe(session, completion);
  observe(session, completion);
  const deadline = Date.now() + 2000;
  while (!f.runtime.history.read().some(r=>r.shown) && Date.now() < deadline) await delay(10);
  assert.equal(f.shown.length, 1);
  const record = f.runtime.history.read().find(r=>r.shown);
  assert.equal(record?.kind, 'chat.completed');
  assert.equal(record?.sessionId, session.id);
  assert.equal(record?.paintVerified, true);
});

test('plugin declares the managed subprocess and session lookup dependencies',()=>{const source=readFileSync(new URL('../src/index.js',import.meta.url),'utf8');assert.match(source,/export const inject = \['subprocess', 'sessions'\];/);});
