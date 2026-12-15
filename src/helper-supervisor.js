import {
  closeSync, copyFileSync, existsSync, fsyncSync,
  mkdirSync, openSync, readSync, readFileSync, readdirSync, renameSync, rmSync,
  statSync, lstatSync, fstatSync, writeFileSync,
} from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { spawn as rawSpawn } from 'node:child_process';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { arch, platform } from 'node:process';
import { findRedirectedComponent } from './ipc-root.js';

export const HELPER_METADATA_SCHEMA_VERSION = 1;
export const HELPER_PROTOCOL_MIN = 4;
export const HELPER_PROTOCOL_MAX = 4;
export const HELPER_METADATA_FILE = 'dsh-notifier-host.metadata.json';
const MAX_HELPER_BYTES = 256 * 1024 * 1024;
const HASH_RE = /^[0-9a-f]{64}$/i;
const VERSION_RE = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}$/;
const ARCHES = new Set(['anycpu', 'x64', 'ia32', 'arm64']);
const PLATFORMS = new Set(['win32', 'darwin', 'linux']);

/**
 * Provenance is a file-hash statement about the build inputs. It is deliberately never
 * consulted for trust: the package-shipped metadata hash remains the only trust root.
 * Malformed provenance degrades to null instead of rejecting an otherwise valid helper.
 */
function parseProvenance(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.schemaVersion !== 1) return null;
  if (value.trust !== 'file-hash-only' || !text(value.toolchain, 96)) return null;
  const sources = value.sources;
  if (!sources || typeof sources !== 'object' || Array.isArray(sources)) return null;
  const entries = Object.entries(sources);
  if (entries.length < 1 || entries.length > 64) return null;
  const copy = {};
  for (const [name, digest] of entries) {
    if (!/^[A-Za-z0-9._/-]{1,200}$/.test(name) || name.includes('..') || name.startsWith('/')) return null;
    if (typeof digest !== 'string' || !HASH_RE.test(digest)) return null;
    copy[name] = digest.toUpperCase();
  }
  return Object.freeze({ schemaVersion: 1, trust: 'file-hash-only', toolchain: value.toolchain, sources: Object.freeze(copy) });
}

const text = (value, max = 256) => typeof value === 'string' && value.length <= max ? value : '';
const int = value => Number.isSafeInteger(value) && value >= 0;
const canonical = value => resolve(value).toLowerCase();
const samePath = (a, b) => canonical(a) === canonical(b);

function within(root, target) {
  const base = canonical(root);
  const child = canonical(target);
  const rel = relative(base, child);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + requireSeparator()) && !isAbsolute(rel));
}
function requireSeparator() { return process.platform === 'win32' ? '\\' : '/'; }
function boundedPath(root, target) {
  return within(root, target) ? resolve(target) : '';
}

export class SupervisorError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'SupervisorError';
    this.code = code;
    this.details = details;
  }
}

function hashFromFd(fd, file, size) {
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(Math.min(1024 * 1024, Math.max(4096, size)));
  let offset = 0;
  while (offset < size) {
    const count = readSync(fd, buffer, 0, Math.min(buffer.length, size - offset), offset);
    if (count <= 0) throw new SupervisorError('HELPER_READ_FAILED', 'Helper could not be read completely', { file, offset });
    hash.update(buffer.subarray(0, count));
    offset += count;
  }
  return hash.digest('hex').toUpperCase();
}

/** Open once, require a regular non-redirected file, and return the handle with its identity. */
function openRegular(file, maxBytes) {
  let info;
  try { info = lstatSync(file); }
  catch (error) { throw new SupervisorError(error.code === 'ENOENT' ? 'HELPER_MISSING' : 'HELPER_READ_FAILED', 'Helper cannot be inspected', { file, code: error.code }); }
  if (!info.isFile() || info.isSymbolicLink()) throw new SupervisorError('HELPER_NOT_REGULAR_FILE', 'Helper is not a regular file', { file });
  const fd = openSync(file, 'r');
  try {
    const opened = fstatSync(fd);
    if (!opened.isFile()) throw new SupervisorError('HELPER_NOT_REGULAR_FILE', 'Helper is not a regular file', { file });
    if (!int(opened.size) || opened.size <= 0 || opened.size > maxBytes) throw new SupervisorError('HELPER_SIZE_INVALID', 'Helper size is outside the allowed bound', { file, size: opened.size });
    return { fd, info: opened };
  } catch (error) { try { closeSync(fd); } catch {} throw error; }
}

