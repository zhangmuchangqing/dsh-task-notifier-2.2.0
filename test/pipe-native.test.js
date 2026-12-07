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

// The ack round-trip is a known open defect (G7-PROTOCOL-V4 §5): the server applies
// the mutation but its reply write fails with ERROR_NO_DATA, so the client times out.
// That case is skipped explicitly rather than silently weakened; see the skip reason.
const artifact = nativeArtifact();
const results = resolve('test-results');

const kvRead = file => { try { return parseKv(readFileSync(file, 'utf8')); } catch { return null; } };
async function until(fn, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = fn(); if (v) return v; await delay(40); }
  throw Error('timeout');
}
function boot(tag) {
  const root = mkdtempSync(join(results, `pipe-native-${tag}-`));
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

test('the server authenticates a same-user child process and publishes its pipe', async t => {
  const { root, child } = boot('auth');
  t.after(() => { try { child.kill(); } catch { } try { rmSync(root, { recursive: true, force: true }); } catch { } });
  const snapshot = await ready(root);
  assert.equal(Number(snapshot.protocol), 4, 'Native Helper must speak protocol 4');
  assert.equal(snapshot.pipeName, pipeNameFor(snapshot.instance));
  assert.equal(Number(snapshot.pipeConnects), 0, 'no connection before the client opens');

  const client = new PipeClient({ instance: snapshot.instance, connectTimeoutMs: 5000 });
  try {
    await client.open();
    assert.equal(client.authed, true, 'a same-user descendant must pass SID + ancestry checks');
    const audit = await until(() => { const s = kvRead(join(root, 'state.kv')); return s && Number(s.pipeConnects) > 0 ? s : null; });
    assert.equal(Number(audit.pipeRejected), 0, 'the legitimate client must not be rejected');
  } finally { client.close(); }
  stopFileControl(root, snapshot.instance);
  await once(child, 'exit');
  assert.equal(child.exitCode, 0);
  assert.equal(existsSync(join(root, 'state.kv')), false);
});

test('a frame addressed to another instance is refused and recorded', async t => {
  const { root, child } = boot('forge');
  t.after(() => { try { child.kill(); } catch { } try { rmSync(root, { recursive: true, force: true }); } catch { } });
  const snapshot = await ready(root);
  const client = new PipeClient({ instance: snapshot.instance, connectTimeoutMs: 5000 });
  try {
    await client.open();
    // PipeClient pins its own instance, so a forged frame has to bypass that helper and
    // be written straight to the socket — exactly what a hostile same-user process would do.
    const wrong = frame({ type: 'exit', instance: 'b'.repeat(24), requestId: 'c'.repeat(32), protocol: 4 });
    // The server closes the connection on a mismatch. The client socket may surface
    // EPIPE instead of a clean close, so either path counts as refusal — never success.
    const closed = new Promise(resolve => {
      client.socket.once('close', () => resolve('close'));
      client.socket.once('error', error => resolve(error.code || 'error'));
    });
    client.socket.write(wrong);
    const outcome = await closed;
    assert.ok(['close', 'EPIPE'].includes(outcome), outcome);
    const audit = await until(() => { const s = kvRead(join(root, 'state.kv')); return s && Number(s.pipeRejected) > 0 ? s : null; });
    assert.equal(audit.pipeRejectReason, 'instance-mismatch');
    assert.equal(child.exitCode, null, 'a forged exit frame must not stop the real host');
  } finally { client.close(); }
  stopFileControl(root, snapshot.instance);
  await once(child, 'exit');
});

test('ack round-trip: the authenticated pipe delivers a request and its correlated ack', async t => {
  const { root, child } = boot('ack');
  t.after(() => { try { child.kill(); } catch { } try { rmSync(root, { recursive: true, force: true }); } catch { } });
  const snapshot = await ready(root);
  const client = new PipeClient({ instance: snapshot.instance, connectTimeoutMs: 5000 });
  try {
    await client.open();
    assert.equal(client.authed, true);
    const ack = await client.send({ type: 'reload', deadline: String(Date.now() + 12000) }, { timeoutMs: 8000 });
    assert.equal(ack.ok, true, 'the applied mutation must be acknowledged: ' + JSON.stringify(ack));
    const audit = await until(() => { const s = kvRead(join(root, 'state.kv')); return s && Number(s.pipeAcks) > 0 ? s : null; });
    assert.equal(Number(audit.pipeAcks), 1, 'the server must have written exactly one ack');
    assert.equal(Number(audit.pipeApplied), 1);
    assert.equal(audit.pipeFault, '', 'no pipe fault expected on a clean round-trip');
  } finally { client.close(); }
  stopFileControl(root, snapshot.instance);
  await once(child, 'exit');
  assert.equal(child.exitCode, 0);
});
