import test from 'node:test';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { HostLink, parseKv, stringifyKv, writeAtomic } from '../src/hostlink.js';
import { NotificationEngine } from '../src/engine.js';
import { History } from '../src/history.js';

const later = () => new Promise(resolve => setImmediate(resolve));
function isolated(t) {
  const dir = resolve(mkdtempSync(join(tmpdir(), 'notifier-lifecycle-')));
  t.after(() => { assert.equal(dirname(dir), resolve(tmpdir())); assert.match(dir, /notifier-lifecycle-[^\\/]+$/); rmSync(dir, { recursive: true, force: true }); });
  return dir;
}
function fixture(t, config = {}, actions = {}) {
  const dir = isolated(t), history = new History(join(dir, 'history.jsonl'));
  const state = { instance: 'fixture-instance', pid: 42, foreground: false, windowKnown: true, notificationState: 5 };
  const events = [], controls = [], acked = [], shown = [];
  const host = { lastState: state, configure() {}, readState() { return state; }, async ready() { return state; },
    async show(message) { shown.push(message); return { shown: true, id: message.id, instance: state.instance, shownAt: Date.now() }; },
    control(message) { controls.push(message); return true; }, drainEvents() { return events.slice(); },
    ackEvent(event) { acked.push(event); events.splice(events.indexOf(event), 1); return true; }, ackReceipt() { return true; },
    async dispose() { for (const row of history.read()) if (row.deliveryState === 'shown') events.push({ type: 'closed', id: row.id, instance: state.instance, ts: String(Date.now()) }); }
  };
  let now = 1000;
  const engine = new NotificationEngine({ getConfig: () => config, history, host, clock: () => now, sounds: { success: 'sound.wav' }, shutdownTimeoutMs: 100, actionClock:Date.now, epoch:{generation:'test-generation',startedAt:0,helperInstance:state.instance}, actionJournal:null, ...actions });
  return { engine, host, history, events, controls, acked, shown, state, setNow(n) { now = n; } };
}
function nativeFixture(t) {
  const root = isolated(t); let running = true;
  const link = new HostLink({ root, exe:join(root,'test-helper.exe'), platform: 'win32', allowUnverifiedTestHelper:true, protocolMin:2, isAlive: () => running, shutdownTimeoutMs: 150, receiptTimeoutMs: 150 });
  link.dirs();
  const state = () => writeAtomic(join(root, 'state.kv'), stringifyKv({ protocol: 2, pid: 42, instance: 'native-fixture', root, updatedAt: Date.now(), windowKnown: 1, foreground: 0, notificationState: 5 }));
  state();
  return { root, link, state, stop() { running = false; } };
}

test('failed delivery releases its reservation but never removes a newer reservation', async t => {
  const f = fixture(t, { behavior: { dedupeMs: 100 } });
  let rejectFirst;
  f.host.show = () => new Promise((_, reject) => { rejectFirst = reject; });
  const first = f.engine.deliver('chat.completed', { sessionId: 's', eventIdentity: 'turn' });
  await later();
  f.setNow(1200);
  f.host.show = async m => ({ id: m.id, shown: true, shownAt: Date.now(), instance: f.state.instance });
  assert.equal((await f.engine.deliver('chat.completed', { sessionId: 's', eventIdentity: 'turn' })).ok, true);
  rejectFirst(Error('old failed')); await first;
  assert.equal((await f.engine.deliver('chat.completed', { sessionId: 's', eventIdentity: 'turn' })).reason, 'dedupe');
  f.setNow(1500); f.host.show = async () => { throw Error('failed'); };
  await f.engine.deliver('chat.completed', { sessionId: 'retry' });
  f.host.show = async m => ({ id: m.id, shown: true, shownAt: Date.now(), instance: f.state.instance });
  assert.equal((await f.engine.deliver('chat.completed', { sessionId: 'retry' })).ok, true);
});

test('event drain leaves the native paint receipt for an active delivery to consume', async t => {
  const f = fixture(t);
  let resume, message, receipt;
  const waiting = new Promise(resolve => { resume = resolve; });
  f.host.show = async (m, {onEnqueued}) => {
    message = m;
    await onEnqueued({id:m.id, instance:f.state.instance, at:Date.now()});
    await waiting;
    if (!receipt) throw Error('Native shown acknowledgement timeout');
    return receipt;
  };
  f.host.ackReceipt = () => { receipt = null; return true; };
  const delivery = f.engine.deliver('chat.completed', {sessionId:'race'});
  await later();
  receipt = {id:message.id, instance:f.state.instance, shown:true, shownAt:Date.now()};
  f.events.push({type:'shown', id:message.id, instance:f.state.instance, ts:String(receipt.shownAt)});
  try { await f.engine.drain(); } finally { resume(); }
  const result = await delivery;
  assert.equal(result.status, 'shown');
  assert.equal(f.history.read()[0].shown, true);
  assert.equal(receipt, null, 'the delivery removes its receipt after recording paint');
  await f.engine.drain();
  assert.equal(f.events.length, 0);
});

