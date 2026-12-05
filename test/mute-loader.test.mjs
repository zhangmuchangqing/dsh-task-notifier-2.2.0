import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { setEnvironmentData } from 'node:worker_threads';

const anchor = process.env.DSH_TEST_RUNTIME_ANCHOR;
const modules = process.env.DSH_TEST_RUNTIME_MODULES;

test('bundled ConfigEditor persists a mute without disposing a linked notifier', { skip: !anchor || !modules }, async () => {
  const load = pkg => import(pathToFileURL(join(modules, pkg, 'lib', 'index.js')));
  const { Context } = await load('cordis');
  const { Loader } = await load('cordis-plugin-loader');
  const { ConfigEditor } = await load('dsh-config-editor');
  const boot = await load('dsh-app-boot');
  const results = resolve('test-results');
  mkdirSync(results, { recursive: true });
  const fixture = mkdtempSync(join(results, 'mute-loader-'));
  assert.equal(dirname(fixture), results);
  assert.match(fixture.slice(results.length + 1), /^mute-loader-[a-zA-Z0-9]+$/);
  const key = Symbol.for('fixture-notifier-observation');
  const observed = { apply: 0, dispose: 0 };
  globalThis[key] = observed;
  const bundle = join(fixture, 'bundle');
  const home = join(fixture, 'home');
  const dir = join(home, 'profiles', 'test');
  const patchPath = join(dir, 'cordis.patch.yml');
  const rootConfig = join(dir, 'cordis.yml');
  try {
    mkdirSync(bundle);
    mkdirSync(join(dir, 'node_modules'), { recursive: true });
    symlinkSync(bundle, join(dir, 'node_modules', 'fixture-notifier'), process.platform === 'win32' ? 'junction' : 'dir');
    const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value));
    writeJson(join(bundle, 'package.json'), {
      name: 'fixture-notifier', version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './package.json': './package.json' },
      peerDependencies: { '@deepseek-ai/schemastery': '~3.19.0' },
      dsh: { bundle: { patch: './cordis.patch.yml' } },
    });
    for (const file of ['index.js', 'config.js', 'config-store.js']) cpSync(new URL(`../src/${file}`, import.meta.url), join(bundle, file));
    // Use the real plugin entry and replace its desktop effects with observable fixture effects.
    writeFileSync(join(bundle, 'runtime.js'), `
      import { loadConfig } from './config.js';
      import { createConfigStore } from './config-store.js';
      export function createRuntime(ctx, readConfig) {
        const observed = globalThis[Symbol.for('fixture-notifier-observation')];
        observed.read = () => loadConfig(readConfig());
        observed.store = createConfigStore({ getEntry: () => ctx.fiber.entry, getEditor: () => ctx.get('configEditor'), readConfig });
        return {
          start() { observed.apply++; },
          dispose() { observed.dispose++; },
        };
      }
    `);
    writeFileSync(join(bundle, 'cordis.patch.yml'), '- insert:\n  - id: fixture-notifier\n    name: fixture-notifier\n    config:\n      mutedSessionIds: [legacy]\n      unknown: !!js "({ fixture: 10 })"\n');
    writeJson(join(dir, 'package.json'), {
      type: 'module', dependencies: { 'fixture-notifier': `link:${bundle}` },
      dsh: { profile: { bundles: ['fixture-notifier'] } },
    });
    writeFileSync(patchPath, '[]\n');
    writeFileSync(rootConfig, '[]\n');
    const facts = { name: 'test', dir, patchPath, installAnchor: anchor, cwd: fixture, home,
      startedBundles: ['fixture-notifier'], overlays: [], telemetryDisabledEnv: '1' };
    const profile = boot.loadProfileDirectory('dsh', dir, anchor, { userLayer: false });
    assert.deepEqual(profile.skippedBundles, []);
    const runtime = await boot.createRuntimeResolution({ installAnchor: anchor, profile, home });
    const ctx = new Context();
    ctx.reflect.provide('profileContext', facts);
    await ctx.plugin(Loader, { baseUrl: pathToFileURL(rootConfig).href });
    await ctx.plugin(ConfigEditor);
    setEnvironmentData('@deepseek-ai/dsh-app-boot/profile-resolution', { resolution: runtime });
    await import(pathToFileURL(join(modules, 'dsh-app-boot', 'lib', 'worker', 'profile-resolution-bootstrap.js')));
    try {
      await boot.mountRootInclude(ctx, rootConfig, boot.readProfilePatches('dsh', facts, profile), pathToFileURL(rootConfig).href);
      await ctx.loader.await();
      assert.equal(observed.apply, 1);
      assert.deepEqual(observed.read().filters.mutedSessionIds, ['legacy']);
      assert.equal(observed.store.snapshot().writable, true);
      const before = observed.store.snapshot();
      assert.equal(observed.store.snapshot().revision, before.revision);
      assert.deepEqual(await observed.store.mute('session-demo'), { ok: true, value: { changed: true } });
      assert.notEqual(observed.store.snapshot().revision, before.revision);
      assert.deepEqual(await observed.store.save({ revision: before.revision, ops: [
        { path: ['filters', 'mutedSessionIds'], base: ['legacy'], value: ['legacy', 'stale'] },
      ] }), { ok: false, error: { code: 'conflict', fields: ['filters.mutedSessionIds'] } });
      const latest = observed.store.snapshot();
      const saved = await observed.store.save({ revision: latest.revision, ops: [
        { path: ['filters', 'mutedSessionIds'], base: latest.config.filters.mutedSessionIds, value: ['legacy', 'session-demo', 'session-settings'] },
      ] });
      assert.equal(saved.ok, true);
      assert.equal(observed.apply, 1);
      assert.equal(observed.dispose, 0);
      assert.deepEqual(observed.read().filters.mutedSessionIds, ['legacy', 'session-demo', 'session-settings']);
      assert.deepEqual(observed.read().unknown, { fixture: 10 });
      assert.match(readFileSync(patchPath, 'utf8'), /!!js/);
    } finally {
      await ctx.fiber.dispose();
    }
  } finally {
    delete globalThis[key];
    rmSync(fixture, { recursive: true, force: true });
  }
});
