import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as immediate } from 'node:timers/promises';
import { ActionJournal } from '../src/action-journal.js';
import { NotificationEngine } from '../src/engine.js';

const event = (attemptId = 'a'.repeat(32), id = 'card') => ({
  instance: 'host', attemptId, id, deadline: 2_000,
});

function rootFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'g5-journal-boundary-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function actionHistory() {
  const row = { schemaVersion: 2, id: 'card', sessionId: 'session', deliveryState: 'shown', shown: true, hostInstance: 'host' };
  return {
    row,
    limit: 200,
    lookup(id) { return id === row.id ? { status: 'ok', record: row } : { status: 'absent' }; },
    read() { return [row]; },
    markById(id, patch) { if (id !== row.id) return false; Object.assign(row, patch); return true; },
  };
}

function actionHost(events) {
  const controls = [];
  return {
    controls,
    lastState: { instance: 'host' },
    dispose: async () => ({ closed: true, instance: 'host' }),
    drainEvents() { return events.slice(); },
    ackEvent(event) { const i = events.indexOf(event); if (i >= 0) events.splice(i, 1); return true; },
    control(payload, binding) { controls.push({ payload, binding }); return true; },
  };
}

function makeEngine({ journal, events, history, onOpenRequested, epoch = { generation: 'g', startedAt: 0, helperInstance: 'host' } }) {
  return new NotificationEngine({
    getConfig: () => ({}), history, host: actionHost(events), actionJournal: journal, epoch,
    onOpenRequested, log: () => {}, actionClock: () => Date.now(),
  });
}

test('expired and stale claim tokens cannot advance result or applied state', t => {
  let now = 1_000;
  const journal = new ActionJournal(rootFixture(t), { clock: () => now });
  const prepared = journal.reserve({ ...event('b'.repeat(32)), deadline: 2_000 }, { generation: 'g', action: 'open' }).record;
  const claim = journal.claim(prepared.key, { owner: 'owner-a', action: 'open', deadline: 2_000 });
  assert.equal(claim.ok, true);
  assert.equal(journal.markStarted(prepared.key, claim.token), true);
  assert.equal(journal.markResult(prepared.key, { ok: true, stage: 'navigation-submitted' }, 'wrong-token'), false);
  now = 2_000;
  assert.equal(journal.markResult(prepared.key, { ok: true, stage: 'navigation-submitted' }, claim.token), false);

  now = 1_000;
  const ready = journal.reserve({ ...event('c'.repeat(32)), id: 'card-b', deadline: 2_000 }, { generation: 'g', action: 'open' }).record;
  const readyClaim = journal.claim(ready.key, { owner: 'owner-b', action: 'open', deadline: 2_000 });
  assert.equal(journal.markStarted(ready.key, readyClaim.token), true);
  assert.equal(journal.markResult(ready.key, { ok: true, stage: 'navigation-submitted' }, readyClaim.token), true);
  now = 2_000;
  assert.equal(journal.markApplied(ready.key, 1_999, { ok: true, stage: 'navigation-submitted' }, readyClaim.token), false);
  assert.equal(journal.read(ready.key).state, 'result-ready');
});

test('PORTABLE: two real Engine drain entries sharing a journal execute a claimed action once', async t => {
  const journal = new ActionJournal(rootFixture(t));
  const historyA = actionHistory();
  const historyB = actionHistory();
  const eventsA = [{ type: 'open-request', id: 'card', sessionId: 'session', instance: 'host', attemptId: 'd'.repeat(32), deadline: String(Date.now() + 5_000), ts: String(Date.now()), _file: 'a.kv' }];
  const eventsB = [{ ...eventsA[0], _file: 'b.kv' }];
  let effects = 0;
  const onOpenRequested = async () => { effects++; return { ok: true }; };
  const a = makeEngine({ journal, events: eventsA, history: historyA, onOpenRequested });
  const b = makeEngine({ journal, events: eventsB, history: historyB, onOpenRequested });
  await Promise.all([a.drain(), b.drain()]);
  await immediate();
  assert.equal(effects, 1);
  await Promise.all([a.drain(), b.drain()]);
  assert.equal(effects, 1, 'replayed request remains fenced after the first claim');
  a.actions.dispose();
  b.actions.dispose();
});

test('PORTABLE: Engine marks side effect unknown when result persistence fails and never redoes it', async t => {
  const journal = new ActionJournal(rootFixture(t));
  const originalMarkResult = journal.markResult.bind(journal);
  journal.markResult = () => false;
  const history = actionHistory();
  const request = { type: 'open-request', id: 'card', sessionId: 'session', instance: 'host', attemptId: 'e'.repeat(32), deadline: String(Date.now() + 5_000), ts: String(Date.now()), _file: 'result-fail.kv' };
  const events = [request];
  let effects = 0;
  const engine = makeEngine({ journal, events, history, onOpenRequested: async () => { effects++; return { ok: true }; } });
  await engine.drain();
  await immediate();
  assert.equal(effects, 1);
  const key = journal.keyFor(request);
  assert.equal(journal.read(key).state, 'unknown');
  journal.markResult = originalMarkResult;
  events.push({ ...request, _file: 'result-fail-replay.kv' });
  await engine.drain();
  await immediate();
  assert.equal(effects, 1, 'unknown result is refused instead of automatically retried');
  engine.actions.dispose();
});

test('PORTABLE: Engine marks side effect unknown when applied persistence fails', async t => {
  const journal = new ActionJournal(rootFixture(t));
  const originalMarkApplied = journal.markApplied.bind(journal);
  journal.markApplied = () => false;
  const history = actionHistory();
  const request = { type: 'open-request', id: 'card', sessionId: 'session', instance: 'host', attemptId: 'f'.repeat(32), deadline: String(Date.now() + 5_000), ts: String(Date.now()), _file: 'applied-fail.kv' };
  const events = [request];
  let effects = 0;
  const engine = makeEngine({ journal, events, history, onOpenRequested: async () => { effects++; return { ok: true }; } });
  await engine.drain();
  await immediate();
  const key = journal.keyFor(request);
  const ready = journal.read(key);
  assert.equal(ready.state, 'result-ready');
  events.push({ type: 'action-applied', id: 'card', sessionId: 'session', instance: 'host', attemptId: request.attemptId, action: 'open', ok: '1', stage: 'navigation-submitted', deadline: request.deadline, ts: String(Date.now()), _file: 'applied-fail-ack.kv' });
  await engine.drain();
  assert.equal(effects, 1);
  assert.equal(journal.read(key).state, 'unknown');
  journal.markApplied = originalMarkApplied;
  events.push({ ...request, _file: 'applied-fail-replay.kv' });
  await engine.drain();
  await immediate();
  assert.equal(effects, 1, 'applied persistence uncertainty never re-executes the effect');
  engine.actions.dispose();
});
