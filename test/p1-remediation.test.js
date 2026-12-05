/**
 * Regression coverage for the three P1 findings of the 2.1.0 release audit.
 *
 * Each test here fails against the pre-remediation code and passes only when the
 * corresponding guarantee holds:
 *   P1-3  runtime-generation fencing + settlement memory for late native ACKs
 *   P1-2  stop/exit must be proven; an instance change is not death evidence
 *   P1-1  IPC root structural checks, single-handle Helper validation, bounded
 *         receipt/event provenance
 */
import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { History } from '../src/history.js';
import { NotificationEngine } from '../src/engine.js';
import { HostLink, stopOwnedProcess, stringifyKv, writeAtomic } from '../src/hostlink.js';
import { assertIpcRoot, findRedirectedComponent } from '../src/ipc-root.js';
import { inspectAndHashHelper, validateHelperArtifact, parseHelperMetadata } from '../src/helper-supervisor.js';

const SHIPPED_HELPER = resolve('bin/dsh-notifier-host.exe');
const HELPER_METADATA = JSON.parse(readFileSync(new URL('../bin/dsh-notifier-host.metadata.json', import.meta.url), 'utf8').replace(/^﻿/, ''));
const SHIPPED_HELPER_SHA = HELPER_METADATA.sha256;

function sandbox(t) {
  const dir = resolve(mkdtempSync(join(tmpdir(), 'notifier-p1-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function engineFixture(t, { startedAt = 0, helperInstance = 'host-a' } = {}) {
  const dir = sandbox(t);
  const history = new History(join(dir, 'history.jsonl'));
  const state = { instance: 'host-a', pid: 42, windowKnown: true, foreground: false, notificationState: 5 };
  let now = 1_000_000;
  const events = [];
  const controls = [];
  const executed = [];
  const host = {
    lastState: state,
    configure() {},
    readState: () => state,
    async ready() { return state; },
    async show(message) { return { shown: true, id: message.id, shownAt: now, instance: state.instance }; },
    control(payload, binding) { controls.push({ payload, binding }); return true; },
    drainEvents: () => events.slice(),
    ackEvent(event) { const index = events.findIndex(item => item._file === event._file); if (index >= 0) events.splice(index, 1); return true; },
    ackReceipt: () => true,
    async dispose() {
      // The native host closes every card when it shuts down; the engine must still be
      // able to record those close facts during its final drain.
      for (const row of history.read()) {
        if (row.deliveryState === 'shown') {
          events.push({ _file: 'closed-' + row.id + '.kv', type: 'closed', id: row.id,
            sessionId: row.sessionId, instance: state.instance, ts: String(now), closeReason: 'shutdown' });
        }
      }
      return { closed: true, instance: state.instance };
    },
  };
  const epoch = { generation: 'generation-test', startedAt, helperInstance };
  const engine = new NotificationEngine({
    getConfig: () => ({}), history, host, epoch,
    clock: () => now, actionClock: () => now,
    onOpenRequested: (row, attempt) => { executed.push({ action: 'open', attempt }); return { ok: true }; },
    persistMute: async () => ({ ok: true }),
    log: () => {},
    shutdownTimeoutMs: 50,
  });
  return {
    engine, history, host, events, controls, executed, epoch,
    now: () => now, advance: ms => { now += ms; },
  };
}

async function deliverShown(fixture, sessionId = 'session-a') {
  const result = await fixture.engine.deliver('chat.completed', { sessionId });
  assert.equal(result.status, 'shown', JSON.stringify(result));
  const row = fixture.history.read().find(item => item.id === result.id);
  assert.ok(row, 'the delivery is recorded');
  return row;
}

function actionEvent(fixture, row, { attemptId, ts, deadline, instance = 'host-a', type = 'open-request' }) {
  return {
    _file: `${attemptId.slice(0, 8)}.kv`, type, id: row.id, sessionId: row.sessionId, instance,
    attemptId, deadline: String(deadline), ts: String(ts),
  };
}

// ---------------------------------------------------------------- P1-3

test('P1-3: an action recorded before this runtime started is refused, not executed', async t => {
  const f = engineFixture(t, { startedAt: 2_000_000 });
  const row = await deliverShown(f);
  const attemptId = 'a'.repeat(32);
  const deadline = f.now() + 6000;
  f.events.push(actionEvent(f, row, { attemptId, ts: f.now(), deadline }));
  await f.engine.drain();
  await delay(5);

  assert.equal(f.executed.length, 0, 'a pre-runtime click must not run in this generation');
  const refusal = f.controls.find(entry => entry.payload.type === 'action-result');
  assert.ok(refusal, 'the card is told to retry instead of silently hanging');
  assert.equal(refusal.payload.ok, 0);
  assert.equal(refusal.payload.reason, 'stale-attempt');
  assert.equal(refusal.payload.attemptId, attemptId);
  assert.equal(refusal.binding.expectedInstance, 'host-a');
  assert.equal(refusal.binding.deadline, deadline);
  assert.equal(f.events.length, 0, 'the refused source request is acknowledged');
});

test('P1-3: a click recorded after the runtime started is still executed once', async t => {
  const f = engineFixture(t, { startedAt: 0 });
  const row = await deliverShown(f);
  const attemptId = 'b'.repeat(32);
  f.events.push(actionEvent(f, row, { attemptId, ts: f.now(), deadline: f.now() + 6000 }));
  await f.engine.drain();
  await delay(5);
  assert.equal(f.executed.length, 1);
  assert.equal(f.executed[0].attempt.attemptId, attemptId);
});

test('P1-3: a late native acknowledgement still records its fact after the worker was retired', async t => {
  const f = engineFixture(t, { startedAt: 0 });
  const row = await deliverShown(f);
  const attemptId = 'c'.repeat(32);
  const deadline = f.now() + 6000;
  const request = actionEvent(f, row, { attemptId, ts: f.now(), deadline });
  f.events.push(request);
  await f.engine.drain();
  await delay(5);
  assert.equal(f.executed.length, 1);
  assert.ok(f.controls.some(entry => entry.payload.type === 'action-result'), 'the result reached the card');

  // The card closes / the target is cancelled before the applied ACK is drained.
  f.engine.actions.cancelCard(row.id, 'host-a');
  assert.equal(f.engine.actions.workers.size, 0, 'the worker is retired');

  f.events.push({
    _file: 'late-applied.kv', type: 'action-applied', id: row.id, sessionId: row.sessionId,
    instance: 'host-a', attemptId, action: 'open', ok: '1', stage: 'navigation-submitted',
    deadline: String(deadline), ts: String(f.now()),
  });
  await f.engine.drain();
  await delay(5);

  const stored = f.history.read().find(item => item.id === row.id);
  assert.equal(stored.clicked, true, 'the applied fact is preserved instead of being dropped');
  assert.equal(stored.clickStage, 'navigation-submitted');
});

test('P1-3: a settled attempt cannot be reopened by a replayed request and is reported unknown', async t => {
  const f = engineFixture(t, { startedAt: 0 });
  const row = await deliverShown(f);
  const attemptId = 'd'.repeat(32);
  const request = actionEvent(f, row, { attemptId, ts: f.now(), deadline: f.now() + 6000 });
  f.events.push({ ...request });
  await f.engine.drain();
  await delay(5);
  assert.equal(f.executed.length, 1);

  f.engine.actions.cancelCard(row.id, 'host-a');
  // Replaying the same journal item after settlement must not execute it again.
  f.events.push({ ...request, _file: 'replay.kv' });
  await f.engine.drain();
  await delay(5);
  assert.equal(f.executed.length, 1, 'a settled attempt is never re-executed');

  const unknown = f.engine.actions.finalize();
  assert.equal(unknown.length, 1);
  assert.equal(unknown[0].attemptId, attemptId);
  assert.equal(unknown[0].action, 'open');
});

test('P1-3: shutdown reports unknown outcomes instead of a false success', async t => {
  const f = engineFixture(t, { startedAt: 0 });
  const row = await deliverShown(f);
  const attemptId = 'e'.repeat(32);
  f.events.push(actionEvent(f, row, { attemptId, ts: f.now(), deadline: f.now() + 6000 }));
  await f.engine.drain();
  await delay(5);

  const outcome = await f.engine.dispose().catch(error => ({ error }));
  if (outcome?.error) assert.fail(`dispose should settle: ${outcome.error.message}`);
  assert.equal(f.engine.unknownActions.length >= 1, true, 'a sent-but-unacknowledged attempt is not claimed as succeeded');
  assert.equal(f.engine.unknownActions.some(item => item.attemptId === attemptId), true);
});

// ---------------------------------------------------------------- P1-2

test('P1-2: a fulfilled managed wait that reports false is not treated as exit', async () => {
  const notExited = { exitCode: null, signal: null, signalCode: null, settled: false, kill() {}, waitForExit: async () => false };
  assert.equal(await stopOwnedProcess(notExited, 50), false, 'a boolean false result means the range still lives');

  const exited = { exitCode: null, signal: null, signalCode: null, settled: false, kill() {}, waitForExit: async () => true };
  assert.equal(await stopOwnedProcess(exited, 50), true);
});

function liveHostLink(t, { pid = 4242, instance = 'inst-1' } = {}) {
  const dir = sandbox(t);
  const exe = join(dir, 'fixture.exe');
  writeFileSync(exe, 'not executed');
  const link = new HostLink({
    root: join(dir, 'ipc'), exe, platform: 'win32', allowUnverifiedTestHelper: true,
    protocolMin: 2, protocolMax: 3, isAlive: () => true, shutdownTimeoutMs: 150,
  });
  link.dirs();
  const writeState = (overrides = {}) => writeAtomic(join(link.root, 'state.kv'), stringifyKv({
    protocol: 3, pid, instance, root: link.root, updatedAt: Date.now(), windowKnown: 1,
    foreground: 0, notificationState: 5, helperVersion: '', imagePath: exe, ...overrides,
  }));
  writeState();
  return { link, dir, exe, writeState };
}

test('P1-2: an unconfirmed Helper exit is reported as unconfirmed, not as closed', async t => {
  const { link } = liveHostLink(t);
  await assert.rejects(link.dispose(), error => error.code === 'HELPER_EXIT_UNCONFIRMED');
  assert.equal(link.lifecycleState().startsWith('exit-unconfirmed'), true, link.lifecycleState());
});

test('P1-2: a different instance publishing state is not death evidence', async t => {
  const { link, writeState } = liveHostLink(t);
  // While disposal waits, another instance publishes state; the original PID stays alive.
  const takeover = setTimeout(() => { try { writeState({ instance: 'inst-2' }); } catch {} }, 40);
  try {
    await assert.rejects(link.dispose(), error => error.code === 'HELPER_EXIT_UNCONFIRMED');
  } finally { clearTimeout(takeover); }
  assert.equal(link.lifecycleState().startsWith('exit-unconfirmed'), true);
});

test('P1-2: an exit request is attempted before any unconfirmed result', async t => {
  const { link } = liveHostLink(t);
  let queued = null;
  const original = link.control.bind(link);
  link.control = (payload, options) => { queued = payload.type; return original(payload, options); };
  await assert.rejects(link.dispose(), error => error.code === 'HELPER_EXIT_UNCONFIRMED');
  assert.equal(queued, 'exit', 'the graceful path is tried first');
});

// ---------------------------------------------------------------- P1-1

test('P1-1: IPC root rejects redirected chains, non-directories and foreign bases', t => {
  const dir = sandbox(t);
  const root = join(dir, 'ipc');
  assert.equal(assertIpcRoot(root, { create: true, allowedBases: [dir] }).status, 'ok');
  assert.throws(() => assertIpcRoot(root, { allowedBases: [join(dir, 'elsewhere')] }), error => error.code === 'IPC_ROOT_OUTSIDE_ALLOWED_BASE');

  const target = join(dir, 'target');
  mkdirSync(target, { recursive: true });
  const junction = join(dir, 'junction');
  symlinkSync(target, junction, 'junction');
  assert.equal(findRedirectedComponent(junction), junction, 'a junction component is detected');
  assert.throws(() => assertIpcRoot(junction, { allowedBases: [dir] }), error => error.code === 'IPC_ROOT_REDIRECTED');
  const redirectedCreate = join(junction, 'new-ipc');
  assert.throws(() => assertIpcRoot(redirectedCreate, { create: true }), error => error.code === 'IPC_ROOT_REDIRECTED');
  assert.equal(existsSync(join(target, 'new-ipc')), false, 'creation must not follow a redirected ancestor before rejecting it');

  const file = join(dir, 'not-a-directory');
  writeFileSync(file, 'x');
  assert.throws(() => assertIpcRoot(file, {}), error => error.code === 'IPC_ROOT_NOT_DIRECTORY');
  assert.equal(assertIpcRoot(join(dir, 'absent'), {}).status, 'absent');
});

test('P1-1: Helper validation hashes and inspects the same opened bytes', () => {
  const artifact = inspectAndHashHelper(SHIPPED_HELPER);
  assert.equal(artifact.sha256, SHIPPED_HELPER_SHA);
  assert.equal(artifact.size, HELPER_METADATA.size);
  assert.equal(artifact.pe.architecture, 'anycpu');
  assert.equal(artifact.pe.ilOnly, true);
  assert.equal(artifact.pe.required32, false);
});

test('P1-1: Helper validation fails closed on a missing or substituted file', t => {
  const dir = sandbox(t);
  const meta = parseHelperMetadata({
    schemaVersion: 1, pluginVersion: '2.1.0', helperVersion: '2.1.0', protocol: { min: 3, max: 3 },
    platform: 'win32', architecture: 'anycpu', executable: 'dsh-notifier-host.exe',
    sha256: SHIPPED_HELPER_SHA, size: 54784,
  });
  assert.equal(validateHelperArtifact(join(dir, 'missing.exe'), meta).code, 'HELPER_MISSING');
  const substituted = join(dir, 'dsh-notifier-host.exe');
  writeFileSync(substituted, 'not the helper');
  const result = validateHelperArtifact(substituted, meta);
  assert.equal(result.ok, false);
  assert.notEqual(result.code, 'HELPER_MISSING');
});

test('P1-1: a leftover receipt is evidence only for the attested instance and pid', async t => {
  const { link, exe } = liveHostLink(t);
  link.lastState = { instance: 'inst-1', pid: 4242, imagePath: exe };
  const receipt = (overrides = {}) => writeAtomic(join(link.root, 'receipts', 'notice-1.kv'), stringifyKv({
    type: 'shown', id: 'notice-1', instance: 'inst-1', pid: 4242, shownAt: Date.now(), reason: '', ...overrides,
  }));

  receipt();
  const recovered = link.recoverReceipt({ id: 'notice-1', hostInstance: 'inst-1' });
  assert.ok(recovered, 'the attested pid may recover paint');
  assert.equal(recovered.pid, 4242);

  receipt({ pid: 9999 });
  assert.equal(link.recoverReceipt({ id: 'notice-1', hostInstance: 'inst-1' }), null, 'a foreign pid is not paint evidence');

  receipt();
  assert.equal(link.recoverReceipt({ id: 'notice-1', hostInstance: 'inst-other' }), null, 'an unknown instance is not paint evidence');
});

test('P1-1: events from another instance are skipped and preserved, not trusted or deleted', async t => {
  const { link, exe } = liveHostLink(t);
  link.lastState = { instance: 'inst-1', pid: 4242, imagePath: exe };
  const event = (name, instance) => writeAtomic(join(link.root, 'events', name), stringifyKv({
    instance, type: 'shown', id: 'notice-1', sessionId: 'session-a', taskId: '', ts: Date.now(),
  }));
  event('1-own.kv', 'inst-1');
  event('2-foreign.kv', 'inst-other');

  const drained = link.drainEvents();
  assert.deepEqual(drained.map(item => item._file), ['1-own.kv']);
  assert.equal(existsSync(join(link.root, 'events', '2-foreign.kv')), true, 'foreign evidence is retained for inspection');
});