export function sha256File(file, { maxBytes = MAX_HELPER_BYTES } = {}) {
  const opened = openRegular(file, maxBytes);
  try { return { sha256: hashFromFd(opened.fd, file, opened.info.size), size: opened.info.size }; }
  finally { closeSync(opened.fd); }
}

/**
 * Validate length, architecture and digest from a single opened handle so the bytes that
 * were checked are the bytes that were hashed. A change during validation fails closed.
 */
export function inspectAndHashHelper(file, { maxBytes = MAX_HELPER_BYTES } = {}) {
  const opened = openRegular(file, maxBytes);
  try {
    const before = opened.info;
    const pe = inspectPeFromFd(opened.fd, file);
    const sha256 = hashFromFd(opened.fd, file, before.size);
    const after = fstatSync(opened.fd);
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ino !== before.ino) {
      throw new SupervisorError('HELPER_CHANGED_DURING_VALIDATION', 'Helper changed while it was being validated', { file });
    }
    return { pe, sha256, size: before.size };
  } finally { closeSync(opened.fd); }
}

export function parseHelperMetadata(value, { source = '<metadata>' } = {}) {
  let metadata = value;
  if (typeof value === 'string') {
    const sourceText = value.replace(/^\uFEFF/, '');
    try { metadata = JSON.parse(sourceText); } catch { throw new SupervisorError('METADATA_INVALID_JSON', 'Helper metadata is not valid JSON', { source }); }
  }
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new SupervisorError('METADATA_INVALID', 'Helper metadata must be an object', { source });
  const protocol = metadata.protocol;
  if (metadata.schemaVersion !== HELPER_METADATA_SCHEMA_VERSION
      || !VERSION_RE.test(metadata.pluginVersion || '')
      || !VERSION_RE.test(metadata.helperVersion || '')
      || !protocol || !int(protocol.min) || !int(protocol.max) || protocol.min > protocol.max
      || !PLATFORMS.has(metadata.platform) || !ARCHES.has(metadata.architecture)
      || !text(metadata.executable, 160) || basename(metadata.executable) !== metadata.executable
      || extname(metadata.executable).toLowerCase() !== '.exe'
      || !HASH_RE.test(metadata.sha256 || '') || !int(metadata.size) || metadata.size <= 0 || metadata.size > MAX_HELPER_BYTES) {
    throw new SupervisorError('METADATA_INVALID', 'Helper metadata fields are invalid', { source });
  }
  return Object.freeze({
    schemaVersion: HELPER_METADATA_SCHEMA_VERSION,
    pluginVersion: metadata.pluginVersion,
    helperVersion: metadata.helperVersion,
    protocol: Object.freeze({ min: protocol.min, max: protocol.max }),
    platform: metadata.platform,
    architecture: metadata.architecture,
    executable: metadata.executable,
    sha256: metadata.sha256.toUpperCase(),
    size: metadata.size,
    provenance: parseProvenance(metadata.provenance),
  });
}

