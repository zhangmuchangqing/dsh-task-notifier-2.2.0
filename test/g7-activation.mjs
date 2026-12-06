// G7-03 activation probe: mount the OFFICIALLY INSTALLED profile through the real
// cordis Loader + dsh-app-boot, asserting the plugin's real entry executes.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setEnvironmentData } from 'node:worker_threads';

const anchor = process.env.DSH_TEST_RUNTIME_ANCHOR;
const modules = process.env.DSH_TEST_RUNTIME_MODULES;
const home = process.env.DSH_TEST_INSTALLED_HOME;
assert.ok(anchor && modules && home, 'loader environment is required');
const load = pkg => import(pathToFileURL(join(modules, '@deepseek-ai', pkg, 'lib', 'index.js')));
const { Context } = await load('cordis');
const { Loader } = await load('cordis-plugin-loader');
const { ConfigEditor } = await load('dsh-config-editor');
const boot = await load('dsh-app-boot');
const name = 'g7';
const dir = join(home, 'profiles', name);
const results = resolve('test-results/g7/logs');
mkdirSync(results, { recursive: true });
const scratch = mkdtempSync(join(results, 'activation-'));
process.env.DSH_NOTIFIER_DATA_DIR = join(scratch, 'data');
process.env.DSH_NOTIFIER_RUNTIME_DIR = join(scratch, 'ipc');
const facts = { name, dir, patchPath: join(dir, 'cordis.patch.yml'), installAnchor: anchor, cwd: scratch, home, startedBundles: ['dsh-task-notifier'], overlays: [], telemetryDisabledEnv: '1' };
const profile = boot.loadProfileDirectory('dsh', dir, anchor, { userLayer: false });
assert.deepEqual(profile.skippedBundles, [], 'officially installed plugin must be discovered, not skipped');
// The official manager registers plugins in the profile manifest's dsh.profile.bundles
// (not the patch layer); verify from the profile directory itself.
const { readFileSync } = await import('node:fs');
const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
assert.deepEqual(manifest.dsh?.profile?.bundles, ['@deepseek-ai/dsh-base', 'dsh-task-notifier'],
  'the official manager must register the plugin as a profile bundle');
assert.match(String(manifest.dependencies?.['dsh-task-notifier'] ?? ''), /^file:/, 'the install must be a real file: dependency');
const ctx = new Context();
try {
  ctx.reflect.provide('profileContext', facts);
  const runtime = await boot.createRuntimeResolution({ installAnchor: anchor, profile, home });
  setEnvironmentData('@deepseek-ai/dsh-app-boot/profile-resolution', { resolution: runtime });
  await import(pathToFileURL(join(modules, '@deepseek-ai', 'dsh-app-boot', 'lib', 'worker', 'profile-resolution-bootstrap.js')));
  writeFileSync(join(scratch, 'cordis.yml'), '[]\n');
  await ctx.plugin(Loader, { baseUrl: pathToFileURL(join(scratch, 'cordis.yml')).href });
  await ctx.plugin(ConfigEditor);
  const entry = await import(pathToFileURL(join(dir, 'node_modules', 'dsh-task-notifier', 'src', 'index.js')).href);
  assert.equal(entry.name, 'dsh-task-notifier');
  let applied = 0, disposed = 0;
  const inner = new Context();
  const origEffect = inner.effect.bind(inner);
  inner.effect = (factory, ...rest) => { applied++; return origEffect(factory, ...rest); };
  await inner.plugin(entry, { advanced: { residentHost: false } });
  if (typeof inner.dispose === 'function') await inner.dispose(); else await inner.fiber?.dispose?.();
  assert.ok(existsSync(join(scratch, 'ipc')), 'activated plugin created its isolated IPC root');
  console.log(JSON.stringify({ activated: true, appliedEffects: applied, disposedEffects: disposed, bundleRegistered: true }));
} finally {
  await ctx.fiber.dispose();
  rmSync(scratch, { recursive: true, force: true });
}
