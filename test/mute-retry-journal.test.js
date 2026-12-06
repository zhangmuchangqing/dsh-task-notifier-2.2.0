// G-remediation T01: production Engine + ActionJournal must honor the documented
// bounded Mute retry (initial call + at most two retries at 200/400 ms) without
// re-executing committed effects or losing the original failure reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { History } from '../src/history.js';
import { NotificationEngine } from '../src/engine.js';
import { ActionJournal } from '../src/action-journal.js';

function fixture(t, { persistMute, muteDelays = [15, 15], journalRoot, historyFile, epoch } = {}) {
  const owned = !journalRoot;
  const root = resolve(mkdtempSync(join(tmpdir(), 'notifier-mute-retry-')));
  t.after(() => { if (owned) rmSync(root, { recursive: true, force: true }); });
  const history = new History(historyFile || join(root, 'history.jsonl'));
  const journal = new ActionJournal(journalRoot || join(root, 'actions'), { clock: Date.now });
  const state = { instance: 'host-a', pid: 1, windowKnown: true, foreground: false, notificationState: 5 };
  const events = [], controls = [];
  const host = {
    lastState: state, configure() {}, readState: () => state, ready: async () => state,
    show: async m => ({ shown: true, id: m.id, instance: state.instance, shownAt: Date.now() }),
    control: m => (controls.push(m), true),
    drainEvents: () => events.slice(),
    ackEvent: e => { const i = events.indexOf(e); if (i >= 0) events.splice(i, 1); return true; },
    ackReceipt: () => true, dispose: async () => {},
  };
  const engine = new NotificationEngine({
    getConfig: () => ({}), history, host, epoch: epoch || { generation: 'g', startedAt: 0, helperInstance: 'host-a' },
    actionJournal: journal, persistMute, muteDelays,
  });
  return { engine, history, journal, events, controls, state, root };
}
async function shown(f, session) {
  const r = await f.engine.deliver('chat.completed', { sessionId: session });
  assert.equal(r.status, 'shown'); return r;
}
function requestEvent(r, session = 'session', { attemptId = randomUUID().replaceAll('-', ''), deadline = Date.now() + 6000, ts = Date.now() } = {}) {
  return { _file: randomUUID() + '.kv', type: 'mute-request', id: r.id, sessionId: session, instance: 'host-a', attemptId, deadline: String(deadline), ts: String(ts) };
}
async function settle(ms = 60) { await delay(ms); await new Promise(setImmediate); }
/** Wall-clock tolerant wait: parallel test runners can delay small timers. */
async function until(condition, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (condition()) return; await delay(20); await new Promise(setImmediate); }
  if (!condition()) throw Error('condition not met within ' + ms + 'ms');
}
const journalState = f => [...f.journal.records.values()][0]?.state;

test('a retryable Mute failure re-enters the writer and commits on the second call', async t => {
  const calls = [];
  const f = fixture(t, { persistMute: async (_s, a) => {
    calls.push(a.attemptId);
    return calls.length === 1 ? { ok: false, retryable: true, reason: 'retryable' } : { ok: true };
  } });
  const r = await shown(f, 'retry-once');
  const e = requestEvent(r, 'retry-once');
  f.events.push(e);
  await f.engine.drain();
  await settle(80); await f.engine.drain();
  assert.deepEqual([...new Set(calls)], [e.attemptId], 'the bounded retry reuses the same attempt identity');
  assert.equal(calls.length, 2);
  const result = f.controls.find(x => x.type === 'action-result');
  assert.equal(result?.ok, 1, 'the committed retry is reported as success');
  assert.equal(result?.stage, 'mute-committed');
  f.events.push({ ...e, _file: 'applied.kv', type: 'action-applied', action: 'mute', ok: '1', stage: 'mute-committed', ts: String(Date.now()) });
  await f.engine.drain();
  assert.equal(journalState(f), 'applied');
  assert.equal(f.history.read()[0].muted, true);
});

test('two consecutive retryable failures still reach a third committing call', async t => {
  const calls = [];
  const f = fixture(t, { persistMute: async () => {
    calls.push(1);
    return calls.length < 3 ? { ok: false, retryable: true, reason: 'retryable' } : { ok: true };
  } });
  const r = await shown(f, 'retry-twice');
  f.events.push(requestEvent(r, 'retry-twice'));
  await f.engine.drain();
  await until(() => calls.length === 3);
  await f.engine.drain();
  assert.equal(calls.length, 3);
  assert.equal(f.controls.find(x => x.type === 'action-result')?.ok, 1);
});

test('exhausted retries report the original reason once, never re-execute, and the ack fences the record', async t => {
  const calls = [];
  const f = fixture(t, { persistMute: async () => { calls.push(1); return { ok: false, retryable: true, reason: 'retryable' }; } });
  const r = await shown(f, 'exhausted');
  const e = requestEvent(r, 'exhausted');
  f.events.push(e);
  await f.engine.drain();
  await until(() => calls.length === 3);
  await f.engine.drain();
  assert.equal(calls.length, 3, 'initial call plus the two bounded retries');
  const failures = f.controls.filter(x => x.type === 'action-result' && x.ok === 0);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].reason, 'retryable', 'the original temporary reason must survive');
  f.events.push({ ...e, _file: 'applied.kv', type: 'action-applied', action: 'mute', ok: '0', stage: '', ts: String(Date.now()) });
  await f.engine.drain();
  assert.equal(journalState(f), 'refused');
  await f.engine.drain();
  assert.equal(calls.length, 3, 'the terminal ack must not resurrect the worker');
});

