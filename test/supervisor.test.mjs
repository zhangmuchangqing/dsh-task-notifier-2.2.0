import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { HostLink, parseKv } from '../src/hostlink.js';
import {
  HelperSupervisor, SupervisorError, parseHelperMetadata, sha256File,
  inspectPeArchitecture, validateHelperArtifact,
} from '../src/helper-supervisor.js';

function makeAnyCpuPe() {
  const b = Buffer.alloc(0x400);
  b.write('MZ', 0, 'ascii'); b.writeUInt32LE(0x80, 0x3c);
  b.write('PE\0\0', 0x80, 'binary');
  const fh = 0x84;
  b.writeUInt16LE(0x14c, fh); b.writeUInt16LE(1, fh + 2); b.writeUInt16LE(224, fh + 16);
  const oh = fh + 20;
  b.writeUInt16LE(0x10b, oh); b.writeUInt32LE(0x2000, oh + 96 + 14 * 8); b.writeUInt32LE(72, oh + 96 + 14 * 8 + 4);
  const sh = oh + 224;
  b.write('.text', sh, 'ascii'); b.writeUInt32LE(72, sh + 8); b.writeUInt32LE(0x2000, sh + 12); b.writeUInt32LE(0x200, sh + 16); b.writeUInt32LE(0x200, sh + 20);
  const clr = 0x200;
  b.writeUInt32LE(72, clr); b.writeUInt16LE(2, clr + 4); b.writeUInt16LE(5, clr + 6); b.writeUInt32LE(1, clr + 16); // ILONLY, no 32-bit flags
  return b;
}
function metadataFor(bytes, overrides = {}) {
  return {
    schemaVersion: 1, pluginVersion: '2.1.0', helperVersion: '2.1.0',
    protocol: { min: 3, max: 3 }, platform: 'win32', architecture: 'anycpu',
    executable: 'dsh-notifier-host.exe',
    sha256: createHash('sha256').update(bytes).digest('hex').toUpperCase(), size: bytes.length,
    ...overrides,
  };
}
function sandbox(t) {
  const dir = resolve(mkdtempSync(join(tmpdir(), 'notifier-supervisor-')));
  t.after(() => { assert.equal(resolve(dir), dir); assert.match(dir, /notifier-supervisor-[^\\/]+$/); rmSync(dir, { recursive: true, force: true }); });
  return dir;
}

test('PE/CLR architecture validates AnyCPU and rejects PE32 machine-only impostors', t => {
  const dir = sandbox(t), file = join(dir, 'helper.exe');
  const bytes = makeAnyCpuPe(); writeFileSync(file, bytes);
  assert.deepEqual(inspectPeArchitecture(file), { architecture: 'anycpu', corFlags: 1, ilOnly: true, required32: false, preferred32: false });
  const meta = metadataFor(bytes);
  assert.equal(validateHelperArtifact(file, meta, { expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3 }).ok, true);
  const invalid = Buffer.from(bytes); invalid.writeUInt32LE(0, 0x200 + 16); writeFileSync(file, invalid);
  assert.equal(validateHelperArtifact(file, metadataFor(invalid), { expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3 }).ok, false);
});

test('metadata hash, size, platform, architecture and protocol are enforced', t => {
  const dir = sandbox(t), file = join(dir, 'dsh-notifier-host.exe'), bytes = makeAnyCpuPe(); writeFileSync(file, bytes);
  const meta = metadataFor(bytes);
  assert.equal(validateHelperArtifact(file, meta, { expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3 }).ok, true);
  assert.equal(validateHelperArtifact(file, { ...meta, sha256: '0'.repeat(64) }, { expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3 }).code, 'HELPER_HASH_MISMATCH');
  assert.equal(validateHelperArtifact(file, { ...meta, size: meta.size + 1 }, { expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3 }).code, 'HELPER_SIZE_MISMATCH');
  assert.equal(validateHelperArtifact(file, { ...meta, platform: 'linux' }, { expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3 }).code, 'HELPER_PLATFORM_MISMATCH');
  assert.equal(validateHelperArtifact(file, { ...meta, protocol: { min: 4, max: 4 } }, { expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3 }).code, 'HELPER_PROTOCOL_MISMATCH');
  assert.deepEqual(parseHelperMetadata('\uFEFF' + JSON.stringify(meta)), parseHelperMetadata(meta));
});

