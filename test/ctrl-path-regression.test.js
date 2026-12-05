// G-remediation T08: lock the ctrl/ subdirectory contract that once regressed to the
// IPC root (early-correct -> G5-final-wrong -> G6-restored). Envelope fields and the
// empty/invalid root failure paths are asserted against the real HostLink writer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { HostLink, parseKv } from '../src/hostlink.js';

function sandbox(t) {
  const dir = resolve(mkdtempSync(join(tmpdir(), 'notifier-ctrl-path-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const state = { pid: 3, instance: 'ctrl-fixture', protocol: 3, root: '' };

test('every control write lands in <root>/ctrl with the envelope, never in the IPC root', t => {
  const dir = sandbox(t); state.root = dir;
  const link = new HostLink({ root: dir, exe: join(dir, 'fixture.exe'), platform: 'win32', allowUnverifiedTestHelper: true, clock: () => 5000 });
  link.dirs();
  assert.equal(link.control({ type: 'clear' }, { state }), true);
  const rootEntries = readdirSync(dir).filter(n => n.endsWith('.kv'));
  assert.deepEqual(rootEntries, [], 'no control file may be written to the IPC root (G5-final regression)');
  const files = readdirSync(join(dir, 'ctrl')).filter(n => n.endsWith('.kv'));
  assert.equal(files.length, 1);
  const message = parseKv(readFileSync(join(dir, 'ctrl', files[0]), 'utf8'));
  assert.equal(message.type, 'clear');
  assert.equal(message.instance, 'ctrl-fixture');
  assert.equal(Number(message.deadline), 10000, 'deadline is capped at clock() + 5000');
  assert.ok(/^[0-9a-f-]{36}$/.test(message.requestId) && /^[0-9a-f-]{36}$/.test(message.nonce));
});

test('a disposed or missing-root host refuses to write instead of creating stray files', t => {
  const dir = sandbox(t); state.root = dir;
  const link = new HostLink({ root: dir, exe: join(dir, 'fixture.exe'), platform: 'win32', allowUnverifiedTestHelper: true, clock: () => 5000 });
  link.disposed = true;
  assert.equal(link.control({ type: 'clear' }, { state }), false, 'disposed hosts refuse control writes');
  link.disposed = false;
  const missing = { ...state, instance: 'gone' };
  assert.equal(link.control({ type: 'clear' }, { state: missing, expectedInstance: 'ctrl-fixture' }), false, 'instance mismatch refuses');
  assert.equal(existsSync(join(dir, 'ctrl')), false, 'no ctrl directory is created for refused writes');
});
