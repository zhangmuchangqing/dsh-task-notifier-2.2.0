import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { registerSettingsBridge, SETTINGS_BODY_LIMIT, SETTINGS_KINDS, publicText } from '../src/settings-bridge.js';
import { PRESETS, normalize } from '../src/config.js';

function mount(callbacks = {}) {
  const routes = new Map();
  const effects = [];
  const ctx = {
    connection: { fetch: { register(route) {
      const key = route.methods[0] + ' ' + route.path;
      assert.equal(routes.has(key), false);
      routes.set(key, route);
      return async () => routes.delete(key);
    } } },
    effect(factory) { effects.push(factory()); },
  };
  const dispose = registerSettingsBridge(ctx, callbacks);
  async function call(action, body, options = {}) {
    const method = body === undefined ? 'GET' : 'POST';
    const route = routes.get(method + ' /api/task-notifier/' + action);
    const request = new Request('http://owned/api/task-notifier/' + action + (options.query || ''), {
      method, ...(body === undefined ? {} : { headers:{'content-type':'application/json'}, body:JSON.stringify(body) }), ...options,
    });
    const response = await route.fetch(request);
    return { status:response.status, body:await response.json(), headers:response.headers };
  }
  return { routes, effects, call, dispose };
}

test('registers only authenticated shared-API exact routes and bounded POST streaming', async () => {
  const fixture = mount();
  assert.equal(fixture.routes.size, 7);
  assert.ok(fixture.routes.has('GET /api/task-notifier/config'));
  assert.ok(fixture.routes.has('POST /api/task-notifier/config-save'));
  assert.equal(new Set([...fixture.routes.values()].map(route => route.path)).size, fixture.routes.size);
  for (const route of fixture.routes.values()) {
    assert.match(route.path, /^\/api\/task-notifier\//);
    assert.equal(route.requestBody, route.methods[0] === 'POST' ? 'streaming' : 'buffered');
  }
  const result = await fixture.call('status');
  assert.equal(result.status, 503);
  assert.equal(result.body.error.code, 'unavailable');
  await fixture.dispose();
  assert.equal(fixture.routes.size, 0);
});

test('callback status/history output is bounded and redacts non-DTO values', async () => {
  const fixture = mount({
    getStatus: () => ({ hostReady:true, token:'private', cwd:'D:\\private', message:'token=secret-value D:\\private\\file' }),
    getHistory: () => Array.from({length:220}, (_, i) => ({ id:'n-' + i, kind:'chat.completed', sessionId:'s-1', title:'ok',
      detail:'Bearer abc-secret', workspace:'D:\\user\\work', token:'secret', cwd:'D:\\user', deliveryState:'shown', shown:true })),
  });
  const status = await fixture.call('status');
  assert.equal(status.body.value.hostReady, true);
  assert.equal(status.body.value.token, undefined);
  assert.equal(status.body.value.cwd, undefined);
  assert.doesNotMatch(status.body.value.message, /secret-value|private/);
  const history = await fixture.call('history');
  assert.equal(history.body.value.items.length, 200);
  assert.equal(history.body.value.items[0].workspace, 'work');
  assert.equal(history.body.value.items[0].detail, '[credential]');
  assert.equal(history.headers.get('cache-control'), 'no-store');
  await fixture.dispose();
});

test('clear requires explicit true, unexpected keys fail, absent success is refused', async () => {
  let count = 0;
  const fixture = mount({ clearHistory: () => { count++; return true; }, testNotification: () => undefined });
  assert.equal((await fixture.call('clear', {confirm:false})).status, 400);
  assert.equal((await fixture.call('clear', {confirm:true, extra:1})).status, 400);
  assert.equal(count, 0);
  assert.deepEqual((await fixture.call('clear', {confirm:true})).body.value, {cleared:true});
  assert.equal(count, 1);
  assert.equal((await fixture.call('test', {kind:'chat.completed', soundOnly:false})).body.error.code, 'operation-refused');
  assert.equal((await fixture.call('test', {kind:'task.completed', soundOnly:false})).status, 400);
  assert.equal((await fixture.call('test', {kind:'unknown', soundOnly:false})).status, 400);
  assert.equal((await fixture.call('test', {kind:'chat.failed', soundOnly:'yes'})).status, 400);
  assert.equal((await fixture.call('replay', {id:'../../private'})).status, 400);
  assert.equal((await fixture.call('history', undefined, {query:'?token=no'})).status, 400);
  await fixture.dispose();
});

test('empty callback objects are not delivery success and safe unavailable reason survives', async () => {
  const fixture = mount({testNotification: () => ({}), replayNotification: () => ({ok:false,error:{code:'unavailable',message:'private'}})});
  assert.equal((await fixture.call('test', {kind:'chat.completed', soundOnly:false})).body.error.code, 'invalid-result');
  const result = await fixture.call('replay', {id:'n-1'});
  assert.equal(result.status, 503);
  assert.equal(result.body.error.code, 'unavailable');
  assert.doesNotMatch(JSON.stringify(result), /private/);
  await fixture.dispose();
});

test('8 KiB body limit and JSON requirement apply before business callbacks', async () => {
  const fixture = mount({ testNotification: () => { throw new Error('must not run'); } });
  const route = fixture.routes.get('POST /api/task-notifier/test');
  const response = await route.fetch(new Request('http://owned/api/task-notifier/test', {
    method:'POST', headers:{'content-type':'application/json'}, body:' '.repeat(SETTINGS_BODY_LIMIT + 1),
  }));
  assert.equal(response.status, 413);
  const plain = await route.fetch(new Request('http://owned/api/task-notifier/test', {method:'POST', body:'x'}));
  assert.equal(plain.status, 415);
  await fixture.dispose();
});

test('mutating calls serialize without claiming delivery, cancellation retains busy until settlement', async () => {
  let settle;
  let started;
  const ready = new Promise(resolve => { started = resolve; });
  const fixture = mount({ testNotification: () => { started(); return new Promise(resolve => { settle = resolve; }); } });
  const controller = new AbortController();
  const first = fixture.call('test', {kind:'chat.completed', soundOnly:false}, {signal:controller.signal});
  await ready;
  assert.equal((await fixture.call('clear', {confirm:true})).body.error.code, 'busy');
  controller.abort();
  assert.equal((await first).body.error.code, 'cancelled');
  assert.equal((await fixture.call('clear', {confirm:true})).body.error.code, 'busy');
  settle({id:'n-1', deliveryState:'queued', shown:false});
  await Promise.resolve(); await Promise.resolve();
  assert.equal((await fixture.call('clear', {confirm:true})).body.error.code, 'unavailable');
  await fixture.dispose();
});

test('sound-only callback receives explicit intent and thrown secrets do not cross API', async () => {
  let received;
  const fixture = mount({ testNotification: input => { received = input; return {played:true, shown:false}; }, replayNotification: () => { throw new Error('token=abc D:\\secret'); } });
  const sound = await fixture.call('test', {kind:'chat.failed', soundOnly:true});
  assert.equal(received.soundOnly, true);
  for (const kind of SETTINGS_KINDS) {
    assert.equal((await fixture.call('test', {kind, soundOnly:false})).body.ok, true);
  }
  await fixture.call('test', {kind:'chat.failed', soundOnly:true});
  assert.equal(received.kind, 'chat.failed');
  assert.equal(received.signal instanceof AbortSignal, true);
  assert.equal(sound.body.value.played, true);
  assert.equal(sound.body.value.shown, false);
  const error = await fixture.call('replay', {id:'history-1'});
  assert.equal(error.body.error.code, 'operation-failed');
  assert.doesNotMatch(JSON.stringify(error), /token=|secret/);
  assert.equal(publicText('D:\\private\\x /home/user/x sk-123456789'), '[path] [path] [credential]');
  await fixture.dispose();
});

test('client factory only imports React and registers official section/icon and own locale', async () => {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  const en = JSON.parse(await readFile(new URL('../locale/en.json', import.meta.url), 'utf8'));
  const zh = JSON.parse(await readFile(new URL('../locale/zh.json', import.meta.url), 'utf8'));
  let module;
  vm.runInNewContext(source, {window:{__ModuleLoader__:{load(value) { module = value; }}}});
  assert.equal(module.id, 'dsh-task-notifier');
  assert.deepEqual(JSON.parse(source.match(/const PRESETS = (.+);/)[1]), PRESETS);
  const imports = [];
  // No DOM/React rendering is emulated. Only the pure factory registration contract is exercised.
  const plugin = module.factory(name => { imports.push(name); return {createElement() { throw new Error('not a rendering test'); }}; });
  const registered = [];
  const locales = [];
  const forms = [];
  const opened = [];
  const ctx = {
    effect: factory => factory(),
    locale:{ register:(ns, dict) => { locales.push({ns,dict}); return () => {}; }, bind:() => key => en.ui[key] },
    slots:{ inject:(_name, callback) => callback(), register:(options, component) => { registered.push({options,component}); return () => {}; } },
    uiWorkspace:{openSession:id => opened.push(id)},
  };
  plugin.apply(ctx);
  assert.deepEqual(imports, ['react']);
  assert.deepEqual(Object.keys(zh.ui).sort(), Object.keys(en.ui).sort());
  // Full key/value equality, order-insensitive and realm-safe: the client dict is
  // created in a VM context whose Object.prototype differs from this realm, so
  // deepStrictEqual would fail on prototype identity, not content.
  const sortedDict = dict => JSON.stringify(Object.fromEntries(Object.keys(dict).sort().map(key => [key, dict[key]])));
  assert.equal(sortedDict(locales[0].dict.en), sortedDict(en.ui));
  assert.equal(sortedDict(locales[0].dict.zh), sortedDict(zh.ui));
  assert.equal(registered[0].options.name, 'settings.section');
  assert.equal(registered[0].options.id, 'task-notifier');
  assert.equal(registered[1].options.name, 'settings.section.icon');
  assert.equal(registered[1].options.id, 'task-notifier');
  const injected = registered[0].options.inject();
  assert.doesNotMatch(source, /configForms|settingsSchema/);
  injected.openSession('session-1');
  assert.deepEqual(opened, ['session-1']);
  assert.doesNotMatch(source, /localStorage|http:\/\/127|innerHTML|host\.show/);
  assert.match(source, /disabled:value === 'tray-only'/);
  assert.match(source, /select\('trigger.mode','trigger',draft.trigger\?\.mode === 'tray-only' \? \['always','background','tray-only'\] : \['always','background'\]\)/);
  assert.match(source, /h\('summary', null, label\('moreSettings'\)\)/);
  assert.equal((source.match(/group\('test'/g) || []).length, 1);
  assert.match(source, /group\('history'/);
  assert.match(source, /api\('config', \{ revision, ops \}/);
  assert.match(source, /if \(!dirty \|\| autoPaused \|\| requiresReview \|\| working/);
  assert.match(source, /if \(invalid\) \{ pauseSave\(invalid\); return; \}/);
  assert.match(source, /autoPaused && dirty && !requiresReview && button\('retrySave'/);
  assert.doesNotMatch(source, /button\(working === 'save' \? 'saving' : 'save'/);
});

test('configuration routes project preferences, refuse legacy writes, and preserve scoped conflicts', async () => {
  const revision = `v1.${'a'.repeat(64)}`;
  const input = { revision, ops: [{ path:['appearance','width'], base:380, value:450 }] };
  let calls = 0;
  const fixture = mount({
    getConfig: () => ({ config:{ private:'raw', appearance:{ width:400, private:'nested' } }, revision, writable:true }),
    saveConfig: ({ revision:actual, ops }) => {
      calls++;
      assert.equal(actual, revision);
      assert.deepEqual(ops, input.ops);
      return { ok:false, error:{ code:'conflict', fields:['appearance.width', 'private', 'appearance.width'] } };
    },
  });
  const read = await fixture.call('config');
  assert.equal(read.body.value.writable, true);
  assert.equal(read.body.value.revision, revision);
  assert.equal(read.body.value.config.appearance.width, 400);
  assert.equal(read.body.value.config.appearance.private, undefined);
  assert.equal(read.body.value.config.private, undefined);
  assert.equal((await fixture.call('config-save', { config:{}, expectedRevision:0 })).body.error.code, 'upgrade-required');
  assert.equal((await fixture.call('config-save', { ...input, extra:true })).status, 400);
  assert.equal(calls, 0);
  const refused = await fixture.call('config-save', input);
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.body.error, { code:'conflict', message:'conflict', fields:['appearance.width'] });
  assert.equal(calls, 1);
  await fixture.dispose();
});

test('route disposal after a config write starts reports an unknown result and a new bridge can observe it', async () => {
  const revision = `v1.${'a'.repeat(64)}`;
  let raw = { appearance:{ width:380 } };
  let noteStarted, finish;
  const started = new Promise(resolve => { noteStarted = resolve; });
  const next = new Promise(resolve => { finish = resolve; });
  const getConfig = () => ({ config:raw, revision, writable:true });
  const fixture = mount({ getConfig, async saveConfig() { noteStarted(); await next; raw = { appearance:{ width:450 } }; return getConfig(); } });
  const save = fixture.call('config-save', { revision, ops:[{path:['appearance','width'],base:380,value:450}] });
  await started;
  await fixture.dispose();
  assert.equal((await save).body.error.code, 'commit-unknown');
  finish();
  await new Promise(resolve => setImmediate(resolve));
  const replacement = mount({ getConfig });
  assert.equal((await replacement.call('config')).body.value.config.appearance.width, 450);
  await replacement.dispose();
});

test('draft review keeps overlapping edits and identifies edits already present', async () => {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  const body = source.match(/function compareDraft\(config, ops\) \{([\s\S]*?)\n    \}/)[1];
  const compare = new Function('config', 'ops', 'at', body);
  const at = (value, path) => path.reduce((node, key) => node[key], value);
  const latest = { appearance:{ width:500, opacity:0.95, theme:'auto' } };
  const draft = [
    {path:['appearance','width'], base:380, value:450},
    {path:['appearance','opacity'], base:0.97, value:0.95},
    {path:['appearance','theme'], base:'auto', value:'dark'},
  ];
  const result = compare(latest, draft, at);
  assert.deepEqual(result.conflicts, ['appearance.width']);
  assert.deepEqual(result.remaining, [{ ...draft[0], base:500 }, draft[2]]);
  assert.equal(draft[0].base, 380);
});

test('settings validation accepts fractional opacity while rejecting invalid durations', async () => {
  const source=await readFile(new URL('../client.js',import.meta.url),'utf8');
  const body=source.match(/function validateDraft\(value\) \{([\s\S]*?)\n      \}/)[1];
  const validate=new Function('value','at',body);
  const at=(v,path)=>path.reduce((x,k)=>x?.[k],v);
  const cfg=normalize({});
  assert.equal(validate(cfg,at),null);
  cfg.appearance.opacity=.85;assert.equal(validate(cfg,at),null);
  cfg.behavior.durationMs.success=3000.5;assert.equal(validate(cfg,at),'invalidNumber');
  cfg.behavior.durationMs.success=1000;assert.equal(validate(cfg,at),'invalidNumber');
  cfg.behavior.durationMs.success=0;assert.equal(validate(cfg,at),null);
});

test('450ms debounce cancels old drafts without rendering React or DOM', async () => {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  const body = source.match(/function scheduleAutosave\(save, clock = globalThis\) \{([\s\S]*?)\n    \}/)[1];
  const schedule = new Function('save', 'clock', body);
  let nextId = 0;
  const tasks = new Map();
  const clock = {setTimeout(fn, delay) { assert.equal(delay, 450); const id = ++nextId; tasks.set(id, fn); return id; },clearTimeout(id) { tasks.delete(id); }};
  const writes = [];
  const cancel = schedule(() => writes.push('old'), clock);
  cancel();
  schedule(() => writes.push('new'), clock);
  assert.equal(tasks.size, 1);
  for (const task of tasks.values()) task();
  assert.deepEqual(writes, ['new']);
});
