// Bounded Windows soak of an isolated Helper + Engine. Not a DSH Desktop or cross-user test.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { nativeArtifact } from './native-artifact.mjs';
import { rawManagedLauncher } from './managed-spawn-fixture.mjs';
import { managedLauncher } from '../src/managed-process.js';
import { HelperSupervisor } from '../src/helper-supervisor.js';
import { HostLink, parseKv } from '../src/hostlink.js';
import { NotificationEngine } from '../src/engine.js';
import { History } from '../src/history.js';
import { ActionJournal } from '../src/action-journal.js';

const mode = process.argv[2];
assert.equal(process.platform, 'win32');
assert.ok(process.argv.length === 3 && ['--smoke', '--24h'].includes(mode), 'Usage: node test/stability-soak.mjs --smoke|--24h');
const hour = 3600000, long = mode === '--24h';
const sampleMs = long ? hour / 2 : 2000, durationMs = long ? 24 * hour : 8000;
const artifact = nativeArtifact();
const results = resolve('test-results');
mkdirSync(results, { recursive: true });
const root = mkdtempSync(join(results, 'stability-soak-'));
const report = join(root, 'samples.jsonl');
const record = (event, fields = {}) => appendFileSync(report, JSON.stringify({ at: new Date().toISOString(), event, ...fields }) + '\n');
const supervisor = new HelperSupervisor({ bundledPath: artifact.exe,
  metadataPath: resolve(process.env.DSH_TEST_HOST_METADATA || join(dirname(artifact.exe), 'dsh-notifier-host.metadata.json')),
  installRoot: join(root, 'versions') });
const host = new HostLink({ supervisor, root: join(root, 'ipc'), spawnProcess: managedLauncher({ spawn: rawManagedLauncher() }), requireManagedProcess:true });
const history = new History(join(root, 'history.jsonl'));
const journal = new ActionJournal(join(root, 'journal'));
const engine = new NotificationEngine({ host, history, actionJournal: journal, getConfig: () => ({ trigger: { mode:'always' }, sound: { enabled:false }, behavior: { idleMinutes:240, durationMs:{success:3000} } }) });
const controller = new AbortController();
const stop = () => controller.abort();
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
console.log(`Evidence: ${report}`);
record('start', { mode, artifact: artifact.evidence, sampleMs, durationMs, scope:'isolated Helper plus Engine; test-only managed adapter' });
try {
  const state = await host.ready(controller.signal);
  const ps = join(process.env.WINDIR, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const sample = () => {
    const current = host.readVerifiedState();
    assert.ok(current && current.pid === state.pid && current.instance === state.instance, 'Helper changed instance, stopped, or lost heartbeat');
    const s = parseKv(readFileSync(join(host.root, 'state.kv'), 'utf8'));
    assert.equal(s.instance, state.instance);
    assert.equal(s.pipeFault, '', `Pipe fault: ${s.pipeFault}`);
    const metrics = JSON.parse(execFileSync(ps, ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop'; $p=Get-Process -Id ${state.pid}; $children=@(Get-CimInstance Win32_Process -Filter 'ParentProcessId=${state.pid}').Count; @{handles=$p.HandleCount;workingSet=$p.WorkingSet64;cpuSeconds=$p.CPU;children=$children} | ConvertTo-Json -Compress`], { encoding:'utf8', windowsHide:true, timeout:15000 }));
    assert.ok(Number.isInteger(metrics.handles) && metrics.handles > 0, 'Invalid sample');
    record('sample', { ...metrics, pumpCount:current.pumpCount, cards:current.cards, visible:current.visible, rejected:readdirSync(join(host.root, 'rejected')).length });
    return { ...metrics, pumpCount:current.pumpCount };
  };
  const paint = async () => {
    const result = await engine.deliver('chat.completed', { objectName: '通知提醒稳定性测试' }, { force:true, signal:controller.signal });
    assert.equal(result.status, 'shown', result.reason);
    const row = history.read().find(item => item.id === result.id);
    assert.ok(row?.paintVerified && row.hostInstance === state.instance);
    record('paint', { shownAt: row.shownAt });
  };
  await paint();
  const initial = sample(), start = performance.now();
  let previous = initial;
  for (let step = 1; step <= durationMs / sampleMs; step++) {
    const target = start + step * sampleMs;
    await delay(Math.max(0, Math.ceil(target - performance.now())), undefined, { signal:controller.signal });
    assert.ok(performance.now() - target < (long ? 120000 : 15000), 'Sample missed; host sleep or scheduling gap invalidates the run');
    await engine.drain();
    if (step % (long ? 4 : 2) === 0) await paint();
    const current = sample();
    assert.ok(current.pumpCount > previous.pumpCount, 'Helper heartbeat did not advance');
    previous = current;
  }
  assert.deepEqual(journal.recover(), [], 'Unexpected action journal records');
  if (long) assert.ok(previous.handles < initial.handles * 1.1, 'Handle growth is at least 10%');
  const elapsedMs = performance.now() - start;
  assert.ok(elapsedMs >= durationMs, 'Run did not reach its requested duration');
  await engine.dispose();
  record('complete', { mode, elapsedMs:Math.floor(elapsedMs), initialHandles:initial.handles, finalHandles:previous.handles, meets24hWindow:elapsedMs >= 24 * hour });
} catch (error) {
  record('failed', { reason: String(error.message).slice(0, 300) });
  throw error;
} finally {
  try { await engine.dispose(); } finally {
    journal.close();
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}
