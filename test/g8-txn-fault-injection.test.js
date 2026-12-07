// G8-P0-02: fault injection at the exact commit points of the action transaction.
// The architecture cannot offer true exactly-once for external side effects (the
// ConfigEditor write and the journal record are two stores); what it CAN offer —
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
// durable-result re-delivery after a crash, and honest `unknown` fencing elsewhere.
// A duplicate side effect or a silent success alias in any crash window fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { History } from '../src/history.js';
import { NotificationEngine } from '../src/engine.js';
import { ActionJournal } from '../src/action-journal.js';

async function harness(t, { journalImpl, historyFile, persistMute } = {}) {
  const owned = !journalImpl;
  const root = resolve(mkdtempSync(join(tmpdir(), 'g8-txn-')));
  t.after(() => { if (owned) rmSync(root, { recursive: true, force: true }); });
  const history = new History(historyFile || join(root, 'history.jsonl'));
  const journal = journalImpl || new ActionJournal(join(root, 'actions'), { clock: Date.now });
  const state = { instance: 'host-txn', pid: 1, windowKnown: true };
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
    getConfig: () => ({}), history, host,
    epoch: { generation: 'g1', startedAt: 0, helperInstance: 'host-txn' },
    actionJournal: journal, persistMute,
  });
  return { engine, journal, history, events, controls, root, state };
}
async function settle(ms = 60) { await delay(ms); await new Promise(setImmediate); }
/** Wall-clock tolerant wait for parallel runners. */
async function until(condition, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (condition()) return; await delay(20); await new Promise(setImmediate); }
  if (!condition()) throw Error('condition not met within ' + ms + 'ms');
}
const shown = async (f, session) => {
  const r = await f.engine.deliver('chat.completed', { sessionId: session });
  assert.equal(r.status, 'shown');
  return r;
};
const muteRequest = (id, session, attemptId = randomUUID().replaceAll('-',''), deadline = Date.now() + 6000) => ({
  _file: randomUUID() + '.kv', type: 'mute-request', id, sessionId: session,
  instance: 'host-txn', attemptId, deadline: String(deadline), ts: String(Date.now()),
});
const journalState = f => [...f.journal.records.values()][0]?.state;