test('provenance is carried as file-hash evidence, never as a trust root', t => {
  const bytes = makeAnyCpuPe();
  const provenance = {
    schemaVersion: 1, trust: 'file-hash-only', toolchain: 'csc 4.8.4084.0',
    sources: { 'host/NotifierHost.cs': 'A'.repeat(64), 'scripts/build-host.ps1': 'b'.repeat(64) },
  };
  const parsed = parseHelperMetadata(metadataFor(bytes, { provenance }));
  assert.equal(parsed.provenance.trust, 'file-hash-only');
  assert.deepEqual(parsed.provenance.sources, { 'host/NotifierHost.cs': 'A'.repeat(64), 'scripts/build-host.ps1': 'B'.repeat(64) });
  // Compatibility: older packages without provenance stay valid, with no implied trust.
  assert.equal(parseHelperMetadata(metadataFor(bytes)).provenance, null);
  // Malformed provenance degrades to null instead of rejecting an intact helper.
  for (const broken of [
    { ...provenance, trust: 'signed' },
    { ...provenance, sources: {} },
    { ...provenance, sources: { '../escape.cs': 'A'.repeat(64) } },
    { ...provenance, sources: { 'host/NotifierHost.cs': 'not-a-hash' } },
    { ...provenance, toolchain: '' },
  ]) assert.equal(parseHelperMetadata(metadataFor(bytes, { provenance: broken })).provenance, null);
  // Provenance never substitutes for the binary hash that is actually enforced.
  const dir = sandbox(t), file = join(dir, 'dsh-notifier-host.exe');
  writeFileSync(file, Buffer.concat([bytes, Buffer.from([0])]));
  assert.equal(validateHelperArtifact(file, metadataFor(bytes, { provenance }), { expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3 }).code, 'HELPER_SIZE_MISMATCH');
});

test('Supervisor installs versioned hash directory atomically but does not activate before process verification', async t => {
  const dir = sandbox(t), bundle = join(dir, 'bundle'), install = join(dir, 'local', 'versions');
  mkdirSync(bundle, { recursive: true });
  const bytes = makeAnyCpuPe(), exe = join(bundle, 'dsh-notifier-host.exe'), metaPath = join(bundle, 'dsh-notifier-host.metadata.json'), meta = metadataFor(bytes);
  writeFileSync(exe, bytes); writeFileSync(metaPath, '\uFEFF' + JSON.stringify(meta), 'utf8');
  const supervisor = new HelperSupervisor({ bundledPath: exe, metadataPath: metaPath, trustedManifestPath: metaPath, installRoot: install, expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3 });
  const prepared = await supervisor.prepare();
  assert.equal(prepared.verified, true); assert.equal(prepared.metadata.sha256, sha256File(prepared.executable).sha256);
  assert.equal(supervisor.readActive(), null);
  supervisor.activate(prepared.executable, prepared.metadata);
  assert.equal(supervisor.readActive().path, prepared.executable);
  const same = await supervisor.prepare(); assert.equal(same.reused, true);
});

test('fallback requires a package-trusted release hash, not self-asserted local metadata', t => {
  const dir = sandbox(t), bundle = join(dir, 'bundle'), install = join(dir, 'install'); mkdirSync(bundle, { recursive: true }); mkdirSync(install, { recursive: true });
  const bytes = makeAnyCpuPe(), exe = join(bundle, 'dsh-notifier-host.exe'), metaPath = join(bundle, 'dsh-notifier-host.metadata.json'), meta = metadataFor(bytes);
  writeFileSync(exe, bytes); writeFileSync(metaPath, JSON.stringify(meta));
  const rogue = join(install, 'v1.0.0-' + 'B'.repeat(16)); mkdirSync(rogue, { recursive: true });
  const other = Buffer.from(bytes); other[0x220] = 1;
  writeFileSync(join(rogue, meta.executable), other);
  writeFileSync(join(rogue, 'dsh-notifier-host.metadata.json'), JSON.stringify(metadataFor(other, { helperVersion: '1.0.0', pluginVersion: '1.0.0' })));
  const supervisor = new HelperSupervisor({ bundledPath: exe, metadataPath: metaPath, trustedManifestPath: metaPath, installRoot: install, expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3 });
  assert.equal(supervisor.verifiedFallback(exe), null);
});

