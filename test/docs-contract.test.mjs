import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULT_CONFIG } from '../src/config.js';
import { KIND_META } from '../src/message.js';
import { DELIVERY_STATES, HISTORY_SCHEMA_VERSION } from '../src/history.js';
import { HELPER_PROTOCOL_MIN, HELPER_PROTOCOL_MAX } from '../src/helper-supervisor.js';
import { NAVIGATION_PROTOCOL, registerNavigationBridge } from '../src/navigation.js';
import { SETTINGS_KINDS, registerSettingsBridge } from '../src/settings-bridge.js';
import { createConfigStore, isConfigRevision } from '../src/config-store.js';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [readme, status, manifest] = await Promise.all([
  read('../README.md'), read('../IMPLEMENTATION-STATUS.md'), read('../package.json').then(JSON.parse),
]);
const block = /<!-- docs-contract:start -->\s*```json\s*([\s\S]*?)```\s*<!-- docs-contract:end -->/.exec(readme);
assert.ok(block, 'README must expose one machine-readable current contract');
const documented = JSON.parse(block[1]);
function compareLeaves(actual, described, path = '') {
  for (const [key, value] of Object.entries(described)) {
    assert.ok(Object.hasOwn(actual, key), `unknown documented default ${path}${key}`);
    if (value && typeof value === 'object' && !Array.isArray(value)) compareLeaves(actual[key], value, `${path}${key}.`);
    else assert.deepEqual(actual[key], value, `${path}${key}`);
  }
}
function routeFixture(callbacks = {}) {
  const routes = new Map();
  const ctx = {
    connection: { fetch: { register(route) {
      const key = `${route.methods[0]} ${route.path}`;
      assert.ok(!routes.has(key)); routes.set(key, route); return () => routes.delete(key);
    } } },
    effect() {},
  };
  const release = registerSettingsBridge(ctx, callbacks);
  return { ctx, routes, release };
}
function storeFixture() {
  let raw = { enabled: true, extension: { preserved: 'host-only' } };
  const entry = { options: { id: 'task-notifier', config: raw } };
  const editor = {
    configuration: () => [{ entry, inherited: {} }],
    async edit(candidate, change) {
      assert.equal(candidate, entry);
      raw = change(structuredClone(raw), {}); entry.options.config = raw;
    },
  };
  return { store: createConfigStore({getEntry:()=>entry,getEditor:()=>editor,readConfig:()=>raw}),
    external(next) { raw = {...raw, ...next}; entry.options.config = raw; },
    raw:()=>raw, editor };
}

test('documented candidate defaults, kinds, protocols and history agree with actual exports', () => {
  assert.equal(documented.version, manifest.version);
  assert.match(manifest.engines?.dsh ?? '', />=0\.4\.0-rc\.1 <0\.5\.0-0/, 'manifest must accept the running DSH 0.4.0-rc.1 line');
  compareLeaves(DEFAULT_CONFIG, documented.defaults);
  assert.equal(documented.defaults.trigger.mode, 'always');
  assert.equal(documented.defaults.sound.scheme, 'wood');
  assert.deepEqual(documented.eventKinds, Object.keys(KIND_META));
  assert.deepEqual(documented.eventKinds, [...SETTINGS_KINDS]);
  assert.deepEqual(documented.helperProtocol, { min: HELPER_PROTOCOL_MIN, max: HELPER_PROTOCOL_MAX });
  assert.equal(documented.navigationProtocol, NAVIGATION_PROTOCOL);
  assert.equal(documented.historySchema, HISTORY_SCHEMA_VERSION);
  assert.deepEqual(documented.deliveryStates, [...DELIVERY_STATES]);
});

test('documented API routes match actual authenticated carrier registrars', async () => {
  const f = routeFixture();
  assert.deepEqual([...f.routes.keys()].sort(), documented.settingsRoutes);
  const before = new Set(f.routes.keys());
  const release = registerNavigationBridge(f.ctx, {});
  assert.deepEqual([...f.routes.keys()].filter(key=>!before.has(key)).sort(), documented.navigationRoutes);
  await release(); await f.release(); assert.equal(f.routes.size, 0);
});

test('documented snapshot token and path update preserve host-only fields and refuse stale saves', async () => {
  const f = storeFixture(), initial = f.store.snapshot();
  assert.equal(initial.writable, true); assert.ok(isConfigRevision(initial.revision));
  assert.equal(initial.config.extension, undefined, 'wire DTO must not expose host-only extensions');
  const change = {revision:initial.revision,ops:[{path:['enabled'],base:true,value:false}]};
  const saved = await f.store.save(change);
  assert.equal(saved.ok, true); assert.equal(f.raw().enabled, false);
  assert.deepEqual(f.raw().extension, {preserved:'host-only'});
  assert.equal((await f.store.save(change)).error.code, 'conflict');
  f.external({enabled:true});
  assert.equal(f.store.snapshot().revision, initial.revision, 'content token documents ABA, not monotonic generation');
});

test('documented unknown commit and legacy save refusal remain actual API behavior', async () => {
  const f = storeFixture(), controller = new AbortController();
  const original = f.editor.edit;
  f.editor.edit = async (...args) => { await original(...args); controller.abort(); };
  const before = f.store.snapshot();
  const uncertain = await f.store.save({revision:before.revision,ops:[{path:['enabled'],base:true,value:false}],signal:controller.signal});
  assert.equal(f.raw().enabled, false, 'write can occur before acknowledgement loss');
  assert.equal(uncertain.error.code, 'commit-unknown');
  const routes = routeFixture();
  try {
    const response = await routes.routes.get('POST /api/task-notifier/config-save').fetch(new Request('http://fixture/api/task-notifier/config-save', {
      method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({config:{enabled:false},expectedRevision:0}),
    }));
    assert.equal(response.status,409); assert.equal((await response.json()).error.code,'upgrade-required');
  } finally { await routes.release(); }
});

test('documentation retains explicit verification, storage, rollback and third-party audio boundaries', () => {
  for (const term of ['commit-unknown','submission-unknown','app-woken','navigation-submitted','CONTENT_LOADED','只读基线','不包含 Leap','官方','隔离','未验证']) {
    assert.ok(readme.includes(term), `missing boundary ${term}`);
  }
  for (const term of ['source present','unverified','ABA','Native error-log rotation','read-only baseline','Final version/run evidence']) {
    assert.ok(status.includes(term), `missing status boundary ${term}`);
  }
  assert.ok(!manifest.files.some(pattern => /\.wav$|^assets\//.test(pattern)), 'current production allowlist must not select recordings');
});
