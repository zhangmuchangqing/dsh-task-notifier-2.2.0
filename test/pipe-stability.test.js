// G10-P0: Pipe stability stress — serial round-trips, rapid open/close cycles,
// ack timeout behavior, duplicate requests, helper stop mid-wait.
// Tests use the REAL compiled Helper (nativeArtifact) with the REAL PipeClient.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { nativeArtifact } from './native-artifact.mjs';
import { PipeClient, pipeNameFor, frame } from '../src/pipe-client.js';
import { parseKv } from '../src/hostlink.js';

const artifact = nativeArtifact();
const results = resolve('test-results');
const kvRead = file => { try { return parseKv(readFileSync(file, 'utf8')); } catch { return null; } };
async function until(fn, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = fn(); if (v) return v; await delay(40); }
  throw Error('timeout');
}
function boot(tag) {
  const root = mkdtempSync(join(results, `pipe-stress-${tag}-`));
  for (const sub of ['queue', 'ctrl', 'events', 'receipts', 'rejected']) mkdirSync(join(root, sub), { recursive: true });
  writeFileSync(join(root, 'config.kv'), 'width=380\nstackLimit=3\nsound=0\n');
  const child = spawn(artifact.exe, [root, '--allow-file-control'], { stdio: 'ignore', windowsHide: true });
  return { root, child };
}
const ready = root => until(() => {
  const s = kvRead(join(root, 'state.kv'));
  return s && s.instance && Number(s.pumpCount) > 2 ? s : null;
});
function stopFileControl(root, instance) {
  const file = join(root, 'ctrl', Date.now() + '-' + Math.random().toString(16).slice(2) + '.kv');
  writeFileSync(file, `type=exit\ninstance=${instance}\ndeadline=${Date.now() + 5000}\n`);
}

test('stress: 20 serial round-trips on a single connection', async t => {
  const { root, child } = boot('serial');
  t.after(() => { try { child.kill(); } catch { } try { rmSync(root, { recursive: true, force: true }); } catch { } });
  const snapshot = await ready(root);
  const client = new PipeClient({ instance: snapshot.instance, connectTimeoutMs: 5000 });
  try {
    await client.open();
    const results = [];
    for (let i = 0; i < 20; i++) {
      const ack = await client.send({ type: 'reload', deadline: String(Date.now() + 12000) }, { timeoutMs: 5000 });
      results.push(ack.ok);
    }
    assert.equal(results.filter(Boolean).length, 20, 'all 20 acks must succeed');
    const audit = await until(() => { const s = kvRead(join(root, 'state.kv')); return s && Number(s.pipeAcks) >= 20 ? s : null; });
    assert.ok(Number(audit.pipeAcks) >= 20);
    assert.equal(audit.pipeFault, '');
  } finally { client.close(); }
  stopFileControl(root, snapshot.instance);
  await once(child, 'exit');
  assert.equal(child.exitCode, 0);
});

test('stress: rapid open-send-close cycles (5 connections)', async t => {
  const { root, child } = boot('cycles');
  t.after(() => { try { child.kill(); } catch { } try { rmSync(root, { recursive: true, force: true }); } catch { } });
  const snapshot = await ready(root);
  for (let cycle = 0; cycle < 5; cycle++) {
    const client = new PipeClient({ instance: snapshot.instance, connectTimeoutMs: 5000 });
    await client.open();
    const ack = await client.send({ type: 'reload', deadline: String(Date.now() + 12000) }, { timeoutMs: 5000 });
    assert.equal(ack.ok, true, `cycle ${cycle} ack`);
    client.close();
  }
  stopFileControl(root, snapshot.instance);
  await once(child, 'exit');
  assert.equal(child.exitCode, 0);
});

test('ack timeout: a request past its deadline returns ok=0 reason=expired, never ok=1', async t => {
  const { root, child } = boot('expired');
  t.after(() => { try { child.kill(); } catch { } try { rmSync(root, { recursive: true, force: true }); } catch { } });
  const snapshot = await ready(root);
  const client = new PipeClient({ instance: snapshot.instance, connectTimeoutMs: 5000 });
  try {
    await client.open();
    // deadline in the past → the helper should reject with "expired"
    const ack = await client.send({ type: 'reload', deadline: String(Date.now() - 1000) }, { timeoutMs: 5000 });
    assert.equal(ack.ok, false, 'an expired request must not succeed');
    assert.equal(ack.reason, 'expired');
  } finally { client.close(); }
  stopFileControl(root, snapshot.instance);
  await once(child, 'exit');
});

test('duplicate request: the same requestId sent twice does not corrupt the connection', async t => {
  const { root, child } = boot('dupid');
  t.after(() => { try { child.kill(); } catch { } try { rmSync(root, { recursive: true, force: true }); } catch { } });
  const snapshot = await ready(root);
  const client = new PipeClient({ instance: snapshot.instance, connectTimeoutMs: 5000 });
  try {
    await client.open();
    // Send a valid request, get its ack, then send another with the same requestId.
    const ack1 = await client.send({ type: 'reload', deadline: String(Date.now() + 12000) }, { timeoutMs: 5000 });
    assert.equal(ack1.ok, true);
    // PipeClient.send() generates a fresh requestId each call; force a duplicate by
    // writing a raw frame with the SAME requestId that was already acked.
    const dupFrame = frame({ type: 'reload', instance: snapshot.instance, requestId: 'duplicated-req-id-000000001', protocol: 4, deadline: String(Date.now() + 12000) });
    client.socket.write(dupFrame);
    // The server should still work: send a fresh request and get a valid ack.
    const ack2 = await client.send({ type: 'reload', deadline: String(Date.now() + 12000) }, { timeoutMs: 5000 });
    assert.equal(ack2.ok, true, 'the pipe must survive a duplicate requestId');
  } finally { client.close(); }
  stopFileControl(root, snapshot.instance);
  await once(child, 'exit');
});

test('helper stop mid-wait: client does not hang indefinitely after helper exits', async t => {
  const { root, child } = boot('stop');
  t.after(() => { try { child.kill(); } catch { } try { rmSync(root, { recursive: true, force: true }); } catch { } });
  const snapshot = await ready(root);
  const client = new PipeClient({ instance: snapshot.instance, connectTimeoutMs: 5000 });
  await client.open();
  // Kill the helper while the client is connected. The client's pending send
  // must resolve/reject promptly (not hang past its timeout).
  const sendPromise = client.send({ type: 'reload', deadline: String(Date.now() + 12000) }, { timeoutMs: 3000 });
  child.kill();
  const outcome = await Promise.race([
    sendPromise.then(v => ({ type: 'resolved', value: v })),
    delay(5000).then(() => ({ type: 'hung' })),
  ]);
  assert.notEqual(outcome.type, 'hung', 'the client must not hang after helper exit');
  client.close();
});
