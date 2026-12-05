import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { NavigationBroker, NAVIGATION_PROTOCOL, registerNavigationBridge } from '../src/navigation.js';
function fixture(options = {}) {
  let now = 1000;
  const broker = new NavigationBroker({ clock: () => now, knownSession: id => id === 'session-valid', timeoutMs:10000, ...options });
  return { broker, advance(ms) { now += ms; broker.sweep(); }, now:() => now };
}
const request = (broker, id = 'attempt-one', opts = {}) => broker.request(
  { id:'card-one', sessionId:'session-valid' }, { attemptId:id, deadline:opts.deadline ?? 6000, signal:opts.signal },
);
const poll = (broker, clientId = 'desktop-one', focused = true) => broker.poll(clientId, focused);
const key = (offer, clientId = 'desktop-one') => ({ protocol:NAVIGATION_PROTOCOL, clientId, attemptId:offer.attemptId, lease:offer.lease });
async function mountRelay(fetchImpl) {
  let module; const interval = new Map(), listeners = new Map(), cleanups = []; let nextInterval = 0, visible = true;
  const win = { addEventListener:(name,fn)=>listeners.set(name,fn), removeEventListener:name=>listeners.delete(name) };
  win.top=win; win.__ModuleLoader__={load:value=>{module=value;}};
  const context={window:win,location:{protocol:'dsh-app:',hostname:'app'},document:{visibilityState:'visible',hasFocus:()=>visible,
    addEventListener:(name,fn)=>listeners.set('document:'+name,fn),removeEventListener:name=>listeners.delete('document:'+name)},
    dshDesktop:{protocolVersion:1,deviceInfo:()=>({})},crypto:{randomUUID:()=> 'client-fixture'},fetch:fetchImpl,
    AbortController,AbortSignal,Response,TextEncoder,Uint8Array,JSON,Math,Date,Promise,
    setTimeout,clearTimeout,setInterval:fn=>{const id=++nextInterval;interval.set(id,fn);return id;},
    clearInterval:id=>interval.delete(id)};
  vm.runInNewContext(await readFile(new URL('../client.js',import.meta.url),'utf8'),context);
  const plugin=module.factory(()=>({createElement(){return null;}}));
  const ctx={uiWorkspace:{openSession(){}},effect(factory){const value=factory();if(typeof value==='function')cleanups.push(value);},
    locale:{register:()=>()=>{},bind:()=>key=>key},slots:{inject:(_name,callback)=>callback(),register:()=>()=>{}}};
  plugin.apply(ctx);
  return {ctx,interval,listeners,cleanups,blur(){visible=false;listeners.get('blur')?.();},setFocused(value){visible=value;}};
}
const flushMicrotasks=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));};
async function until(predicate){for(let i=0;i<100;i++){const value=predicate();if(value)return value;await flushMicrotasks();}throw Error('timed out waiting for relay');}
test('requires a supported client, known live target, explicit attempt and deadline', async () => {
  const {broker:b} = fixture();
  assert.deepEqual(await request(b), {ok:false,stage:'',reason:'no-desktop-client'});
  poll(b, 'desktop');
  assert.deepEqual(await b.request({id:'card',sessionId:'missing'}, {attemptId:'attempt-x',deadline:5000}), {ok:false,stage:'',reason:'session-unavailable'});
  assert.equal((await b.request({id:'card',sessionId:'session-valid'}, {deadline:5000})).reason, 'invalid-attempt');
  assert.equal((await b.request({id:'card',sessionId:'session-valid'}, {attemptId:'attempt-x'})).reason, 'invalid-attempt');
  assert.equal((await b.request({id:'card',sessionId:'session-valid'}, {attemptId:'attempt-x',deadline:90000})).reason, 'invalid-deadline');
  b.dispose();
});
test('focused client gets an expiring offer; wrong client and lease cannot claim', async () => {
  const {broker:b} = fixture(); poll(b);
  const pending = request(b); assert.equal(poll(b,'other',false),null);
  const offer = poll(b); assert.equal(offer.protocol,3); assert.equal(offer.sessionId,'session-valid');
  assert.deepEqual(b.claim({...key(offer,'wrong'),protocol:3}), {proceed:false});
  assert.deepEqual(b.claim({...key(offer),lease:'wrong'}), {proceed:false});
  assert.equal(b.release(key(offer,'wrong')),false);
  assert.equal(b.release(key(offer)),true);
  assert.equal(poll(b,'desktop-two').sessionId,'session-valid');
  b.dispose(); assert.equal((await pending).reason,'cancelled');
});
test('focus loss releases only an unclaimed offer for safe reassignment', async () => {
  const {broker:b} = fixture(); poll(b,'desktop-one'); const pending=request(b);
  const first=poll(b,'desktop-one'); poll(b,'desktop-one',false);
  const second=poll(b,'desktop-two'); assert.ok(second); assert.notEqual(second.lease,first.lease);
  assert.deepEqual(b.claim(key(first)),{proceed:false});
  assert.deepEqual(b.claim(key(second,'desktop-two')),{proceed:true,expiresAt:6000});
  assert.equal(poll(b,'desktop-three'),null);
  assert.equal(b.ack({...key(second,'desktop-two'),outcome:'navigation-submitted'}),true);
  assert.deepEqual(await pending,{ok:true,stage:'navigation-submitted',reason:''}); b.dispose();
});
test('claim is a one-way fence: unknown ACK and lost ACK never replay work', async () => {
  const {broker:b}=fixture();poll(b);const a=request(b,'attempt-a');const offered=poll(b);
  assert.equal(b.claim(key(offered)).proceed,true);
  assert.equal(b.claim(key(offered)).proceed,false);
  poll(b,'desktop-one',false);assert.equal(poll(b,'desktop-two'),null);
  assert.equal(b.release(key(offered)),false);
  assert.equal(b.ack({...key(offered),outcome:'submission-unknown'}),true);
  assert.deepEqual(await a,{ok:false,stage:'',reason:'submission-unknown'});
  assert.equal(b.ack({...key(offered),outcome:'submission-unknown'}),true);
  assert.equal(b.ack({...key(offered),outcome:'navigation-submitted'}),false);
  assert.equal(poll(b),null);b.dispose();
});
test('expiry yields timeout before claim and unknown after claim; stale ACK refused', async () => {
  const {broker:b,advance}=fixture();poll(b);const unclaimed=request(b,'attempt-expire');const offer=poll(b);
  advance(5100);assert.deepEqual(await unclaimed,{ok:false,stage:'',reason:'timeout'});
  assert.equal(b.claim(key(offer)).proceed,false);
  // The next request has a separately bounded deadline.
  const pending=request(b,'attempt-claimed',{deadline:10000});const claimedOffer=poll(b);assert.equal(b.claim(key(claimedOffer)).proceed,true);
  advance(5100);assert.deepEqual(await pending,{ok:false,stage:'',reason:'submission-unknown'});
  assert.equal(b.ack({...key(claimedOffer),outcome:'navigation-submitted'}),false);b.dispose();
});
test('Abort before claim cancels and permits a new attempt; after claim it remains unknown', async () => {
  const {broker:b}=fixture();poll(b);const before=new AbortController();const one=request(b,'attempt-before',{signal:before.signal});const offer=poll(b);
  before.abort();assert.equal((await one).reason,'cancelled');
  assert.equal(b.claim(key(offer)).proceed,false);
  const after=new AbortController();const two=request(b,'attempt-after',{signal:after.signal});const next=poll(b);assert.equal(b.claim(key(next)).proceed,true);
  after.abort();assert.equal((await two).reason,'submission-unknown');assert.equal(poll(b),null);b.dispose();
});
test('duplicate request joins same attempt; a terminal tombstone blocks replay through grace', async () => {
  const {broker:b,advance,now}=fixture();poll(b);const one=request(b,'same-attempt');
  const same=request(b,'same-attempt');assert.equal(one,same);
  assert.equal((await request(b,'same-attempt',{deadline:5000})).reason,'attempt-conflict');
  const offer=poll(b);assert.equal(b.claim(key(offer)).proceed,true);b.ack({...key(offer),outcome:'submission-unknown'});await one;
  assert.equal((await request(b,'same-attempt')).reason,'submission-unknown');
  advance(31001);const fresh=request(b,'same-attempt',{deadline:now()+5000});assert.equal((await fresh).reason,'no-desktop-client');b.dispose();
});
test('relay submits openSession once and retries only the same result ACK after a lost response', async () => {
  const calls=[]; let opens=0, failedOnce=false;
  const offer={protocol:3,id:'card-one',attemptId:'attempt-1',sessionId:'session-valid',lease:'lease-1',expiresAt:Date.now()+5000,offerExpiresAt:Date.now()+2000};
  const fixture=await mountRelay(async (url,options)=>{
    const action=String(url).split('/').at(-1), body=JSON.parse(options.body);calls.push({action,body});
    if(action==='poll')return new Response(JSON.stringify({ok:true,value:offer}));
    if(action==='claim')return new Response(JSON.stringify({ok:true,value:{proceed:true,expiresAt:offer.expiresAt}}));
    if(action==='result'&&!failedOnce){failedOnce=true;throw Error('ACK response lost');}
    if(action==='result')return new Response(JSON.stringify({ok:true,value:{accepted:true}}));
    throw Error('unexpected route '+action);
  });
  fixture.ctx.uiWorkspace.openSession=()=>{opens++;};
  await until(()=>opens===1&&calls.some(c=>c.action==='result'));
  assert.equal(calls.filter(c=>c.action==='claim').length,1);
  assert.equal(calls.filter(c=>c.action==='result').length,1);
  fixture.interval.values().next().value();
  await until(()=>calls.filter(c=>c.action==='result').length===2);
  assert.equal(opens,1);assert.equal(calls.filter(c=>c.action==='claim').length,1);
  assert.deepEqual(calls.filter(c=>c.action==='result').map(c=>c.body),[
    {protocol:3,clientId:'client-fixture',attemptId:'attempt-1',lease:'lease-1',outcome:'navigation-submitted'},
    {protocol:3,clientId:'client-fixture',attemptId:'attempt-1',lease:'lease-1',outcome:'navigation-submitted'},
  ]);
  fixture.cleanups.forEach(dispose=>dispose());
});
test('relay releases an offered lease when focus is lost before claim', async () => {
  const calls=[];let openCount=0,resolveInitialPoll;
  const offer={protocol:3,id:'card-one',attemptId:'attempt-blur',sessionId:'session-valid',lease:'lease-blur',expiresAt:Date.now()+5000,offerExpiresAt:Date.now()+2000};
  const fixture=await mountRelay((url,options)=>{
    const action=String(url).split('/').at(-1),body=JSON.parse(options.body);calls.push({action,body});
    if(action==='poll'&&body.focused)return new Promise(resolve=>{resolveInitialPoll=()=>resolve(new Response(JSON.stringify({ok:true,value:offer})));});
    if(action==='poll')return Promise.resolve(new Response(JSON.stringify({ok:true,value:null})));
    if(action==='release')return Promise.resolve(new Response(JSON.stringify({ok:true,value:{accepted:true}})));
    if(action==='claim')return Promise.resolve(new Response(JSON.stringify({ok:true,value:{proceed:true}})));
    if(action==='result')return Promise.resolve(new Response(JSON.stringify({ok:true,value:{accepted:true}})));
    throw Error('unexpected route '+action);
  });
  fixture.ctx.uiWorkspace.openSession=()=>{openCount++;};
  await until(()=>typeof resolveInitialPoll==='function');fixture.blur();resolveInitialPoll();
  await until(()=>calls.some(c=>c.action==='release'));
  assert.equal(calls.filter(c=>c.action==='claim').length,0);assert.equal(openCount,0);
  const release=calls.find(c=>c.action==='release').body;
  assert.deepEqual(release,{protocol:3,clientId:'client-fixture',attemptId:'attempt-blur',lease:'lease-blur'});
  fixture.cleanups.forEach(dispose=>dispose());
});

