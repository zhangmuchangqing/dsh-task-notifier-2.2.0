// G-remediation T03: a Helper launch without a managed subprocess owner must fail
// closed on Windows, because raw spawning cannot prove the process range exited.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { HostLink } from '../src/hostlink.js';
import { managedLauncher } from '../src/managed-process.js';
import { rawManagedLauncher } from './managed-spawn-fixture.mjs';

function sandbox(t) {
  const dir = resolve(mkdtempSync(join(tmpdir(), 'notifier-managed-owner-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const link = (t, overrides = {}) => {
  const dir = sandbox(t);
  const exe = join(dir, 'helper.exe');
  writeFileSync(exe, 'not a real helper; the guard must fire before any spawn attempt');
  return new HostLink({ root: join(dir, 'runtime'), exe, platform: 'win32', allowUnverifiedTestHelper: true, readyTimeoutMs: 400, ...overrides });
};

test('missing managed owner is refused before any spawn attempt on win32', async t => {
  const h = link(t, { requireManagedProcess: true });
  await assert.rejects(() => h.ready(), e => e.code === 'MANAGED_PROCESS_REQUIRED');
  assert.equal(h.child, null, 'no child may be spawned by the refused path');
  assert.equal(h.lifecycleState(), 'idle');
});

test('an explicit managed launcher satisfies the guard and proceeds to spawn', async t => {
  let invoked = 0;
  const spy = spec => { invoked++; return rawManagedLauncher()(spec); };
  const h = link(t, { requireManagedProcess: true, spawnProcess: managedLauncher({ spawn: spy }) });
  // helper.exe is not a real WinForms host, so the spawn itself fails — but the failure
  // must be a spawn error, proving the ownership guard did not block the launch path.
  await assert.rejects(() => h.ready(), e => e.code === 'MANAGED_SPAWN_FAILED');
  assert.equal(invoked, 1, 'the managed launcher must have been invoked exactly once');
  assert.equal(h.child, null, 'a synchronously failed spawn must not be adopted');
});

test('default runtime wiring does not require a managed owner off Windows and does on win32', async () => {
  const source = readFileSync(join(import.meta.dirname, '..', 'src', 'runtime.js'), 'utf8');
  assert.match(source, /DSH_NOTIFIER_ALLOW_RAW_SPAWN/);
  assert.match(source, /requireManagedProcess/);
  const hostlink = readFileSync(join(import.meta.dirname, '..', 'src', 'hostlink.js'), 'utf8');
  assert.match(hostlink, /MANAGED_PROCESS_REQUIRED/);
  assert.match(hostlink, /this\.requireManagedProcess && !this\.hasManagedLauncher/);
});

test('production default (requireManagedProcess) is computed win32-only with an explicit env escape hatch', () => {
  const source = readFileSync(join(import.meta.dirname, '..', 'src', 'runtime.js'), 'utf8');
  assert.match(source, /process\.platform === 'win32' && process\.env\.DSH_NOTIFIER_ALLOW_RAW_SPAWN !== '1'/);
});

test('the shipped CLI and compatibility helpers honor the same managed-owner boundary', async () => {
  const notifier = readFileSync(join(import.meta.dirname, '..', 'src', 'notifier.js'), 'utf8');
  const hostlink = readFileSync(join(import.meta.dirname, '..', 'src', 'hostlink.js'), 'utf8');
  // CLI facade: gated construction, not a bare HostLink.
  assert.match(notifier, /cliRequiresManaged/);
  assert.match(notifier, /requireManagedProcess:cliRequiresManaged/);
  assert.match(notifier, /DSH_NOTIFIER_ALLOW_RAW_SPAWN!=='1'/);
  // Compatibility singleton helpers must not bypass the gate either.
  assert.match(hostlink, /compatRequiresManaged/);
  assert.match(hostlink, /new HostLink\(\{ requireManagedProcess: compatRequiresManaged \}\)/);
});

test('no Helper-launch path bypasses the gate: only the guarded spawn call exists', () => {
  const hostlink = readFileSync(join(import.meta.dirname, '..', 'src', 'hostlink.js'), 'utf8');
  const launches = (hostlink.match(/this\.spawnProcess\(/g) || []).length;
  assert.equal(launches, 1, 'exactly one Helper launch site may exist');
  const guardAt = hostlink.indexOf('MANAGED_PROCESS_REQUIRED');
  const launchAt = hostlink.indexOf('this.spawnProcess(');
  assert.ok(guardAt > 0 && guardAt < launchAt, 'the guard must precede the only launch site');
});