test('a permanent failure keeps single execution and a durable result even with a journal', async t => {
  const calls = [];
  const f = fixture(t, { persistMute: async () => { calls.push(1); return { ok: false, reason: 'read-only' }; } });
  const r = await shown(f, 'permanent');
  f.events.push(requestEvent(r, 'permanent'));
  await f.engine.drain(); await settle(40); await f.engine.drain();
  assert.equal(calls.length, 1);
  assert.equal(journalState(f), 'result-ready');
  assert.equal(f.controls.find(x => x.type === 'action-result')?.reason, 'read-only');
});

test('an expired deadline stops the retry instead of executing past the attempt window', async t => {
  const calls = [];
  // Deterministic by construction: the first retry delay (400 ms) can never fit inside
  // the 300 ms attempt window, so no wall-clock race can produce a second execution.
  const f = fixture(t, { muteDelays: [400, 400], persistMute: async () => { calls.push(1); return { ok: false, retryable: true, reason: 'retryable' }; } });
  const r = await shown(f, 'deadline');
  const e = requestEvent(r, 'deadline', { deadline: Date.now() + 300 });
  f.events.push(e);
  await f.engine.drain();
  await settle(500); await f.engine.drain();
  assert.equal(calls.length, 1, 'the second execution must not run after the deadline');
  assert.ok(!f.controls.some(x => x.type === 'action-result' && x.ok === 1));
});

test('a crash mid-execution fences the record as unknown and never re-executes after recovery', async t => {
  const root = resolve(mkdtempSync(join(tmpdir(), 'notifier-mute-recover-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const journal = new ActionJournal(join(root, 'actions'), { clock: Date.now });
  const attemptId = 'a'.repeat(32), deadline = Date.now() + 6000;
  // Pre-crash world: a shown v1 history row and a journal record mid-execution.
  const history = new History(join(root, 'history.jsonl'));
  assert.ok(history.append({ id: 'card', kind: 'chat.completed', schemaVersion: 1, deliveryState: 'shown', sessionId: 'recovered', hostInstance: 'host-a', ts: Date.now() }));
  const key = journal.keyFor({ instance: 'host-a', id: 'card', attemptId, deadline });
  journal.reserve({ instance: 'host-a', id: 'card', attemptId, deadline }, { generation: 'old', action: 'mute' });
  const claim = journal.claim(key, { owner: 'old-runtime', action: 'mute', deadline });
  assert.equal(claim.ok, true);
  journal.markStarted(key, claim.token);
  // Simulated crash: a fresh Engine recovers the same journal root.
  const calls = [];
  const f = fixture(t, { journalRoot: join(root, 'actions'), historyFile: join(root, 'history.jsonl'), persistMute: async () => { calls.push(1); return { ok: true }; },
    epoch: { generation: 'new', startedAt: Date.now(), helperInstance: 'host-a' } });
  assert.equal(journalState(f), 'unknown');
  const e = requestEvent({ id: 'card' }, 'recovered', { attemptId });
  f.events.push(e);
  await f.engine.drain(); await settle(40); await f.engine.drain();
  assert.equal(calls.length, 0, 'an unknown identity must never re-execute');
  assert.equal(f.controls.find(x => x.type === 'action-result')?.reason, 'action-unknown');
});

test('journal claim/release/refused primitives enforce ownership and are idempotent where required', async t => {
  const root = resolve(mkdtempSync(join(tmpdir(), 'notifier-journal-unit-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const clock = { now: 5000 };
  const journal = new ActionJournal(join(root, 'actions'), { clock: () => clock.now });
  const identity = { instance: 'i', id: 'c', attemptId: 'b'.repeat(32), deadline: 9000 };
  const first = journal.reserve({ ...identity, deadline: 9000 }, { generation: 'g', action: 'mute' });
  assert.equal(first.created, true);
  const again = journal.reserve({ ...identity, deadline: 9000 }, { generation: 'g', action: 'mute' });
  assert.equal(again.created, false, 'reserve must return the existing record, not create a second');
  const key = journal.keyFor(identity);
  const owner = journal.claim(key, { owner: 'a', action: 'mute', deadline: 9000 });
  const rival = journal.claim(key, { owner: 'b', action: 'mute', deadline: 9000 });
  assert.equal(owner.ok, true); assert.equal(rival.ok, false, 'a second concurrent claim must be refused');
  journal.markStarted(key, owner.token);
  assert.equal(journal.release(key, 'not-the-token'), false, 'release requires the claim token');
  clock.now = 9500;
  assert.equal(journal.release(key, owner.token), false, 'release must not outlive the deadline');
  clock.now = 5000;
  assert.equal(journal.release(key, owner.token), true);
  assert.equal([...journal.records.values()][0].state, 'prepared');
  const reclaimed = journal.claim(key, { owner: 'a2', action: 'mute', deadline: 9000 });
  assert.equal(reclaimed.ok, true, 'a released record is executable again');
  journal.markStarted(key, reclaimed.token);
  assert.equal(journal.markRefused(key, { ok: false, reason: 'retryable' }), false, 'refusal cannot bypass an in-flight claim');
  journal.markResult(key, { ok: true }, reclaimed.token);
  assert.equal(journal.markRefused(key, { ok: true }), false, 'refusal cannot override a durable result');
  journal.markUnknown(key, 'test', reclaimed.token);
  assert.equal(journal.markRefused(key, { ok: false }), false, 'refusal cannot override an unknown fence');
});


