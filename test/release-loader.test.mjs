import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setEnvironmentData } from 'node:worker_threads';
import test from 'node:test';

const {DSH_TEST_RUNTIME_ANCHOR:anchor, DSH_TEST_RUNTIME_MODULES:modules, DSH_TEST_INSTALLED_HOME:home} = process.env;

test('the officially installed release ZIP mounts the real Runtime in an isolated Loader', {skip:!anchor || !modules || !home}, async () => {
  const load = pkg => import(pathToFileURL(join(modules,pkg,'lib','index.js')));
  const {Context} = await load('cordis');
  const {Loader} = await load('cordis-plugin-loader');
  const {ConfigEditor} = await load('dsh-config-editor');
  const boot = await load('dsh-app-boot');
  const name='notifier-acceptance', dir=join(home,'profiles',name);
  const results=resolve('test-results');
  assert.ok(resolve(home).startsWith(results + sep));
  mkdirSync(results,{recursive:true});
  const scratch=mkdtempSync(join(results,'release-loader-'));
  process.env.DSH_NOTIFIER_DATA_DIR=join(scratch,'data');
  process.env.DSH_NOTIFIER_RUNTIME_DIR=join(scratch,'ipc');
  const facts={name,dir,patchPath:join(dir,'cordis.patch.yml'),installAnchor:anchor,cwd:scratch,home,startedBundles:['dsh-task-notifier'],overlays:[],telemetryDisabledEnv:'1'};
  const profile=boot.loadProfileDirectory('dsh',dir,anchor,{userLayer:false});
  assert.deepEqual(profile.skippedBundles,[]);
  const ctx=new Context();
  try {
    ctx.reflect.provide('profileContext',facts);
    const runtime=await boot.createRuntimeResolution({installAnchor:anchor,profile,home});
    setEnvironmentData('@deepseek-ai/dsh-app-boot/profile-resolution',{resolution:runtime});
    await import(pathToFileURL(join(modules,'dsh-app-boot','lib','worker','profile-resolution-bootstrap.js')));
    writeFileSync(join(scratch,'cordis.yml'),'[]\n');
    const configUrl=pathToFileURL(join(scratch,'cordis.yml')).href;
    await ctx.plugin(Loader,{baseUrl:configUrl});
    await ctx.plugin(ConfigEditor);
    const release = await import(pathToFileURL(join(dir,'node_modules','dsh-task-notifier','src','index.js')).href);
    assert.equal(release.name,'dsh-task-notifier');
    await ctx.plugin(release, {advanced:{residentHost:false}});
    // The file-channel runtime root intentionally retains its historical protocol-3
    // directory name; the Helper/control-plane protocol is independently version 4.
    const ipcBase = join(scratch,'ipc');
    assert.ok(existsSync(ipcBase),'Runtime created isolated IPC');
    const roots = readdirSync(ipcBase,{withFileTypes:true}).filter(entry=>entry.isDirectory());
    assert.ok(roots.length >= 1, 'Runtime must create a per-profile IPC root');
    const versioned = roots.some(entry=>existsSync(join(ipcBase,entry.name,'protocol-3','state.kv'))
      || existsSync(join(ipcBase,entry.name,'protocol-3')));
    assert.ok(versioned, 'Runtime must create the versioned protocol-3 IPC root, not just its parent');
  } finally {
    await ctx.fiber.dispose();
    rmSync(scratch,{recursive:true,force:true});
  }
});