test('history lock after paint keeps receipt pending and retries before closed', async t => {
  const f = fixture(t);
  const original = f.history.recordPaint.bind(f.history); let locked = false, ackCount = 0;
  f.history.recordPaint = (...args) => locked ? false : original(...args);
  f.host.ackReceipt = () => { ackCount++; return true; };
  f.host.show = async m => { locked = true; return { id: m.id, shown: true, shownAt: Date.now(), instance: f.state.instance }; };
  const result = await f.engine.deliver('chat.completed', { sessionId: 's' });
  assert.equal(result.historyPending, true); assert.equal(ackCount, 0); assert.equal(f.history.read()[0].shown, false);
  f.events.push({ id: result.id, instance: f.state.instance, type: 'closed', ts: String(Date.now()) });
  await f.engine.drain(); assert.equal(f.events.length, 1);
  locked = false; await f.engine.drain();
  assert.equal(ackCount, 1); assert.equal(f.history.read()[0].deliveryState, 'disposed'); assert.equal(f.history.read()[0].shown, true); assert.equal(f.events.length, 0);
});

function actionEvent(type,row,f){
  const now=Date.now();
  return {type,id:row.id,sessionId:row.sessionId,instance:f.state.instance,ts:String(now),
    attemptId:randomUUID().replaceAll('-',''),deadline:String(now+6000)};
}
function applied(request,{action,ok,stage}){
  return {...request,type:'action-applied',action,ok:String(ok),stage,ts:String(Date.now())};
}

test('permanent mute failure runs once and retires only after native ACK; unrelated close progresses', async t => {
  let writes=0;
  const f=fixture(t,{}, {persistMute:async()=>{writes++;return {ok:false,reason:'read-only'};}});
  t.after(()=>f.engine.dispose());
  const a=await f.engine.deliver('chat.completed',{sessionId:'a'});
  const b=await f.engine.deliver('chat.completed',{sessionId:'b'});
  const mute=actionEvent('mute-request',{id:a.id,sessionId:'a'},f);
  f.events.push(mute,{type:'closed',id:b.id,instance:f.state.instance,ts:String(f.engine.clock())});
  await f.engine.drain(); await later(); await f.engine.drain();
  assert.equal(writes,1);
  const result=f.controls.find(c=>c.type==='action-result');
  assert.equal(result.reason,'read-only');
  assert.equal(result.attemptId,mute.attemptId);
  assert.ok(f.events.includes(mute));
  assert.equal(f.history.read().find(r=>r.id===b.id).deliveryState,'disposed');
  f.events.push(applied(mute,result)); await f.engine.drain(); await later(); await f.engine.drain();
  assert.equal(f.history.read().find(r=>r.id===a.id).muted,false);
  assert.equal(f.events.includes(mute),false);
  assert.equal(writes,1);
});

test('navigation waits for matching applied ACK without blocking unrelated closures', async t => {
  let complete,requests=0;
  const f=fixture(t,{}, {onOpenRequested:()=>{requests++;return new Promise(resolve=>{complete=resolve;});}});
  t.after(()=>f.engine.dispose());
  const a=await f.engine.deliver('chat.completed',{sessionId:'a'});
  const b=await f.engine.deliver('chat.completed',{sessionId:'b'});
  const event=actionEvent('open-request',{id:a.id,sessionId:'a'},f);
  f.events.push(event,{type:'closed',id:b.id,instance:f.state.instance,ts:String(f.engine.clock())});
  await f.engine.drain(); await later(); await f.engine.drain();
  assert.equal(requests,1);
  assert.equal(f.history.read().find(r=>r.id===b.id).deliveryState,'disposed');
  complete({ok:true}); await later(); await f.engine.drain();
  const result=f.controls.find(c=>c.type==='action-result');
  assert.equal(result.stage,'navigation-submitted'); assert.equal(result.ok,1);
  assert.equal(f.history.read().find(r=>r.id===a.id).clicked,false);
  assert.ok(f.events.includes(event));
  f.events.push(applied(event,result)); await f.engine.drain();
  assert.ok(!f.events.includes(event));
  assert.equal(f.history.read().find(r=>r.id===a.id).clicked,true);
});

test('engine disposal is awaitable and drains close receipts after native shutdown', async t => {
  const f = fixture(t);
  await f.engine.deliver('chat.completed', { sessionId: 's' });
  const p = f.engine.dispose(); assert.equal(p, f.engine.dispose());
  await p;
  assert.equal(f.history.read()[0].deliveryState, 'disposed'); assert.equal(f.history.read()[0].shown, true);
});