function inspectPeFromFd(fd, file) {
  const readAt = (offset, length) => {
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 0 || length > 65536) throw new SupervisorError('HELPER_PE_INVALID', 'Helper PE offset is invalid', { file });
    const buffer = Buffer.alloc(length);
    let done = 0;
    while (done < length) {
      const count = readSync(fd, buffer, done, length - done, offset + done);
      if (count <= 0) throw new SupervisorError('HELPER_PE_TRUNCATED', 'Helper PE file is truncated', { file, offset, length });
      done += count;
    }
    return buffer;
  };
  {
    if (readAt(0, 2).toString('ascii') !== 'MZ') throw new SupervisorError('HELPER_PE_INVALID', 'Helper is not a PE executable', { file });
    const peOffset = readAt(0x3c, 4).readUInt32LE(0);
    const header = readAt(peOffset, 24);
    if (header.toString('ascii', 0, 4) !== 'PE\0\0') throw new SupervisorError('HELPER_PE_INVALID', 'Helper PE signature is invalid', { file });
    const machine = header.readUInt16LE(4), sections = header.readUInt16LE(6), optionalSize = header.readUInt16LE(20);
    const optionalOffset = peOffset + 24;
    const optional = readAt(optionalOffset, optionalSize);
    const magic = optional.readUInt16LE(0);
    if (magic !== 0x10b && magic !== 0x20b) throw new SupervisorError('HELPER_PE_INVALID', 'Helper optional header is not PE32/PE32+', { file, magic });
    if (machine !== 0x14c || magic !== 0x10b) return { architecture: machine === 0x8664 ? 'x64' : machine === 0xaa64 ? 'arm64' : `machine-${machine.toString(16)}`, corFlags: null, ilOnly: false };
    const directoryOffset = magic === 0x10b ? 96 : 112;
    const cliDirectory = optionalOffset + directoryOffset + 14 * 8;
    const cli = readAt(cliDirectory, 8);
    const cliRva = cli.readUInt32LE(0);
    if (!cliRva) throw new SupervisorError('HELPER_CLR_MISSING', 'AnyCPU Helper is missing a CLR header', { file });
    const sectionOffset = optionalOffset + optionalSize;
    const table = readAt(sectionOffset, sections * 40);
    let cliFileOffset = -1;
    for (let index = 0; index < sections; index++) {
      const at = index * 40;
      const virtualSize = table.readUInt32LE(at + 8);
      const virtualAddress = table.readUInt32LE(at + 12);
      const rawSize = table.readUInt32LE(at + 16);
      const rawPointer = table.readUInt32LE(at + 20);
      const span = Math.max(virtualSize, rawSize);
      if (cliRva >= virtualAddress && cliRva < virtualAddress + span) {
        const candidate = rawPointer + cliRva - virtualAddress;
        if (candidate >= rawPointer && candidate + 20 <= rawPointer + rawSize) cliFileOffset = candidate;
        break;
      }
    }
    if (cliFileOffset < 0) throw new SupervisorError('HELPER_CLR_INVALID', 'CLR header does not map to a PE section', { file });
    const clr = readAt(cliFileOffset, 20);
    const corFlags = clr.readUInt32LE(16);
    const ilOnly = (corFlags & 0x1) !== 0;
    const required32 = (corFlags & 0x2) !== 0;
    const preferred32 = (corFlags & 0x20000) !== 0;
    return { architecture: ilOnly && !required32 && !preferred32 ? 'anycpu' : 'x86', corFlags, ilOnly, required32, preferred32 };
  }
}

export function inspectPeArchitecture(file) {
  const fd = openSync(file, 'r');
  try { return inspectPeFromFd(fd, file); } finally { closeSync(fd); }
}

export function validateHelperArtifact(executable, metadata, {
  expectedPlatform = platform,
  expectedArchitecture = arch,
  protocolVersion = HELPER_PROTOCOL_MAX,
  expectedExecutable,
  trustedHash,
} = {}) {
  const file = resolve(executable);
  let meta;
  try { meta = parseHelperMetadata(metadata, { source: file }); }
  catch (error) { return { ok: false, code: error.code || 'METADATA_INVALID', reason: error.message, file }; }
  if (meta.platform !== expectedPlatform) return { ok: false, code: 'HELPER_PLATFORM_MISMATCH', reason: 'Helper platform does not match runtime', file, metadata: meta };
  if (!existsSync(file)) return { ok: false, code: 'HELPER_MISSING', reason: 'Helper executable is missing', file, metadata: meta };
  let artifact;
  try { artifact = inspectAndHashHelper(file); }
  catch (error) { return { ok: false, code: error.code || 'HELPER_READ_FAILED', reason: error.message, file, metadata: meta }; }
  const pe = artifact.pe;
  if (pe.architecture !== meta.architecture) return { ok: false, code: 'HELPER_ARCHITECTURE_MISMATCH', reason: 'Helper PE/CLR architecture does not match metadata', file, metadata: meta, pe };
  if (meta.architecture === 'anycpu' && (!pe.ilOnly || pe.required32 || pe.preferred32)) return { ok: false, code: 'HELPER_ANYCPU_FLAGS_INVALID', reason: 'AnyCPU Helper has incompatible CLR flags', file, metadata: meta, pe };
  if (meta.architecture !== 'anycpu' && meta.architecture !== expectedArchitecture) return { ok: false, code: 'HELPER_ARCHITECTURE_MISMATCH', reason: 'Helper architecture does not match runtime', file, metadata: meta, pe };
  if (!int(protocolVersion) || protocolVersion < meta.protocol.min || protocolVersion > meta.protocol.max) {
    return { ok: false, code: 'HELPER_PROTOCOL_MISMATCH', reason: 'Helper protocol range does not include runtime protocol', file, metadata: meta };
  }
  if (expectedExecutable && basename(expectedExecutable) !== meta.executable) return { ok: false, code: 'HELPER_NAME_MISMATCH', reason: 'Helper executable name does not match metadata', file, metadata: meta };
  const digest = { sha256: artifact.sha256, size: artifact.size };
  if (digest.size !== meta.size) return { ok: false, code: 'HELPER_SIZE_MISMATCH', reason: 'Helper size does not match metadata', file, metadata: meta, digest };
  if (digest.sha256 !== meta.sha256) return { ok: false, code: 'HELPER_HASH_MISMATCH', reason: 'Helper SHA-256 does not match metadata', file, metadata: meta, digest };
  if (trustedHash && digest.sha256 !== String(trustedHash).toUpperCase()) return { ok: false, code: 'HELPER_NOT_TRUSTED', reason: 'Helper hash is not in the trusted release manifest', file, metadata: meta, digest };
  return { ok: true, file, metadata: meta, digest };
}