test('protocol-v3 routes validate strict bodies and expose claim/release/result separately', async () => {
  const {broker:b}=fixture(); const defs=[];
  const dispose=registerNavigationBridge({connection:{fetch:{register(def){defs.push(def);return async()=>{};}}}},b);
  assert.equal(defs.length,4);assert.deepEqual(defs.map(x=>x.path.split('/').at(-1)).sort(),['claim','poll','release','result']);assert.ok(defs.every(x=>x.requestBody==='streaming'));
  const route=action=>defs.find(d=>d.path.endsWith('/'+action));
  const call=async(action,body)=>route(action).fetch(new Request('http://local/api/task-notifier/navigation/'+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));
  let response=await call('poll',{protocol:2,clientId:'x',focused:true});assert.equal(response.status,400);
  response=await call('poll',{protocol:3,clientId:'x',focused:true,extra:true});assert.equal(response.status,400);
  response=await call('result',{protocol:3,clientId:'x',attemptId:'a',lease:'b',submitted:true});assert.equal(response.status,400);
  response=await call('poll',{protocol:3,clientId:'x',focused:true});assert.equal(response.status,200);assert.equal((await response.json()).value,null);
  poll(b);const pending=request(b,'route-attempt');const offer=poll(b);
  response=await call('claim',{...key(offer),extra:true});assert.equal(response.status,400);
  response=await call('claim',key(offer));assert.equal((await response.json()).value.proceed,true);
  response=await call('result',{...key(offer),outcome:'navigation-submitted'});assert.equal((await response.json()).value.accepted,true);
  assert.deepEqual(await pending,{ok:true,stage:'navigation-submitted',reason:''});
  assert.equal(response.headers.get('cache-control'),'no-store');await dispose();b.dispose();
});
