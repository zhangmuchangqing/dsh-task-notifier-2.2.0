import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { HostLink, desktopHostPid } from '../src/hostlink.js';

test('only the packaged Desktop backend nominates a window owner', () => {
  const base = resolve('desktop-fixture');
  const runtime = join(base,'resources','app.asar','dsh');
  const entry = join(runtime,'node_modules','@deepseek-ai','dsh-desktop-host','lib','index.js');
  const profileDir = join(base,'profiles','desktop');
  const anchor = join(runtime,'node_modules','@deepseek-ai','dsh','package.json');
  const env = {
    platform:'win32', exe:join(base,'DeepSeek Harness.exe'), pid:420,
    profileContext: { name:'desktop', dir:profileDir, installAnchor:anchor },
  };
  const argv = [env.exe, entry, runtime, profileDir];
  assert.equal(desktopHostPid({...env, argv}), 420);
  // Wrong profile name
  assert.equal(desktopHostPid({...env, argv, profileContext:{...env.profileContext, name:'web'}}), 0);
  // Wrong platform
  assert.equal(desktopHostPid({...env, argv, platform:'linux'}), 0);
  // argv[1] must be the exact desktop-host entry
  assert.equal(desktopHostPid({...env, argv:[env.exe, 'dsh-desktop-host/lib/index.js', runtime, profileDir]}), 0);
  // argv[1] pointing elsewhere must fail even with correct entry present elsewhere
  assert.equal(desktopHostPid({...env, argv:[env.exe, join(base,'cli.js'), runtime, profileDir]}), 0);
  // argv[2] must be the exact runtime dir
  assert.equal(desktopHostPid({...env, argv:[env.exe, entry, join(base,'other-runtime'), profileDir]}), 0);
  // argv[3] must match profileContext.dir
  assert.equal(desktopHostPid({...env, argv:[env.exe, entry, runtime, join(base,'other-profile')]}), 0);
  // installAnchor must match
  assert.equal(desktopHostPid({...env, argv, profileContext:{...env.profileContext, installAnchor:join(base,'fake','package.json')}}), 0);
  // Missing profileContext entirely
  assert.equal(desktopHostPid({...env, argv, profileContext:undefined}), 0);
  // Missing dir / installAnchor
  assert.equal(desktopHostPid({...env, argv, profileContext:{name:'desktop'}}), 0);
});

// Exactly one control plane must be live. The Helper refuses unauthenticated file
// control unless told otherwise, so the Runtime must pass the opt-in flag whenever
// the authenticated pipe is not enabled — otherwise every control message is silently
// dropped by the Native side.
function harness(t, env) {
  const dir = resolve(mkdtempSync(join(tmpdir(), 'notifier-argv-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'fixture.exe'), 'not executed');
  const calls = [];
  const state = { pid: 1, instance: 'argv-instance', protocol: 4, root: join(dir, 'ipc'), processStartTime: 1, imagePath: join(dir, 'fixture.exe') };
  const child = { spawnfile: join(dir, 'fixture.exe'), pid: 1, exitCode: null, signal: null, signalCode: null, once() {}, unref() {}, managedRange: true, rangeExited: false };
  const link = new HostLink({
    root: join(dir, 'ipc'), exe: join(dir, 'fixture.exe'), platform: 'win32',
    allowUnverifiedTestHelper: true, protocolMin: 4, protocolMax: 4, readyTimeoutMs: 150, shutdownTimeoutMs: 150,
    isAlive: () => false,
    spawnProcess: (exe, args) => { calls.push({ exe, args }); return child; },
  });
  link.dirs();
  return { link, calls, state, dir };
}

test('the default file control plane launches the Helper with its opt-in flag', async t => {
  const saved = process.env.DSH_NOTIFIER_PIPE_CONTROL;
  delete process.env.DSH_NOTIFIER_PIPE_CONTROL;
  try {
    const { link, calls } = harness(t);
    await link.start().catch(() => {});
    assert.equal(calls.length, 1, 'the Helper must be launched exactly once');
    assert.equal(calls[0].args[0], link.root);
    assert.ok(calls[0].args.includes('--allow-file-control'),
      'without the flag the Native side ignores every control message');
  } finally {
    if (saved === undefined) delete process.env.DSH_NOTIFIER_PIPE_CONTROL;
    else process.env.DSH_NOTIFIER_PIPE_CONTROL = saved;
  }
});

test('the authenticated pipe mode must not also enable unauthenticated file control', async t => {
  const saved = process.env.DSH_NOTIFIER_PIPE_CONTROL;
  process.env.DSH_NOTIFIER_PIPE_CONTROL = '1';
  try {
    const { link, calls } = harness(t);
    assert.equal(link.pipeControlEnabled(), true);
    await link.start().catch(() => {});
    assert.equal(calls.length, 1);
    assert.equal(calls[0].args.includes('--allow-file-control'), false,
      'in pipe mode the file channel must stay closed');
  } finally {
    if (saved === undefined) delete process.env.DSH_NOTIFIER_PIPE_CONTROL;
    else process.env.DSH_NOTIFIER_PIPE_CONTROL = saved;
  }
});