function atomicWrite(file, value) {
  const target = resolve(file);
  mkdirSync(dirname(target), { recursive: true });
  const tmp = `${target}.tmp-${process.pid}-${randomUUID()}`;
  let fd;
  try {
    fd = openSync(tmp, 'wx');
    writeFileSync(fd, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    fsyncSync(fd);
    closeSync(fd); fd = undefined;
    renameSync(tmp, target);
  } finally {
    if (fd !== undefined) { try { closeSync(fd); } catch {} }
    try { rmSync(tmp, { force: true }); } catch {}
  }
}

function safeVersionDir(root, meta, suffix = '') {
  const safe = `${meta.helperVersion}-${meta.sha256.slice(0, 16)}${suffix}`;
  return join(root, `v${safe}`);
}

export function createWindowsProcessPathInspector(subprocess, { powershellPath, timeoutMs = 5000 } = {}) {
  const ps = powershellPath || join(process.env.WINDIR || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = '$p=Get-CimInstance Win32_Process -Filter "ProcessId={PID}"; if($null -eq $p){exit 3}; [Console]::Out.Write($p.ExecutablePath)';
  return pid => {
    if (!Number.isSafeInteger(pid) || pid <= 0) return Promise.reject(new SupervisorError('PROCESS_PID_INVALID', 'Helper process PID is invalid', { pid }));
    if (subprocess && typeof subprocess.spawn === 'function') {
      let handle;
      try {
        handle = subprocess.spawn({
          argv: [ps, '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script.replace('{PID}', String(pid))],
          cwd: dirname(ps), graceMs: 500,
          stdio: { stdin: 'ignore', stdout: { maxBytes: 4096 }, stderr: { maxBytes: 4096 } },
        });
      } catch (error) { return Promise.reject(new SupervisorError('PROCESS_INSPECTOR_START_FAILED', error.message, { pid })); }
      return collectManagedInspector(handle, pid, timeoutMs);
    }
    if (typeof subprocess === 'function') {
      return Promise.resolve(subprocess(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script.replace('{PID}', String(pid))]))
        .then(child => collectManagedInspector(child, pid, timeoutMs));
    }
    return new Promise((resolvePath, rejectPath) => {
      let child;
      try {
        child = rawSpawn(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script.replace('{PID}', String(pid))], {
          stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, shell: false,
        });
      } catch (error) { rejectPath(new SupervisorError('PROCESS_INSPECTOR_START_FAILED', error.message, { pid })); return; }
      collectRawInspector(child, pid, timeoutMs).then(resolvePath, rejectPath);
    });
  };
}
function boundedString(value, max = 4096) { return String(value || '').slice(0, max); }
function collectRawInspector(child, pid, timeoutMs) {
  let out = '', err = '', settled = false;
  child.stdout?.on('data', chunk => { out += boundedString(chunk); out = out.slice(-4096); });
  child.stderr?.on('data', chunk => { err += boundedString(chunk); err = err.slice(-4096); });
  return new Promise((resolvePath, rejectPath) => {
    const timer = setTimeout(() => { try { child.kill?.(); } catch {} finish(new SupervisorError('PROCESS_INSPECTOR_TIMEOUT', 'Helper process path inspection timed out', { pid }), false); }, timeoutMs);
    const finish = (error, ok) => { if (settled) return; settled = true; clearTimeout(timer); if (error) rejectPath(error); else resolvePath(out.trim()); };
    child.once('error', error => finish(new SupervisorError('PROCESS_INSPECTOR_FAILED', error.message, { pid, stderr: err }), false));
    child.once('exit', code => {
      if (code !== 0) finish(new SupervisorError('PROCESS_PATH_UNVERIFIED', 'Helper process path could not be verified', { pid, code, stderr: err }), false);
      else if (!/^([A-Za-z]:[\\/]|\\\\)/.test(out.trim())) finish(new SupervisorError('PROCESS_PATH_UNVERIFIED', 'Helper process returned no absolute path', { pid, stderr: err }), false);
      else finish(null, true);
    });
  });
}
function collectManagedInspector(child, pid, timeoutMs) {
  if (!child || typeof child.then === 'function') return Promise.reject(new SupervisorError('PROCESS_INSPECTOR_FAILED', 'Managed inspector did not return a child handle', { pid }));
  let settled = false, out = '', err = '';
  const read = (name, value) => {
    if (value === undefined) return;
    if (typeof value?.readFrom === 'function') { try { const part = value.readFrom(0); if (name === 'stdout') out = part.text; else err = part.text; } catch {} }
    else if (typeof value === 'string') { if (name === 'stdout') out = value; else err = value; }
  };
  const done = Promise.resolve(child.done).then(result => { read('stdout', child.collected?.stdout); read('stderr', child.collected?.stderr); if (result?.exitCode !== 0) throw new SupervisorError('PROCESS_PATH_UNVERIFIED', 'Helper process path could not be verified', { pid, result, stderr: boundedString(err) }); const path = boundedString(out).trim(); if (!/^([A-Za-z]:[\\/]|\\\\)/.test(path)) throw new SupervisorError('PROCESS_PATH_UNVERIFIED', 'Helper process returned no absolute path', { pid, stderr: boundedString(err) }); return path; });
  const timeout = new Promise((_, reject) => setTimeout(() => { try { child.terminate?.(); child.kill?.(); } catch {} reject(new SupervisorError('PROCESS_INSPECTOR_TIMEOUT', 'Helper process path inspection timed out', { pid })); }, timeoutMs));
  return Promise.race([done, timeout]).finally(() => { settled = true; });
}

export class HelperSupervisor {
  constructor({
    bundledPath,
    metadataPath = join(dirname(bundledPath), HELPER_METADATA_FILE),
    installRoot,
    protocolVersion = HELPER_PROTOCOL_MAX,
    expectedPlatform = platform,
    expectedArchitecture = arch,
    trustedManifestPath,
    inspectProcessPath,
    clock = Date.now,
    log = () => {},
  } = {}) {
    if (!bundledPath || !installRoot) throw new TypeError('HelperSupervisor requires bundledPath and installRoot');
    this.bundledPath = resolve(bundledPath);
    this.metadataPath = resolve(metadataPath);
    this.installRoot = resolve(installRoot);
    this.activePath = join(this.installRoot, 'active.json');
    this.trustIndexPath = join(this.installRoot, 'trusted-index.json');
    this.diagnosticsPath = join(this.installRoot, 'diagnostics.json');
    this.trustedManifestPath = trustedManifestPath ? resolve(trustedManifestPath) : this.metadataPath;
    this.protocolVersion = protocolVersion;
    this.expectedPlatform = expectedPlatform;
    this.expectedArchitecture = expectedArchitecture;
    this.inspectProcessPath = inspectProcessPath;
    this.verifiedProcesses = new Map();
    this.clock = clock;
    this.log = log;
    this.last = null;
  }

  report(status, details = {}) {
    this.last = { status, at: this.clock(), ...details };
    try { atomicWrite(this.diagnosticsPath, { schemaVersion: 1, ...this.last }); } catch (error) { try { this.log('supervisor-diagnostic-write-failed', { error: error.message }); } catch {} }
    try { this.log('supervisor-' + status, details); } catch {}
  }

  readMetadata(file = this.metadataPath) {
    return parseHelperMetadata(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''), { source: file });
  }

  readTrustedEntries() {
    const entries = [];
    const add = value => { try { entries.push(parseHelperMetadata(value, { source: this.trustedManifestPath })); } catch {} };
    try {
      const raw = JSON.parse(readFileSync(this.trustedManifestPath, 'utf8').replace(/^\uFEFF/, ''));
      if (Array.isArray(raw?.entries)) for (const value of raw.entries) add(value);
      else add(raw);
    } catch {}
    const seen = new Set();
    return entries.filter(value => !seen.has(value.sha256) && seen.add(value.sha256));
  }

  rememberTrusted(_meta) {
    // The package-shipped manifest is the only trust root. Runtime-writable
    // installation state must never authorize a fallback image.
  }

  async verifyRunningProcess(pid, expectedExecutable, { instance, inspectProcessPath = this.inspectProcessPath } = {}) {
    if (!Number.isSafeInteger(pid) || pid <= 0 || !instance || typeof instance !== 'string') {
      throw new SupervisorError('PROCESS_IDENTITY_INVALID', 'Native Host process identity is invalid', { pid, instance });
    }
    const key = `${instance}:${pid}:${canonical(expectedExecutable)}`;
    if (this.verifiedProcesses.get(key) === true) return { verified: true, cached: true, pid, instance, executable: resolve(expectedExecutable) };
    if (typeof inspectProcessPath !== 'function') throw new SupervisorError('PROCESS_INSPECTOR_UNAVAILABLE', 'Operating-system process image inspection is required', { pid, instance });
    const actual = await inspectProcessPath(pid);
    if (typeof actual !== 'string' || !samePath(actual, expectedExecutable)) {
      throw new SupervisorError('PROCESS_IMAGE_MISMATCH', 'Running Helper image path does not match the verified executable', { pid, instance, expected: resolve(expectedExecutable), actual: text(actual, 1024) });
    }
    this.verifiedProcesses.set(key, true);
    if (this.verifiedProcesses.size > 64) this.verifiedProcesses.delete(this.verifiedProcesses.keys().next().value);
    return { verified: true, cached: false, pid, instance, executable: resolve(actual) };
  }

  readActive() {
    try {
      const active = JSON.parse(readFileSync(this.activePath, 'utf8'));
      if (active?.schemaVersion !== 1 || typeof active.path !== 'string') return null;
      const file = boundedPath(this.installRoot, active.path);
      if (!file) return null;
      return { ...active, path: file };
    } catch { return null; }
  }

  validateInstalled(file, meta, trusted = true) {
    return validateHelperArtifact(file, meta, {
      expectedPlatform: this.expectedPlatform,
      expectedArchitecture: this.expectedArchitecture,
      protocolVersion: this.protocolVersion,
      expectedExecutable: file,
      trustedHash: trusted === true ? meta.sha256 : trusted,
    });
  }

  installDirectory(meta) {
    const base = safeVersionDir(this.installRoot, meta);
    try {
      const info = lstatSync(base);
      if (info.isDirectory()) return base;
    } catch {}
    return base;
  }

  async prepare() {
    mkdirSync(this.installRoot, { recursive: true });
    const redirected = findRedirectedComponent(this.installRoot);
    if (redirected) {
      const error = new SupervisorError('HELPER_ROOT_REDIRECTED', 'Helper install root chain contains a reparse point', { root: this.installRoot, component: redirected });
      this.report('failed', { code: error.code, message: error.message });
      throw error;
    }
    let sourceMeta;
    try { sourceMeta = this.readMetadata(); }
    catch (error) { this.report('failed', { code: error.code || 'METADATA_INVALID', message: error.message }); throw error; }
    const source = validateHelperArtifact(this.bundledPath, sourceMeta, {
      expectedPlatform: this.expectedPlatform,
      expectedArchitecture: this.expectedArchitecture,
      protocolVersion: this.protocolVersion,
      expectedExecutable: this.bundledPath,
      trustedHash: sourceMeta.sha256,
    });
    if (!source.ok) {
      const error = new SupervisorError(source.code, source.reason, source);
      this.report('failed', { code: error.code, message: error.message, file: this.bundledPath });
      throw error;
    }
    this.rememberTrusted(source.metadata);
    let finalDir = this.installDirectory(source.metadata);
    const installed = join(finalDir, source.metadata.executable);
    const installedMeta = join(finalDir, HELPER_METADATA_FILE);
    if (existsSync(installed) && existsSync(installedMeta)) {
      try {
        const candidateMeta = this.readMetadata(installedMeta);
        const checked = validateHelperArtifact(installed, candidateMeta, {
          expectedPlatform: this.expectedPlatform,
          expectedArchitecture: this.expectedArchitecture,
          protocolVersion: this.protocolVersion,
          expectedExecutable: installed,
          trustedHash: source.metadata.sha256,
        });
        if (checked.ok) {
          return { executable: installed, metadata: checked.metadata, reused: true, verified: true };
        }
      } catch {}
      // Never overwrite an invalid or locked version directory. A fresh suffix
      // leaves the prior bytes available for forensic inspection and recovery.
      finalDir = safeVersionDir(this.installRoot, source.metadata, `-${randomUUID().slice(0, 8)}`);
    }
    const stageDir = join(this.installRoot, `.staging-${process.pid}-${randomUUID()}`);
    const stageExe = join(stageDir, source.metadata.executable);
    const stageMeta = join(stageDir, HELPER_METADATA_FILE);
    try {
      mkdirSync(stageDir, { recursive: true });
      copyFileSync(this.bundledPath, stageExe);
      atomicWrite(stageMeta, source.metadata);
      const copied = validateHelperArtifact(stageExe, source.metadata, {
        expectedPlatform: this.expectedPlatform,
        expectedArchitecture: this.expectedArchitecture,
        protocolVersion: this.protocolVersion,
        expectedExecutable: stageExe,
        trustedHash: source.metadata.sha256,
      });
      if (!copied.ok) throw new SupervisorError(copied.code, copied.reason, copied);
      renameSync(stageDir, finalDir);
      this.report('prepared', { executable: join(finalDir, source.metadata.executable), metadata: source.metadata, reused: false, verified: true });
      return { executable: join(finalDir, source.metadata.executable), metadata: source.metadata, reused: false, verified: true };
    } catch (error) {
      this.report('failed', { code: error.code || 'HELPER_INSTALL_FAILED', message: error.message, file: this.bundledPath });
      throw error instanceof SupervisorError ? error : new SupervisorError('HELPER_INSTALL_FAILED', error.message, { cause: error });
    } finally { try { rmSync(stageDir, { recursive: true, force: true }); } catch {} }
  }

  activate(executable, meta) {
    const file = resolve(executable);
    if (!within(this.installRoot, file)) throw new SupervisorError('HELPER_PATH_INVALID', 'Active Helper path escapes supervisor root', { file });
    atomicWrite(this.activePath, {
      schemaVersion: 1, path: file, helperVersion: meta.helperVersion, sha256: meta.sha256,
      protocol: meta.protocol, activatedAt: this.clock(), executable: meta.executable,
    });
  }

  markStartFailure(executable, error) {
    this.report('start-failed', { executable: resolve(executable), code: error?.code || 'HELPER_START_FAILED', message: String(error?.message || error) });
  }

  verifiedFallback(excludePath) {
    const trusted = this.readTrustedEntries();
    const excluded = excludePath ? canonical(excludePath) : '';
    let names = [];
    try { names = readdirSync(this.installRoot, { withFileTypes: true }).filter(item => item.isDirectory() && /^v[0-9A-Za-z.+_-]+$/.test(item.name)).map(item => item.name); } catch { return null; }
    const candidates = [];
    for (const name of names) {
      const dir = join(this.installRoot, name);
      const metaPath = join(dir, HELPER_METADATA_FILE);
      try {
        const meta = this.readMetadata(metaPath);
        if (!trusted.some(value => value.sha256 === meta.sha256) || canonical(join(dir, meta.executable)) === excluded) continue;
        const checked = validateHelperArtifact(join(dir, meta.executable), meta, {
          expectedPlatform: this.expectedPlatform, expectedArchitecture: this.expectedArchitecture,
          protocolVersion: this.protocolVersion, expectedExecutable: join(dir, meta.executable), trustedHash: meta.sha256,
        });
        if (checked.ok) candidates.push({ executable: checked.file, metadata: checked.metadata, mtime: statSync(dir).mtimeMs });
      } catch {}
    }
    candidates.sort((a, b) => b.mtime - a.mtime);
    return candidates[0] || null;
  }

  status() {
    return { ...(this.last || { status: 'unknown' }), active: this.readActive(), installRoot: this.installRoot, protocolVersion: this.protocolVersion };
  }
}
