// G-remediation T04: runtime diagnostics must survive the SettingsBridge status DTO
// (bounded, path-free) and reach the client contract; old consumers stay compatible.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerSettingsBridge } from '../src/settings-bridge.js';

function mount(callbacks = {}) {
  const routes = new Map();
  const ctx = {
    connection: { fetch: { register(route) { routes.set(route.methods[0] + ' ' + route.path, route); return async () => routes.delete(route.methods[0] + ' ' + route.path); } } },
    effect() {},
  };
  const dispose = registerSettingsBridge(ctx, callbacks);
  return {
    async status() {
      const response = await routes.get('GET /api/task-notifier/status').fetch(new Request('http://owned/api/task-notifier/status'));
      return (await response.json()).value;
    },
    dispose,
  };
}

test('runtime-shaped diagnostics survive the status DTO with paths dropped', async () => {
  const f = mount({ getStatus: () => ({
    hostReady: true,
    diagnostics: {
      logFault: '',
      lifecycle: 'running',
      generation: '0f1e2d3c-4b5a-6987-8899-aabbccddeeff',
      unknownActions: 2,
      helper: { status: 'prepared', helperVersion: '2.2.0', protocolVersion: 3,
        active: { helperVersion: '2.2.0', path: 'C:\\Users\\x\\versions\\v2.2.0-ABC\\dsh-notifier-host.exe' },
        installRoot: 'C:\\Users\\x\\versions' },
    },
  }) });
  const status = await f.status();
  assert.deepEqual(status.diagnostics, {
    lifecycle: 'running',
    generation: '0f1e2d3c-4b5a-6987-8899-aabbccddeeff',
    unknownActions: 2,
    helper: { status: 'prepared', helperVersion: '2.2.0', protocolVersion: 3, activeVersion: '2.2.0' },
  });
  const wire = JSON.stringify(status);
  assert.doesNotMatch(wire, /C:\\\\Users|versions|installRoot|active.*path/i);
  await f.dispose();
});

test('empty, partial, malformed and hostile diagnostics are bounded or dropped', async () => {
  const f = mount({ getStatus: () => ({ diagnostics: {} }) });
  assert.equal((await f.status()).diagnostics, undefined, 'an empty diagnostics object is not useful on the wire');
  await f.dispose();

  const partial = mount({ getStatus: () => ({ diagnostics: { lifecycle: 'exit-unconfirmed:helper-exit-unconfirmed' } }) });
  assert.deepEqual((await partial.status()).diagnostics, { lifecycle: 'exit-unconfirmed:helper-exit-unconfirmed' });
  await partial.dispose();

  const hostile = mount({ getStatus: () => ({ diagnostics: {
    logFault: 'D:\\secret\\path', lifecycle: 'token=secret', generation: 'not-a-uuid',
    unknownActions: -1, helper: { status: 'ok', active: { path: 'C:\\x.exe' }, installRoot: 'C:\\versions' },
  } }) });
  const wire = JSON.stringify((await hostile.status()).diagnostics ?? {});
  assert.doesNotMatch(wire, /secret|C:\\\\|x\.exe|not-a-uuid/);
  const dto = (await hostile.status()).diagnostics ?? {};
  assert.equal(dto.logFault, undefined);
  assert.equal(dto.lifecycle, undefined);
  assert.equal(dto.generation, undefined);
  assert.equal(dto.unknownActions, undefined);
  if (dto.helper) assert.equal(dto.helper.activeVersion, undefined);
  await hostile.dispose();

  const broken = mount({ getStatus: () => ({ diagnostics: 'not-an-object', hostReady: true }) });
  assert.equal((await broken.status()).diagnostics, undefined);
  assert.equal((await broken.status()).hostReady, true, 'a broken diagnostics value must not break the rest of the DTO');
  await broken.dispose();
});

test('the real runtime getStatus feeds diagnostics through the bridge', async t => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join, resolve, dirname } = await import('node:path');
  const dir = resolve(mkdtempSync(join(tmpdir(), 'notifier-diag-runtime-')));
  t.after(() => { assert.equal(dirname(dir), resolve(tmpdir())); rmSync(dir, { recursive: true, force: true }); });
  const { createRuntime } = await import('../src/runtime.js');
  const state = { pid: 7, instance: 'diag-fixture', windowKnown: true, foreground: false };
  const host = {
    root: join(dir, 'runtime'), configure() {}, readState: () => state, readVerifiedState: () => state,
    async ready() { return state; }, async show() { return { shown: true, id: 'x', shownAt: Date.now(), instance: state.instance }; },
    control() { return true; }, drainEvents() { return []; }, ackEvent() { return true; }, ackReceipt() { return true; },
    lifecycleState: () => 'running', status: () => ({ status: 'prepared', helperVersion: '2.2.0', protocolVersion: 3, active: null, installRoot: 'C:\\drop-me' }),
    async dispose() {},
  };
  const listeners = new Map();
  const ctx = {
    fiber: { entry: { options: { config: {} } } },
    get() { return undefined; },
    on(name, cb) { listeners.set(name, cb); return () => listeners.delete(name); },
    inject() {}, effect() {},
  };
  const runtime = createRuntime(ctx, () => ({ trigger: { mode: 'always' }, sound: { enabled: false }, advanced: { residentHost: false, logLevel: 'info' } }), { dataDir: dir, host });
  const status = runtime.callbacks.getStatus();
  assert.equal(status.diagnostics.lifecycle, 'running');
  assert.equal(status.diagnostics.helper.status, 'prepared');
  assert.equal(status.diagnostics.unknownActions, 0);
  assert.ok(/^[0-9a-f-]{36}$/.test(status.diagnostics.generation));
  await runtime.dispose();
});

test('client renders the diagnostics summary and treats its absence as optional', async () => {
  const client = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  assert.match(client, /diagnostics/, 'client must reference diagnostics');
  assert.match(client, /status\?\.diagnostics/, 'client must read diagnostics optionally for old DTO compatibility');
});