test('event peek/ack works without state and refuses changed or traversal identities', t => {
  const f = nativeFixture(t);
  const path = join(f.root, 'events', '123-test.kv');
  writeFileSync(path, stringifyKv({ id: 'n', instance: 'native-fixture', type: 'closed', ts: 123 }));
  rmSync(join(f.root, 'state.kv'));
  const [event] = f.link.drainEvents(); assert.equal(existsSync(path), true);
  assert.equal(f.link.ackEvent({ ...event, instance: 'wrong' }), false);
  assert.equal(f.link.ackEvent({ ...event, _file: '../elsewhere.kv' }), false);
  assert.equal(f.link.ackEvent(event), true); assert.equal(existsSync(path), false);
});

test('disposing an absent host writes no persistent exit control', async t => {
  const root = isolated(t), link = new HostLink({ root, exe:join(root,'test-helper.exe'), platform: 'win32', allowUnverifiedTestHelper:true, protocolMin:2, isAlive: () => false });
  link.dirs(); await link.dispose(); assert.deepEqual(readdirSync(join(root, 'ctrl')), []);
});

test('hot reload cannot reuse a host already queued for exit', async t => {
  const f = nativeFixture(t); const disposal = f.link.dispose(); await later();
  const controls = readdirSync(join(f.root, 'ctrl')).map(name => parseKv(readFileSync(join(f.root, 'ctrl', name), 'utf8')));
  assert.equal(controls[0].type, 'exit'); assert.equal(controls[0].instance, 'native-fixture'); assert.ok(Number(controls[0].deadline) > Date.now());
  const next = new HostLink({ root: f.root, exe:join(f.root,'test-helper.exe'), platform: 'win32', allowUnverifiedTestHelper:true, protocolMin:2, isAlive: () => true, shutdownTimeoutMs: 100 });
  let reused = false, started = false;
  next.readState = () => f.link.isAlive(42) ? { instance: 'native-fixture' } : started ? { instance: 'new-fixture' } : null;
  next.start = async () => { started = true; return { instance: 'new-fixture' }; };
  const ready = next.ready().then(s => { reused = s.instance === 'native-fixture'; return s; });
  await later(); assert.equal(started, false);
  f.stop(); await disposal; const state = await ready;
  assert.equal(reused, false); assert.equal(state.instance, 'new-fixture');
});

test('audition uses native played acknowledgement, never shown or queue files', async t => {
  const f = nativeFixture(t);
  const pending = f.link.audition({ id: 'sound-test', systemSound: 'success' });
  await later();
  const names = readdirSync(join(f.root, 'ctrl'));
  const ctrl = parseKv(readFileSync(join(f.root, 'ctrl', names[0]), 'utf8'));
  assert.equal(ctrl.type, 'play-sound'); assert.equal(ctrl.force, '1'); assert.equal(ctrl.instance, 'native-fixture');
  writeAtomic(join(f.root, 'receipts', 'sound-test.kv'), stringifyKv({ type: 'played', id: 'sound-test', instance: 'native-fixture', pid: 42, playedAt: Date.now() }));
  const result = await pending;
  assert.equal(result.status, 'played'); assert.equal(result.played, true); assert.equal(result.shown, undefined);
  assert.equal(readdirSync(join(f.root, 'queue')).length, 0);
  assert.equal(existsSync(join(f.root, 'receipts', 'sound-test.kv')), false);
});

test('aborted audition removes its unconsumed sound control', async t => {
  const f = nativeFixture(t), controller = new AbortController();
  const pending = f.link.audition({ id: 'cancel-sound', systemSound: 'warn' }, { signal: controller.signal });
  await later(); controller.abort();
  await assert.rejects(pending, /cancelled/);
  assert.equal(readdirSync(join(f.root, 'ctrl')).length, 0);
});

test('navigation capability getter is sampled on each configure', t => {
  const f = nativeFixture(t); let available = false;
  f.link.navigationSupported = () => available;
  const cfg = { enabled: true, appearance: { width: 380, followTheme: true, opacity: .97, position: 'bottom-right', borderless: false }, behavior: { stackLimit: 3, pauseOnHover: true, clickToOpen: true, idleMinutes: 10 }, sound: { enabled: true } };
  f.link.configure(cfg); assert.equal(parseKv(readFileSync(join(f.root, 'config.kv'), 'utf8')).navigationSupported, '0');
  available = true; f.link.configure(cfg);
  const latest = parseKv(readFileSync(join(f.root, 'config.kv'), 'utf8'));
  assert.equal(latest.navigationSupported, '1'); assert.equal(latest.borderless, '0'); assert.equal(latest.enabled, '1');
});

test('engine sound preview never creates display history and validates played receipt', async t => {
  const f = fixture(t, { sound: { scheme: 'system', enabled: false } });
  f.host.audition = async m => ({ played: true, id: m.id, playedAt: Date.now() });
  const result = await f.engine.testSound('chat.completed');
  assert.equal(result.status, 'played'); assert.equal(f.history.read().length, 0); assert.equal(f.engine.status().soundOnly, true);
  f.host.audition = async m => ({ shown: true, id: m.id, shownAt: Date.now() });
  assert.equal((await f.engine.testSound('chat.failed')).status, 'failed');
});
