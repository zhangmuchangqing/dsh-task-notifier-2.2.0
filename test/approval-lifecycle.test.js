import test from 'node:test';
import assert from 'node:assert/strict';
import { EventRouter } from '../src/events.js';

function fixture() {
  const timer = new Map(), sends = [], cancelled = [], current = new Map();
  let n = 0;
  const router = new EventRouter({
    engine: {async deliver(...args) { sends.push(args); }, cancelTarget(id) { cancelled.push(id); }},
    timers: {setTimeout(fn) { timer.set(++n, fn); return n; }, clearTimeout(id) { timer.delete(id); }},
    isSessionCurrent(session) { return current.get(session.id) === session; },
  });
  const create = id => { const session = {id}; current.set(id, session); return session; };
  const take = () => { const fns = [...timer.values()]; timer.clear(); return () => { for (const fn of fns) fn(); }; };
  return {router, sends, cancelled, current, create, take, timer};
}
const ask = (id, seq) => ({type:'approval/asked', seq, data:{id,toolName:'test'}});
const decide = (id, seq) => ({type:'approval/decided', seq, data:{id,outcome:'cancelled'}});

test('session disposal revokes due callbacks and ignores later events for that object, not for another Session', async () => {
  const f = fixture(), a = f.create('a'), b = f.create('b');
  await f.router.accept(a, ask('request', 1));
  await f.router.accept(a, ask('other', 2));
  await f.router.accept(b, ask('request', 1));
  const due = f.take();
  f.router.disposeSession(a); f.router.disposeSession(a);
  due();
  await f.router.accept(a, ask('late', 3));
  assert.equal(f.timer.size, 0);
  assert.deepEqual(f.cancelled, ['a']);
  assert.deepEqual(f.sends.map(([,p]) => p.sessionId), ['b']);
  f.router.dispose();
});

test('timer checks Store identity and cannot notify for a replaced Session object', async () => {
  const f = fixture();
  const old = f.create('same');
  await f.router.accept(old, ask('request', 1));
  const next = f.create('same');
  await f.router.accept(next, ask('request', 1));
  f.take()();
  assert.equal(f.sends.length, 1);
  assert.equal(f.router.approvals.has(old), false);
  assert.equal(f.router.approvals.has(next), true);
  f.router.dispose();
});

test('repeated ask/decide, captured timer after decision and once-only delivery', async () => {
  const f = fixture(), a = f.create('a');
  await f.router.accept(a, ask('x', 1));
  await f.router.accept(a, ask('x', 2));
  const due = f.take(); due(); due();
  assert.equal(f.sends.length, 1);
  const signal = f.sends[0][2].signal;
  await f.router.accept(a, decide('x', 3));
  await f.router.accept(a, decide('x', 4));
  await f.router.accept(a, ask('x', 5));
  assert.equal(signal.aborted, true);
  assert.deepEqual(f.cancelled, ['a:approval:x']);
  await f.router.accept(a, ask('y', 6));
  const dueY = f.take();
  await f.router.accept(a, decide('y', 7)); dueY();
  f.router.dispose(); f.router.dispose();
  assert.equal(f.sends.length, 1);
  assert.equal(f.router.approvals.size, 0);
});