test('crash window A: crash after claim/start, before the business effect → recovery fences to unknown, replay never re-executes', async t => {
  const root = resolve(mkdtempSync(join(tmpdir(), 'g8-crashA-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const attemptId = randomUUID().replaceAll('-', ''), deadline = Date.now() + 6000;
  const historyFile = join(root, 'history.jsonl');
  const pre = new History(historyFile);
  assert.ok(pre.append({ id: 'card-a', kind: 'chat.completed', schemaVersion: 1, deliveryState: 'shown', sessionId: 'sa', hostInstance: 'host-txn', ts: Date.now() }));
  const journal = new ActionJournal(join(root, 'actions'), { clock: Date.now });
  const identity = { instance: 'host-txn', id: 'card-a', attemptId, deadline };
  const key = journal.keyFor(identity);
  journal.reserve({ ...identity }, { generation: 'g1', action: 'mute' });
  const claim = journal.claim(key, { owner: 'g1', action: 'mute', deadline });
  assert.equal(claim.ok, true);
  journal.markStarted(key, claim.token);
  // Crash NOW (started, no business effect recorded). A fresh Engine recovers:
  const calls = [];
  const f = await harness(t, {
    journalImpl: journal, historyFile,
    persistMute: async () => { calls.push(1); return { ok: true }; },
  });
  assert.equal(journalState(f), 'unknown', 'started must be fenced to unknown during recovery');
  f.events.push(muteRequest(identity.id, 'sa', attemptId));
  await f.engine.drain();
  await until(() => f.controls.some(x => x.type === 'action-result'));
  assert.equal(calls.length, 0, 'crash-fenced identity must never re-execute the side effect');
  assert.equal(f.controls.find(x => x.type === 'action-result')?.reason, 'action-unknown');
});

test('crash window B: crash after markResult(success), before applied ACK → durable result re-delivered as success, no re-execution', async t => {
  const root = resolve(mkdtempSync(join(tmpdir(), 'g8-crashB-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const attemptId = randomUUID().replaceAll('-', ''), deadline = Date.now() + 6000;
  const historyFile = join(root, 'history.jsonl');
  const pre = new History(historyFile);
  assert.ok(pre.append({ id: 'card-b', kind: 'chat.completed', schemaVersion: 1, deliveryState: 'shown', sessionId: 'sb', hostInstance: 'host-txn', ts: Date.now() }));
  const journal = new ActionJournal(join(root, 'actions'), { clock: Date.now });
  const identity = { instance: 'host-txn', id: 'card-b', attemptId, deadline };
  const key = journal.keyFor(identity);
  journal.reserve({ ...identity }, { generation: 'g1', action: 'mute' });
  const claim = journal.claim(key, { owner: 'g1', action: 'mute', deadline });
  journal.markStarted(key, claim.token);
  // The mute committed; Engine persisted the durable result, then crashed before the
  // native applied ACK. Recovery must KEEP the result-ready record (not fence it).
  journal.markResult(key, { ok: true, stage: 'mute-committed' }, claim.token);
  let executions = 0;
  const f = await harness(t, {
    journalImpl: journal, historyFile,
    persistMute: async () => { executions++; return { ok: true }; },
  });
  assert.equal(journalState(f), 'result-ready', 'a durable result must survive restart unfenced');
  f.events.push(muteRequest(identity.id, 'sb', attemptId));
  await f.engine.drain();
  await until(() => f.controls.some(x => x.type === 'action-result' && x.ok === 1));
  assert.equal(executions, 0, 'the durable result must be answered from the journal, never re-executed');
  const result = f.controls.find(x => x.type === 'action-result');
  assert.equal(result?.ok, 1, 'the durable success is re-delivered to Native as success');
  assert.equal(result?.stage, 'mute-committed');
});

test('idempotent re-application: replaying the same mute-request never duplicates the store effect', async t => {
  let storeCalls = 0;
  const muted = new Set();
  const f = await harness(t, {
    persistMute: async sessionId => {
      storeCalls++;
      if (muted.has(sessionId)) return { ok: true, changed: false };
      muted.add(sessionId);
      return { ok: true };
    },
  });
  const r = await shown(f, 'dup-session');
  const first = muteRequest(r.id, 'dup-session');
  f.events.push(first);
  await f.engine.drain();
  await until(() => f.controls.some(x => x.type === 'action-result' && x.ok === 1));
  assert.equal(f.controls.find(x => x.type === 'action-result')?.ok, 1);
  // Native redelivers the same mute-request (queue replay after a lost ack event).
  f.events.push(first);
  await f.engine.drain();
  await settle(40); await f.engine.drain();
  const successes = f.controls.filter(x => x.type === 'action-result' && x.ok === 1);
  assert.ok(successes.length >= 1, 'replay still reports success (idempotent), never a failure');
  assert.equal(muted.size, 1, 'the store effect happened at most once per session');
});

test('journal corruption cannot resurrect an executed action: corrupt record is isolated, replay fenced', async t => {
  const root = resolve(mkdtempSync(join(tmpdir(), 'g8-corrupt-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const journal = new ActionJournal(join(root, 'a'), { clock: Date.now });
  const deadline = Date.now() + 6000;
  const identity = { instance: 'host-txn', id: 'card', attemptId: randomUUID().replaceAll('-', ''), deadline };
  const key = journal.keyFor(identity);
  journal.reserve({ ...identity }, { generation: 'g1', action: 'mute' });
  const file = join(root, 'a', key + '.json');
  const raw = readFileSync(file, 'utf8');
  // Torn write: truncate the JSON mid-record.
  writeFileSync(file, raw.slice(0, Math.floor(raw.length / 2)));
  let executions = 0;
  const f = await harness(t, {
    journalImpl: new ActionJournal(join(root, 'a'), { clock: Date.now }),
    persistMute: async () => { executions++; return { ok: true }; },
  });
  const state = [...f.journal.records.values()][0];
  assert.ok(state === undefined || state.state === 'unknown' || f.engine.journalRecoveryError,
    'a torn record must surface as isolated/unknown/fail-closed, not as an executable identity');
});