test('HostLink reports atomic enqueue separately from paint and ignores observer failure', async t => {
  const dir = sandbox(t), exe = join(dir, 'fixture.exe'); writeFileSync(exe, 'not executed');
  const state = { pid: 1, instance: 'fixture-instance', protocol: 3, root: dir };
  const logs = [];
  const link = new HostLink({ root: dir, exe, platform: 'win32', allowUnverifiedTestHelper: true, clock: () => 1000, log: name => logs.push(name) });
  link.dirs(); link.ready = async () => state;
  let receiptCalls = 0, fact;
  link.waitReceipt = async id => { receiptCalls++; return { id, shown: true, instance: state.instance, shownAt: 1200 }; };
  const result = await link.show({ id: 'notice-1', key: 'k', title: 'test', detail: '' }, { onEnqueued: value => { fact = value; } });
  assert.deepEqual(fact, { id: 'notice-1', instance: 'fixture-instance', at: 1000 });
  assert.equal(receiptCalls, 1); assert.equal(result.shown, true);
  const second = await link.show({ id: 'notice-2', key: 'k', title: 'test', detail: '' }, { onEnqueued: () => { throw Error('history locked'); } });
  assert.equal(second.shown, true); assert.ok(logs.includes('enqueue-observer-failed'));
});

test('HostLink controls bind expected instance and cap a shared absolute deadline', t => {
  const dir = sandbox(t), exe = join(dir, 'fixture.exe'); writeFileSync(exe, 'not executed');
  const state = { pid: 1, instance: 'expected', protocol: 3, root: dir };
  const link = new HostLink({ root: dir, exe, platform: 'win32', allowUnverifiedTestHelper: true, clock: () => 1000 });
  link.dirs();
  assert.equal(link.control({ type: 'dismiss', id: 'n' }, { state, expectedInstance: 'stale', deadline: 5000 }), false);
  assert.equal(link.control({ type: 'dismiss', id: 'n' }, { state, expectedInstance: 'expected', deadline: 9000 }), true);
  const files = readdirSync(join(dir, 'ctrl'));
  assert.equal(files.length, 1);
  const message = parseKv(readFileSync(join(dir, 'ctrl', files[0]), 'utf8'));
  assert.equal(message.instance, 'expected'); assert.equal(Number(message.deadline), 6000);
});

test('OS process path inspection fails closed and caches only successful exact attestations', async t => {
  const dir = sandbox(t), bytes = makeAnyCpuPe(), exe = join(dir, 'dsh-notifier-host.exe'), metaPath = join(dir, 'dsh-notifier-host.metadata.json');
  writeFileSync(exe, bytes); const meta = metadataFor(bytes); writeFileSync(metaPath, JSON.stringify(meta));
  let queries = 0;
  const supervisor = new HelperSupervisor({ bundledPath: exe, metadataPath: metaPath, trustedManifestPath: metaPath, installRoot: join(dir, 'install'), expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3 });
  await assert.rejects(supervisor.verifyRunningProcess(42, exe, { instance: 'instance' }), e => e.code === 'PROCESS_INSPECTOR_UNAVAILABLE');
  supervisor.inspectProcessPath = async () => { queries++; return exe; };
  assert.equal((await supervisor.verifyRunningProcess(42, exe, { instance: 'instance' })).verified, true);
  assert.equal((await supervisor.verifyRunningProcess(42, exe, { instance: 'instance' })).cached, true);
  assert.equal(queries, 1);
  const mismatch = new HelperSupervisor({ bundledPath: exe, metadataPath: metaPath, installRoot: join(dir, 'other'), expectedPlatform: 'win32', expectedArchitecture: 'x64', protocolVersion: 3, inspectProcessPath: async () => join(dir, 'rogue.exe') });
  await assert.rejects(mismatch.verifyRunningProcess(43, exe, { instance: 'other' }), e => e.code === 'PROCESS_IMAGE_MISMATCH');
});
