/** Versioned, per-profile IPC. Only a native paint receipt proves display. */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, closeSync, fstatSync, readSync, readdirSync, opendirSync, lstatSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { HelperSupervisor, SupervisorError, HELPER_METADATA_FILE, HELPER_PROTOCOL_MIN, HELPER_PROTOCOL_MAX, createWindowsProcessPathInspector } from './helper-supervisor.js';
import { PipeClient, PIPE_PROTOCOL } from './pipe-client.js';
import { assertIpcRoot, defaultIpcBases, IpcRootError } from './ipc-root.js';
const pluginDir = dirname(dirname(fileURLToPath(import.meta.url)));

// Only the packaged Windows Desktop backend can nominate its own parent.
// The Helper independently checks this process in its OS ancestry before using it.
export function desktopHostPid({platform = process.platform, argv = process.argv, exe = process.execPath,
  profileContext, pid = process.pid} = {}) {
  if (platform !== 'win32' || profileContext?.name !== 'desktop' || !Number.isSafeInteger(pid) || pid <= 0
    || !argv[1] || !argv[2] || !argv[3] || !profileContext?.dir || !profileContext?.installAnchor) return 0;
  const runtime = join(dirname(exe), 'resources', 'app.asar', 'dsh');
  const entry = join(runtime, 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'index.js');
  const anchor = join(runtime, 'node_modules', '@deepseek-ai', 'dsh', 'package.json');
  return canonical(argv[1]) === canonical(entry) && canonical(argv[2]) === canonical(runtime)
    && canonical(argv[3]) === canonical(profileContext.dir) && canonical(profileContext.installAnchor) === canonical(anchor) ? pid : 0;
}
export const HOST_EXE = process.platform === 'win32'
  ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'DSH', 'task-notifier', 'bin', 'dsh-notifier-host.exe')
  : join(pluginDir, 'bin', 'dsh-notifier-host.exe');
export const BUNDLED_HOST_EXE = join(pluginDir, 'bin', 'dsh-notifier-host.exe');
export const BUNDLED_HOST_METADATA = join(pluginDir, 'bin', HELPER_METADATA_FILE);
export const IPC_PROFILE_KEY = createHash('sha256').update(process.env.DSH_PROFILE_DIR || process.env.DSH_PROFILE || 'default').digest('hex').slice(0, 16);
const SAFE_TOKEN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/;
function defaultDshHome() {
  // The DSH desktop host sets DSH_HOME; fall back to the profile's home directory
  // (profiles/<name> -> $DSH_HOME) so user data stays beside the profile, not in %HOME%.
  if (process.env.DSH_HOME) return process.env.DSH_HOME;
  if (process.env.DSH_PROFILE_DIR) return resolve(process.env.DSH_PROFILE_DIR, '..');
  return join(homedir(), '.dsh');
}
/**
 * Runtime IPC lives inside the session working directory. A sandboxed Host may
 * restrict writes outside the workspace, and the native host process inherits
 * that restriction, so the queue/state handshake must stay in a writable root.
 */
export const DATA_DIR = process.env.DSH_NOTIFIER_DATA_DIR || join(defaultDshHome(), 'task-notifier', IPC_PROFILE_KEY);
/**
 * IPC lives in the user's data area, not beside the installed package: a read-only plugin
 * install must still work, and the package tree must not double as a trusted channel.
 */
function defaultRuntimeRoot() {
  const base = process.env.DSH_NOTIFIER_RUNTIME_DIR || join(DATA_DIR, 'ipc');
  return join(base, IPC_PROFILE_KEY, 'protocol-3');
}
export const RUNTIME_DIR = defaultRuntimeRoot();
export const PLUGIN_LOCAL_IPC = join(pluginDir, '.dsh-task-notifier');
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SAFE_EVENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,239}\.kv$/;
const CONTROL_TYPES = new Set(['clear', 'dismiss', 'reload', 'exit', 'play-sound', 'action-result']);
const shuttingDown = new Map(); // Same-process hot reload waits for the exact old instance.
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const canonical = p => resolve(p).toLowerCase();
export function parseKv(text) {
  const out = Object.create(null);
  for (const raw of String(text).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const i = raw.indexOf('=');
    if (i < 1) continue;
    out[raw.slice(0, i)] = raw.slice(i + 1).replace(/\\(\\|n)/g, (_, v) => v === 'n' ? '\n' : '\\');
  }
  return out;
}
export function stringifyKv(obj) {
  return Object.entries(obj).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => {
    if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(k)) throw Error('Invalid IPC key');
    return k + '=' + String(v).replace(/\\/g, '\\\\').replace(/\r/g, '').replace(/\n/g, '\\n');
  }).join('\n') + '\n';
}
export function writeAtomic(path, text) {
  const target = resolve(path), temp = target + '.tmp-' + randomUUID();
  try { writeFileSync(temp, text, { encoding: 'utf8', flag: 'wx' }); renameSync(temp, target); }
  finally { try { rmSync(temp, { force: true }); } catch { /* Original I/O failure wins. */ } }
}
function validEnvelopeToken(value) { return typeof value === 'string' && SAFE_TOKEN.test(value); }
function replayKey(record) {
  if (!validEnvelopeToken(record?.requestId) || !validEnvelopeToken(record?.nonce)) return '';
  return `${record.requestId}:${record.nonce}`;
}
function envelopeMatches(record, { profileKey, instance, now, requireDeadline = false } = {}) {
  if (!record || (record.profileKey !== undefined && record.profileKey !== profileKey)) return false;
  if (instance !== undefined && record.instance !== instance) return false;
  if (record.requestId !== undefined && !validEnvelopeToken(record.requestId)) return false;
  if (record.nonce !== undefined && !validEnvelopeToken(record.nonce)) return false;
  if (requireDeadline || record.deadline !== undefined) {
    const deadline = Number(record.deadline);
    if (!Number.isSafeInteger(deadline) || deadline <= now) return false;
  }
  return true;
}
function readBounded(path, max = 65536) {
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    if (size > max) throw Error('IPC file too large');
    const buf = Buffer.alloc(size);
    let used = 0;
    while (used < size) { const n = readSync(fd, buf, used, size - used, used); if (!n) break; used += n; }
    return parseKv(buf.subarray(0, used).toString('utf8'));
  } finally { closeSync(fd); }
}
function childActive(child) {
  // A managed child owns a process range. Direct-child exit is insufficient.
  if (child?.managedRange === true) return child.rangeExited !== true;
  return !!child && child.settled !== true && child.exitCode == null && child.signalCode == null && child.signal == null;
}
export async function stopOwnedProcess(child, timeoutMs = 1500) {
  if (!child) return false;
  if (typeof child.waitForExit !== 'function' && !childActive(child)) return true;
  if (childActive(child)) {
    try { if (typeof child.terminate === 'function') child.terminate(); else child.kill?.(); } catch {}
  }
  if (typeof child.waitForExit === 'function') {
    // The managed provider resolves with a boolean "whole range exited", so a fulfilled
    // promise alone is not proof: only an explicit true counts as confirmed exit.
    try { return await Promise.race([child.waitForExit().then(value => value === true), delay(timeoutMs).then(() => false)]); } catch { return false; }
  }
  if (typeof child.once !== 'function') return false;
  return Promise.race([
    new Promise(resolve => child.once('exit', () => resolve(true))),
    delay(timeoutMs).then(() => false),
  ]);
}
function abortError() { const e = Error('Notification operation cancelled'); e.name = 'AbortError'; return e; }
function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function withAbort(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const abort = () => { cleanup(); reject(abortError()); };
    const cleanup = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(promise).then(value => { cleanup(); resolve(value); }, error => { cleanup(); reject(error); });
  });
}

export class HostLink {
  constructor(options = {}) {
    const { root = RUNTIME_DIR, exe = HOST_EXE, clock = Date.now, spawnProcess = spawn, platform = process.platform,
      readyTimeoutMs = 10000, receiptTimeoutMs = 5000, shutdownTimeoutMs = 5000, isAlive = alive, log = () => {}, navigationSupported = false, pipeClientFactory, requireManagedProcess = false,
      supervisor, supervisorRoot, metadataPath = BUNDLED_HOST_METADATA, processPathInspector, protocolVersion, protocolMin = HELPER_PROTOCOL_MIN, protocolMax = HELPER_PROTOCOL_MAX,
      aclVerifier, requireAclVerified = platform === 'win32' && options.allowUnverifiedTestHelper !== true, profileKey = IPC_PROFILE_KEY } = options;
    this.root = resolve(root); this.exe = resolve(exe); this.clock = clock; this.spawnProcess = spawnProcess; this.platform = platform;
    if (typeof profileKey !== 'string' || !SAFE_TOKEN.test(profileKey)) throw new SupervisorError('IPC_PROFILE_INVALID', 'IPC profile key is invalid');
    this.profileKey = profileKey; this.aclVerifier = aclVerifier; this.requireAclVerified = requireAclVerified;
    this.readyTimeoutMs = readyTimeoutMs; this.receiptTimeoutMs = receiptTimeoutMs; this.shutdownTimeoutMs = shutdownTimeoutMs;
    this.isAlive = isAlive; this.log = log; this.launching = null; this.child = null; this.disposed = false;
    this.disposal = null; this.lastState = null; this.auditions = new Set(); this.soundControls = new Map(); this.navigationSupported = navigationSupported; this.pipeClientFactory = pipeClientFactory ?? (this.platform === 'win32' && !this.testBypass ? (o => new PipeClient(o)) : null); this.pipes = null; this.pendingControls = [];
    this.navigationSupported = navigationSupported; this.pipeClientFactory = pipeClientFactory ?? (this.platform === 'win32' && !this.testBypass ? (o => new PipeClient(o)) : null); this.pipes = null; this.pendingControls = [];
    // A managed owner is the only way to prove the Helper range exited. When the
    // deployment requires it, a raw default spawn is refused before any process starts.
    this.requireManagedProcess = requireManagedProcess === true;
    this.profileContext = options.profileContext;
    this.hasManagedLauncher = options.spawnProcess !== undefined;
    if (!Number.isSafeInteger(protocolMin) || !Number.isSafeInteger(protocolMax) || protocolMin < 1 || protocolMin > protocolMax) {
      throw new SupervisorError('HELPER_PROTOCOL_RANGE_INVALID', 'HostLink protocol range is invalid', { protocolMin, protocolMax });
    }
    this.protocolMin = protocolMin;
    this.protocolMax = protocolMax;
    this.processPathInspector = processPathInspector || (this.platform === 'win32' ? createWindowsProcessPathInspector() : null);
    const explicitTestBypass = options.supervisor === false || options.allowUnverifiedTestHelper === true;
    this.testBypass = explicitTestBypass;
    if (explicitTestBypass) {
      const tempRoot = canonical(this.root).startsWith(canonical(tmpdir()).replace(/[\\/]+$/, '') + '\\') || canonical(this.root).startsWith(canonical(tmpdir()).replace(/[\\/]+$/, '') + '/');
      if (!tempRoot || canonical(this.root) === canonical(RUNTIME_DIR) || canonical(this.exe) === canonical(HOST_EXE)) {
        throw new SupervisorError('UNSAFE_TEST_BYPASS', 'Unverified Helper fixtures require an isolated temporary root and an explicit non-production executable');
      }
      this.supervisor = null;
    } else {
      this.supervisor = supervisor || (this.platform === 'win32' ? new HelperSupervisor({
        bundledPath: BUNDLED_HOST_EXE, metadataPath, installRoot: supervisorRoot || join(dirname(HOST_EXE), 'versions'),
        protocolVersion: protocolVersion ?? this.protocolMax, expectedPlatform: this.platform, inspectProcessPath: this.processPathInspector, log,
      }) : null);
      if (this.platform === 'win32' && !this.supervisor) throw new SupervisorError('HELPER_SUPERVISOR_REQUIRED', 'Windows Helper supervision is required');
    }
    this.preparing = null;
    this.preparedHelper = null;
    this.verifiedStates = new Map();
    // STOP_REQUESTED -> PROCESS_EXITED -> RESOURCES_RELEASED, or EXIT_UNCONFIRMED.
    // Only a dead PID or a managed range-lifetime success may advance past STOP_REQUESTED.
    this.lifecycle = 'idle';
    this.lifecycleDetail = '';
    this.rootCheck = null;
    this.replayState = { ctrl: new Map(), events: new Map(), receipts: new Map() };
    this.allowedBases = defaultIpcBases({ dataDir: DATA_DIR, runtimeBase: process.env.DSH_NOTIFIER_RUNTIME_DIR });
    // Containment is enforced for the deployment's own default root. An explicitly chosen
    // root (isolated fixture, operator override) is still checked for redirection and
    // canonical stability, and its ACL basis is reported instead of being assumed.
    this.enforcesDefaultRoot = canonical(this.root) === canonical(RUNTIME_DIR);
  }
  async prepareHelper() {
    if (!this.supervisor) return { executable: this.exe, metadata: null, verified: false };
    if (!this.preparing) {
      const work = this.supervisor.prepare();
      this.preparing = work;
      work.then(value => { if (this.preparing === work) this.preparedHelper = value; }, () => { if (this.preparing === work) this.preparing = null; });
    }
    if (this.preparedHelper) return this.preparedHelper;
    return this.preparing;
  }
  report(name, data) { try { this.log(name, data); } catch { /* Logging cannot break the notification side channel. */ } }
  /**
   * Validate the IPC root before the first write in this process. Structural checks only:
   * no reparse point in the chain, canonical path stable, inside a permitted base. The ACL
   * basis is reported, never invented.
   */
  assertRoot() {
    if (this.rootCheck) return this.rootCheck;
    const envOverride = !!process.env.DSH_NOTIFIER_RUNTIME_DIR;
    const strict = !this.testBypass && this.enforcesDefaultRoot;
    try {
      this.rootCheck = assertIpcRoot(this.root, {
        create: true,
        allowedBases: strict ? this.allowedBases : [],
        requirePrivate: strict && !envOverride,
        // Enforce the real DACL on the deployment root only. Isolated fixture roots
        // legitimately inherit test-runner ACLs and are labelled, never required.
        requireAclVerified: this.requireAclVerified && !this.testBypass && this.enforcesDefaultRoot,
         aclVerifier: this.aclVerifier,
         allowRedirectChain: this.testBypass === true,
      });
    } catch (error) {
      this.rootCheck = { status: 'rejected', code: error.code || 'IPC_ROOT_INVALID', aclBasis: null };
      this.report('ipc-root-rejected', { code: this.rootCheck.code, root: this.root });
      throw error instanceof IpcRootError ? error : new IpcRootError('IPC_ROOT_INVALID', error.message, { root: this.root });
    }
    if (this.rootCheck.aclBasis !== 'user-private-location') {
      this.report('ipc-root-acl-unverified', { root: this.root, strict });
    }
    return this.rootCheck;
  }
  dirs() {
    this.assertRoot();
    for (const sub of ['queue', 'ctrl', 'events', 'receipts', 'rejected']) mkdirSync(join(this.root, sub), { recursive: true });
  }
  canNavigate() { try { return (typeof this.navigationSupported === 'function' ? this.navigationSupported() : this.navigationSupported) === true; } catch { return false; } }
  configure(cfg) {
    if (this.disposed) throw abortError();
    this.dirs();
    writeAtomic(join(this.root, 'config.kv'), stringifyKv({
      width: cfg.appearance.width, theme: cfg.appearance.followTheme ? 'auto' : cfg.appearance.theme,
      opacity: cfg.appearance.opacity, position: cfg.appearance.position, borderless: cfg.appearance.borderless ? 1 : 0,
      enabled: cfg.enabled ? 1 : 0, stackLimit: cfg.behavior.stackLimit,
      pauseOnHover: cfg.behavior.pauseOnHover ? 1 : 0, clickToOpen: cfg.behavior.clickToOpen ? 1 : 0,
      sound: cfg.sound.enabled ? 1 : 0, idleMinutes: cfg.behavior.idleMinutes, processName: 'DeepSeek Harness', navigationSupported: this.canNavigate() ? 1 : 0
    }));
    if (this.readVerifiedState()) this.control({ type: 'reload' });
  }
  readState() {
    try {
      const file = join(this.root, 'state.kv');
      if (Math.abs(this.clock() - statSync(file).mtimeMs) > 3000) return null;
      const s = readBounded(file, 65536), pid = Number(s.pid), protocol = Number(s.protocol);
      if (!Number.isSafeInteger(protocol) || protocol < this.protocolMin || protocol > this.protocolMax || !Number.isSafeInteger(pid) || pid <= 0 || !SAFE_ID.test(s.instance || '')
        || (s.profileKey !== undefined && s.profileKey !== this.profileKey)
        || canonical(s.root || '') !== canonical(this.root) || !this.isAlive(pid)) return null;
      if (!Number.isFinite(Number(s.updatedAt)) || Math.abs(this.clock() - Number(s.updatedAt)) > 3000) return null;
      const processStartTime = Number(s.processStartTime || 0);
      // A reused PID is a different process: the attested start time must still match.
      if (this.lastState && this.lastState.pid === pid && this.lastState.processStartTime && processStartTime
        && this.lastState.processStartTime !== processStartTime) return null;
      const state = { pid, instance: s.instance, protocol, helperVersion: s.helperVersion || '', processStartTime, imagePath: s.imagePath || '', root: this.root, visible: s.visible === '1', cards: Number(s.cards || 0),
        foreground: s.foreground === '1', windowKnown: s.windowKnown === '1', windowMode: s.windowMode || 'unknown', hidden: s.hidden === '1',
        trayKnown: s.trayKnown === '1', inTray: s.inTray === '1', notificationState: Number(s.notificationState || 0), updatedAt: Number(s.updatedAt),
        x: Number(s.x), y: Number(s.y), width: Number(s.width), height: Number(s.height), dpiScale: Number(s.dpiScale || 1), pumpCount: Number(s.pumpCount || 0) };
      this.lastState = state;
      return state;
    } catch { return null; }
  }
  isVerifiedState(state) {
    if (!state) return false;
    if (!this.supervisor) return this.testBypass === true;
    const key = `${state.instance}:${state.pid}:${state.processStartTime || 0}:${canonical(state.imagePath || '')}`;
    return this.verifiedStates.has(key) && this.isAlive(state.pid);
  }
  /** Instance-level attestation lookup, without re-reading state.kv. */
  isInstanceVerified(instance) {
    if (!instance) return false;
    if (!this.supervisor) return this.testBypass === true;
    const prefix = instance + ':';
    for (const key of this.verifiedStates.keys()) if (key.startsWith(prefix)) return true;
    return false;
  }
  verifiedPid(instance) {
    if (!instance) return 0;
    // Test fixtures have no supervisor attestation; they still must name the exact
    // instance and PID the fixture declared, never merely any positive PID.
    if (!this.supervisor) return this.testBypass && this.lastState && this.lastState.instance === instance ? this.lastState.pid : 0;
    const prefix = instance + ':';
    for (const key of this.verifiedStates.keys()) if (key.startsWith(prefix)) {
      const pid = Number(key.slice(prefix.length).split(':')[0]);
      return Number.isSafeInteger(pid) && pid > 0 ? pid : 0;
    }
    return 0;
  }
  lifecycleState() { return this.lifecycleDetail ? this.lifecycle + ':' + this.lifecycleDetail : this.lifecycle; }
  readVerifiedState() {
    const state = this.readState();
    if (!state || !this.isVerifiedState(state)) return null;
    return this.supervisor ? { ...state, helperVerified: true } : { ...state, helperVerified: false };
  }
  pendingExit(instance) {
    try {
      for (const name of readdirSync(join(this.root, 'ctrl')).filter(n => SAFE_EVENT.test(n)).slice(0, 256)) {
        try { const c = readBounded(join(this.root, 'ctrl', name)); if (c.type === 'exit' && envelopeMatches(c, { profileKey: this.profileKey, instance, now: this.clock(), requireDeadline: true }) && Number(c.deadline) >= this.clock()) return true; }
        catch (e) { this.report('control-read-failed', { file: name, error: String(e.message || e) }); }
      }
    } catch (e) { if (e.code !== 'ENOENT') this.report('control-list-failed', { error: e.message }); }
    return false;
  }
  async verifyState(state, expectedExecutable, expectedMetadata) {
    if (!this.supervisor) return state;
    const key = `${state.instance}:${state.pid}:${state.processStartTime || 0}:${canonical(state.imagePath || '')}`;
    const cached = this.verifiedStates.get(key);
    if (cached && this.isAlive(state.pid) && cached.protocol === state.protocol && cached.helperVersion === state.helperVersion) return state;
    const active = this.supervisor.readActive();
    const prepared = this.preparedHelper;
    let executable = expectedExecutable ? resolve(expectedExecutable) : '';
    if (!executable && state.imagePath && prepared && canonical(prepared.executable) === canonical(state.imagePath)) executable = prepared.executable;
    if (!executable && active?.path && state.imagePath && canonical(active.path) === canonical(state.imagePath)) executable = active.path;
    if (!executable) throw new SupervisorError('HELPER_ACTIVE_UNVERIFIED', 'Native state does not match a verified active or prepared Helper path', { instance: state.instance, imagePath: state.imagePath });
    const metadata = expectedMetadata || (prepared && canonical(prepared.executable) === canonical(executable) ? prepared.metadata : null) || this.supervisor.readMetadata(join(dirname(executable), HELPER_METADATA_FILE));
    const trusted = this.supervisor.readTrustedEntries().find(meta => meta.sha256 === metadata.sha256);
    if (!trusted || trusted.helperVersion !== metadata.helperVersion) throw new SupervisorError('HELPER_ACTIVE_UNTRUSTED', 'Helper hash/version is not in the package release manifest', { instance: state.instance });
    if (state.protocol < trusted.protocol.min || state.protocol > trusted.protocol.max) throw new SupervisorError('HELPER_PROTOCOL_MISMATCH', 'Native Host state protocol is outside the verified Helper metadata range', { protocol: state.protocol });
    if (!state.helperVersion || state.helperVersion !== trusted.helperVersion) throw new SupervisorError('HELPER_VERSION_MISMATCH', 'Native Host state helper version does not match verified metadata', { expected: trusted.helperVersion, actual: state.helperVersion });
    if (!state.imagePath || canonical(state.imagePath) !== canonical(executable)) throw new SupervisorError('HELPER_STATE_PATH_MISMATCH', 'Native Host state image path does not match verified executable', { expected: executable, actual: state.imagePath || '' });
    const checked = this.supervisor.validateInstalled(executable, metadata, trusted.sha256);
    if (!checked.ok) throw new SupervisorError(checked.code, checked.reason, checked);
    const attestation = await this.supervisor.verifyRunningProcess(state.pid, executable, { instance: state.instance, inspectProcessPath: this.processPathInspector });
    this.verifiedStates.set(`${state.instance}:${state.pid}:${state.processStartTime || 0}:${canonical(executable)}`, { protocol: state.protocol, helperVersion: state.helperVersion, attestation });
    if (!active || canonical(active.path) !== canonical(executable)) this.supervisor.activate(executable, metadata);
    return state;
  }
  async ready(signal) {
    if (this.disposed || signal?.aborted) throw abortError();
    if (this.platform !== 'win32') throw Error('Native notification host unavailable on this operating system');
    const barrier = shuttingDown.get(canonical(this.root));
    if (barrier) {
      try { await withAbort(barrier.promise, signal); }
      catch (e) {
        if (signal?.aborted || (barrier.pid && this.isAlive(barrier.pid))) throw e;
        if (shuttingDown.get(canonical(this.root)) === barrier) shuttingDown.delete(canonical(this.root));
      }
    }
    await this.prepareHelper();
    const deadline = Date.now() + this.shutdownTimeoutMs;
    let existing = this.readState();
    while (existing && (this.pendingExit(existing.instance) || (barrier && barrier.instance === existing.instance))) {
      if (Date.now() >= deadline) throw Error('Previous notification host is still shutting down');
      await withAbort(delay(25), signal);
      if (this.disposed) throw abortError();
      existing = this.readState();
    }
    if (this.disposed || signal?.aborted) throw abortError();
    if (existing) { await this.verifyState(existing); this.lifecycle = 'running'; return existing; }
    if (!this.launching) {
      const launching = this.start();
      this.launching = launching;
      launching.finally(() => { if (this.launching === launching) this.launching = null; }).catch(() => {});
    }
    await withAbort(this.launching, signal);
    if (this.disposed || signal?.aborted) throw abortError();
    const state = this.readState();
    if (!state || this.pendingExit(state.instance)) throw Error('Notification host is not ready');
    await this.verifyState(state);
    this.lifecycle = 'running';
    return state;
  }
  async start() {
    const prepared = await this.prepareHelper();
    const launch = async (executable, metadata) => {
      if (this.disposed) throw abortError();
      if (!existsSync(executable)) throw new SupervisorError('HELPER_MISSING', 'Notification host executable missing', { executable });
      if (this.supervisor) {
        const checked = this.supervisor.validateInstalled(executable, metadata);
        if (!checked.ok) throw new SupervisorError(checked.code, checked.reason, checked);
      }
      this.dirs();
      let child, adopted = false, startError;
      try {
      if (this.requireManagedProcess && !this.hasManagedLauncher) throw new SupervisorError('MANAGED_PROCESS_REQUIRED', 'A managed subprocess owner is required to launch the Helper; raw spawning cannot prove the process range exited');
      // Exactly one control plane must be live. When the authenticated pipe is
      // enabled the Helper ignores the file directory; otherwise the Helper must be
      // told to accept it, because it defaults to refusing unauthenticated control.
      const args = [this.root];
      const desktopOwner = this.requireManagedProcess ? desktopHostPid({ profileContext: this.profileContext }) : 0;
      if (desktopOwner) args.push('--desktop-host-pid', String(desktopOwner));
      if (!this.pipeControlEnabled()) args.push('--allow-file-control');
        child = this.spawnProcess(executable, args, { stdio: 'ignore', windowsHide: true, detached: false });
        this.child = child;
        if (child && child.spawnfile && canonical(child.spawnfile) !== canonical(executable)) throw new SupervisorError('PROCESS_IMAGE_MISMATCH', 'Spawned process path does not match verified Helper', { expected: executable, actual: child.spawnfile });
        child.once?.('error', error => { startError = error; }); child.unref?.();
        const deadline = Date.now() + this.readyTimeoutMs;
        while (Date.now() < deadline) {
          if (this.disposed) throw abortError();
          if (startError) throw new SupervisorError('HELPER_START_FAILED', startError.message, { cause: startError, executable });
          const state = this.readState();
          if (state && !this.pendingExit(state.instance)) {
            await this.verifyState(state, executable, metadata);
            if (this.supervisor) this.supervisor.activate(executable, metadata);
            adopted = true;
            this.lifecycle = 'running';
            return state;
          }
          const signal = child.signalCode || child.signal;
          if ((child.exitCode !== null && child.exitCode !== undefined) || signal) {
            if (child.exitCode !== 0 || signal) throw new SupervisorError('HELPER_EXITED', 'Notification host exited before readiness', { executable, exitCode: child.exitCode, signal, diagnostics: child.diagnostics });
            throw new SupervisorError('HELPER_EXITED_BEFORE_READY', 'Notification host exited before publishing readiness', { executable, diagnostics: child.diagnostics });
          }
          await delay(40);
        }
        throw new SupervisorError('HELPER_READINESS_TIMEOUT', 'Notification host readiness timeout', { executable, diagnostics: child.diagnostics });
      } catch (error) {
        if (child && !adopted) {
          const exited = await stopOwnedProcess(child, this.shutdownTimeoutMs);
          if (!exited) throw new SupervisorError('HELPER_PROCESS_UNREAPED', 'Owned Helper did not exit after startup failure', {cause:error});
        }
        throw error;
      }
    };
    try { return await launch(prepared.executable, prepared.metadata); }
    catch (error) {
      this.supervisor?.markStartFailure(prepared.executable, error);
      if (this.disposed || error.name === 'AbortError' || error.code === 'HELPER_PROCESS_UNREAPED') throw error;
      const fallback = this.supervisor?.verifiedFallback(prepared.executable);
      if (!fallback) throw error;
      this.report('helper-verified-fallback', { from: prepared.executable, to: fallback.executable, reason: error.message });
      try {
        this.preparedHelper = fallback;
        return await launch(fallback.executable, fallback.metadata);
      } catch (fallbackError) {
        this.supervisor.markStartFailure(fallback.executable, fallbackError);
        throw fallbackError;
      }
    }
  }
  receiptPath(id) { if (!SAFE_ID.test(id || '')) throw Error('Invalid notification id'); return join(this.root, 'receipts', id + '.kv'); }
  async waitReceipt(id, state, kind, signal) {
    const file = this.receiptPath(id), deadline = Date.now() + this.receiptTimeoutMs;
    while (Date.now() < deadline) {
      if (signal?.aborted || this.disposed) throw abortError();
      if (existsSync(file)) {
        const r = readBounded(file);
        if (!envelopeMatches(r, { profileKey: this.profileKey, instance: state.instance, now: this.clock(), requireDeadline: false }) || r.id !== id || Number(r.pid) !== state.pid) throw Error('Notification receipt identity mismatch');
        const result = { id, instance: state.instance, pid: state.pid, _receipt: id };
        if (r.type === 'failed') { const e = Error(r.error || r.reason || 'Native operation failed'); e.receipt = result; throw e; }
        if (kind === 'shown' && r.type === 'suppressed') return { ...result, shown: false, suppressed: true, reason: r.reason || 'native-policy' };
        const at = Number(r[kind + 'At']);
        if (r.type === kind && Number.isSafeInteger(at) && at > 0) return { ...result, [kind]: true, [kind + 'At']: at };
        throw Error('Invalid native ' + kind + ' receipt');
      }
      if (!this.isAlive(state.pid)) throw Error('Notification host exited before acknowledgement');
      await withAbort(delay(25), signal);
    }
    throw Error('Native ' + kind + ' acknowledgement timeout');
  }
  recoverReceipt(row) {
    if (!row?.hostInstance || !SAFE_ID.test(row.id || '')) return null;
    // A leftover receipt is evidence only for the exact process this runtime attested.
    // After a restart there is no such attestation, so the receipt stays unverified.
    const expectedPid = this.verifiedPid(row.hostInstance);
    if (!expectedPid) return null;
    try {
      const receipt = readBounded(this.receiptPath(row.id));
      const pid = Number(receipt.pid), shownAt = Number(receipt.shownAt);
      if (receipt.type !== 'shown' || !envelopeMatches(receipt, { profileKey: this.profileKey, instance: row.hostInstance, now: this.clock() }) || receipt.id !== row.id
        || pid !== expectedPid || !Number.isSafeInteger(shownAt) || shownAt <= 0) return null;
      return {id:row.id,instance:row.hostInstance,pid,shownAt};
    } catch (error) {
      if (error.code !== 'ENOENT') this.report('receipt-recovery-failed',{id:row.id,code:error.code || 'invalid-receipt'});
      return null;
    }
  }
  status() {
    const base = this.supervisor?.status();
    return {
      ...(base || {}),
      lifecycle: this.lifecycleState(),
      ipcRoot: { status: this.rootCheck?.status || 'unchecked', code: this.rootCheck?.code || '', aclBasis: this.rootCheck?.aclBasis || null },
    };
  }
  ackReceipt(receipt) {
    try {
      const path = this.receiptPath(receipt.id);
      if (!existsSync(path)) return true;
      const current = readBounded(path);
      if (current.id !== receipt.id || current.instance !== receipt.instance || (receipt.pid && Number(current.pid) !== receipt.pid)) return false;
      rmSync(path); return true;
    } catch (e) { this.report('receipt-ack-failed', { id: receipt?.id, error: e.message }); return false; }
  }
  assertQueueCapacity(bytes) {
    const queue = opendirSync(join(this.root,'queue'));
    try {
      let items = 0;
      let total = bytes;
      for (let entry; (entry = queue.readSync());) {
        if (!SAFE_EVENT.test(entry.name)) continue;
        if (++items >= 256) throw new SupervisorError('QUEUE_FULL','Notification queue is full');
        try { total += lstatSync(join(this.root,'queue',entry.name)).size; }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
        if (total > 4 * 1024 * 1024) throw new SupervisorError('QUEUE_FULL','Notification queue storage limit reached');
      }
    } finally { queue.closeSync(); }
  }
  async show(message, { signal, expectedInstance, onEnqueued } = {}) {
    const receipt = this.receiptPath(message.id);
    const state = await this.ready(signal);
    if (expectedInstance && state.instance !== expectedInstance) throw Error('Native host instance changed before enqueue');
    if (signal?.aborted || this.disposed) throw abortError();
    const file = join(this.root, 'queue', String(this.clock()).padStart(13, '0') + '-' + message.id + '.kv');
    if (existsSync(receipt)) throw Error('Notification id already delivered');
    const text = stringifyKv({ ...message, instance: state.instance, deadline: this.clock() + this.receiptTimeoutMs });
    const bytes = Buffer.byteLength(text);
    if (bytes > 32768) throw Error('Notification payload too large');
    this.assertQueueCapacity(bytes);
    writeAtomic(file, text);
    if (typeof onEnqueued === 'function') {
      const fact = { id: message.id, instance: state.instance, at: this.clock() };
      try { await onEnqueued(fact); }
      catch (error) { this.report('enqueue-observer-failed', { id: message.id, instance: state.instance, error: String(error?.message || error).slice(0, 256) }); }
    }
    try { return await this.waitReceipt(message.id, state, 'shown', signal); }
    catch (e) {
      try { rmSync(file, { force: true }); } catch (cleanup) { this.report('queue-cleanup-failed', { id: message.id, error: cleanup.message }); }
      this.control({ type: 'dismiss', id: message.id }, { state });
      throw e;
    }
  }
  control(payload, { state = this.readVerifiedState(), allowDisposed = false, expectedInstance, deadline } = {}) {
    if ((this.disposed && !allowDisposed) || !state || !CONTROL_TYPES.has(payload?.type)) return false;
    if (this.supervisor && !this.isVerifiedState(state)) return false;
    if (payload.id !== undefined && !SAFE_ID.test(payload.id)) return false;
    if (expectedInstance !== undefined && (typeof expectedInstance !== 'string' || expectedInstance !== state.instance)) return false;
    const now = this.clock();
    const suppliedDeadline = deadline === undefined ? now + 5000 : deadline;
    if (!Number.isSafeInteger(suppliedDeadline) || suppliedDeadline <= now) return false;
    // An action carries the original Native deadline, which is part of its identity.
    if (payload.type === 'action-result' && (deadline === undefined || suppliedDeadline - now > 10000)) return false;
    const effectiveDeadline = payload.type === 'action-result' ? suppliedDeadline : Math.min(suppliedDeadline, now + 5000);
    const requestId = payload.requestId || randomUUID(), nonce = payload.nonce || randomUUID();
    if (!validEnvelopeToken(requestId) || !validEnvelopeToken(nonce)) return false;
    const replay = this.replayState.ctrl, replayKeyValue = `${requestId}:${nonce}`;
    if (replay.has(replayKeyValue)) return false;
    // Protocol 4 control messages must travel on the authenticated pipe. The file
    // directory remains a data channel for queue/state/events; writing a control
    // frame there would bypass peer authentication entirely.
    if (this.usesPipeTransport(state)) {
      const delivered = this.sendPipeControl({ ...payload, deadline: effectiveDeadline });
      replay.set(replayKeyValue, effectiveDeadline);
      return delivered;
    }
    try {
      this.dirs();
      const file = join(this.root, 'ctrl', now + '-' + randomUUID() + '.kv');
      writeAtomic(file, stringifyKv({ ...payload, profileKey: this.profileKey, instance: state.instance, requestId, nonce, deadline: effectiveDeadline }));
      replay.set(replayKeyValue, effectiveDeadline);
      if (payload.type === 'play-sound') this.soundControls.set(payload.id, file);
      return true;
    } catch (e) { this.report('control-write-failed', { type: payload.type, error: e.message }); return false; }
  }
  /** Whether the authenticated control pipe is enabled for this deployment. */
  pipeControlEnabled() { return process.env.DSH_NOTIFIER_PIPE_CONTROL === '1'; }
  /**
   * True when the verified Helper speaks protocol 4 and the authenticated channel is
   * explicitly enabled. The pipe server authenticates the peer (SID + ancestry +
   * instance); until the end-to-end ack round-trip is proven, the pipe is opt-in and
   * the working file channel remains the default.
   */
  usesPipeTransport(state) {
    if (!this.pipeControlEnabled()) return false;
    return this.platform === 'win32' && !this.testBypass && this.pipeClientFactory !== null
      && state && Number(state.protocol) >= PIPE_PROTOCOL && /^[0-9a-f]{16,32}$/.test(String(state.instance || ''));
  }
  pipeClientFor(instance) {
    if (!this.pipes) this.pipes = new Map();
    let client = this.pipes.get(instance);
    if (!client) {
      client = this.pipeClientFactory({ instance, log: (name, data) => this.report(name, data) });
      this.pipes.set(instance, client);
    }
    return client;
  }
  /** Queue one authenticated control frame; the awaited ack is exposed separately. */
  sendPipeControl(fields) {
    const instance = fields.instance || this.lastState?.instance;
    if (!instance) return false;
    try {
      const client = this.pipeClientFor(instance);
      const pending = client.send(fields).then(ack => {
        if (!ack.ok) this.report('pipe-control-rejected', { type: fields.type, reason: ack.reason || '' });
        return ack;
      }).catch(error => {
        this.report('pipe-control-failed', { type: fields.type, code: error?.code || 'error' });
        return { ok: false, reason: error?.code || 'pipe-error' };
      });
      const list = this.pendingControls || (this.pendingControls = []);
      if (list.length < 64) list.push(pending);
      return true;
    } catch (error) {
      this.report('pipe-client-failed', { type: fields.type, code: error?.code || 'error' });
      return false;
    }
  }
  /** Await every queued control ack; used by dispose and by tests. */
  async drainControls() {
    const list = this.pendingControls || [];
    this.pendingControls = [];
    const results = await Promise.all(list);
    return results;
  }

  async audition(payload = {}, { signal } = {}) {
    const id = payload.id || randomUUID();
    const path = this.receiptPath(id), state = await this.ready(signal);
    if (existsSync(path)) throw Error('Sound test id already used');
    if (signal?.aborted || this.disposed) throw abortError();
    if (payload.soundFile && !['success.wav', 'error.wav', 'warn.wav'].some(name => ['', 'wood', 'leap'].some(bank => canonical(payload.soundFile) === canonical(join(this.root, 'cache', 'sound', bank, name))))) throw Error('Sound file is outside the notification sound cache');
    if (payload.systemSound && !['success', 'error', 'warn'].includes(payload.systemSound)) throw Error('Invalid system sound');
    if (!payload.soundFile && !payload.systemSound) throw Error('No sound configured for test');
    this.auditions.add(id);
    try {
      if (!this.control({ type: 'play-sound', id, soundFile: payload.soundFile || '', systemSound: payload.systemSound || '', force: 1 }, { state })) throw Error('Could not queue sound test');
      const result = await this.waitReceipt(id, state, 'played', signal);
      this.ackReceipt(result);
      return { ...result, ok: true, status: 'played' };
    } catch (e) { if (e.receipt) this.ackReceipt(e.receipt); throw e; }
    finally {
      this.auditions.delete(id);
      const controlFile = this.soundControls.get(id);
      if (controlFile) { try { rmSync(controlFile, { force: true }); } catch (e) { this.report('sound-control-cleanup-failed', { id, error: e.message }); } }
      this.soundControls.delete(id);
    }
  }
  drainEvents() {
    const out = [];
    // When an instance is attested, only its records are returned; anything else is left
    // on disk for inspection and reported instead of being trusted or deleted.
    const expected = this.lastState && this.isInstanceVerified(this.lastState.instance) ? this.lastState.instance : '';
    let foreign = 0;
    try {
      for (const name of readdirSync(join(this.root, 'events')).filter(n => SAFE_EVENT.test(n)).sort().slice(0, 200)) {
        try {
          const event = readBounded(join(this.root, 'events', name));
          if (expected && event.instance !== expected) { foreign++; continue; }
          out.push({ ...event, _file: name });
        } catch (e) { this.report('event-read-failed', { file: name, error: e.message }); }
      }
    } catch (e) { if (e.code !== 'ENOENT') this.report('event-list-failed', { error: e.message }); }
    if (foreign) this.report('foreign-event-skipped', { count: foreign, expected });
    return out;
  }
  ackEvent(event) {
    if (!SAFE_EVENT.test(event?._file || '')) return false;
    try {
      const path = join(this.root, 'events', event._file);
      if (!existsSync(path)) return true;
      const current = readBounded(path);
      // Preserve a file replaced after drain, including changes to action/attempt bindings.
      const observed = Object.entries(event).filter(([key]) => key !== '_file');
      const keys = Object.keys(current);
      if (keys.length !== observed.length || observed.some(([key, value]) => current[key] !== value)) return false;
      rmSync(path); return true;
    } catch (e) { this.report('event-ack-failed', { file: event._file, error: e.message }); return false; }
  }
  dispose() {
    if (this.disposal) return this.disposal;
    this.disposed = true;
    this.lifecycle = 'stop-requested';
    const key = canonical(this.root), entry = { instance: this.readState()?.instance || this.lastState?.instance || null, pid: this.lastState?.pid, promise: null };
    const unconfirmed = (message, details) => {
      this.lifecycle = 'exit-unconfirmed';
      this.lifecycleDetail = details?.cause?.code || 'helper-exit-unconfirmed';
      return new SupervisorError('HELPER_EXIT_UNCONFIRMED', message, details);
    };
    const ownedHandle = state => !!this.child && this.child.spawnfile && state && state.imagePath
      && canonical(this.child.spawnfile) === canonical(state.imagePath);
    this.disposal = Promise.resolve().then(async () => {
      if (this.launching) await this.launching.catch(() => {});
      let state = this.readState();
      if (!state && this.lastState && this.isAlive(this.lastState.pid)) state = this.lastState;
      // A startup already requested before disposal can publish shortly afterwards.
      const startupDeadline = Date.now() + Math.min(this.readyTimeoutMs, this.shutdownTimeoutMs);
      while (!state && childActive(this.child) && Date.now() < startupDeadline) { await delay(25); state = this.readState(); }
      if (!state) {
        if (childActive(this.child)) {
          const exited = await stopOwnedProcess(this.child, this.shutdownTimeoutMs);
          if (!exited) throw unconfirmed('Owned Helper process did not exit after bounded termination', { executable: this.child.spawnfile || '', pid: this.lastState?.pid });
        }
        this.lifecycle = 'released';
        return { closed: true, instance: null, state: 'released' };
      }
      if (this.supervisor) {
        try { await this.verifyState(state); }
        catch (error) {
          const child = this.child;
          if (child && child.spawnfile && state.imagePath && canonical(child.spawnfile) === canonical(state.imagePath)) {
            const exited = await stopOwnedProcess(child, this.shutdownTimeoutMs);
            if (!exited) throw unconfirmed('Unverified owned Helper did not exit', { imagePath: state.imagePath, pid: state.pid, cause: error });
            this.lifecycle = 'released';
            return { closed: true, instance: state.instance, unverified: true, state: 'released' };
          }
          throw new SupervisorError('HELPER_STATE_UNVERIFIED', 'Refusing to control an unverified Native process', { pid: state.pid, instance: state.instance, cause: error });
        }
      }
      entry.instance = state.instance; entry.pid = state.pid;
      const queued = this.control({ type: 'exit' }, { state, allowDisposed: true });
      if (!queued) {
        // The request never reached the Helper. Only a process we own may be terminated,
        // and only a proven exit may be reported as closed.
        if (!ownedHandle(state)) throw unconfirmed('Exit request could not be delivered and no owned process handle is available', { pid: state.pid, instance: state.instance });
        const exited = await stopOwnedProcess(this.child, this.shutdownTimeoutMs);
        if (!exited) throw unconfirmed('Owned Helper did not confirm exit after the exit request failed', { pid: state.pid, instance: state.instance });
        this.lifecycle = 'released';
        return { closed: true, instance: state.instance, state: 'released' };
      }
      const deadline = Date.now() + this.shutdownTimeoutMs;
      while (Date.now() < deadline) {
        // A different instance publishing state is NOT evidence that the old PID died.
        if (!this.isAlive(state.pid)) {
          if (this.child && typeof this.child.waitForExit === 'function') {
            const exited = await stopOwnedProcess(this.child, this.shutdownTimeoutMs);
            if (!exited) throw unconfirmed('Helper PID exited but its managed range did not confirm exit', { pid: state.pid, instance: state.instance });
          }
          this.lifecycle = 'released';
          return { closed: true, instance: state.instance, state: 'released' };
        }
        await delay(25);
      }
      if (ownedHandle(state)) {
        const exited = await stopOwnedProcess(this.child, this.shutdownTimeoutMs);
        if (exited) { this.lifecycle = 'released'; return { closed: true, instance: state.instance, state: 'released' }; }
      }
      throw unconfirmed('Native host exit was requested but not confirmed', { pid: state.pid, instance: state.instance });
    });
    entry.promise = this.disposal;
    shuttingDown.set(key, entry);
    this.disposal.then(() => { if (shuttingDown.get(key) === entry) shuttingDown.delete(key); }, e => {
      this.report('host-shutdown-failed', { code: e.code || 'shutdown-failed', instance: entry.instance });
      // Keep the rejected barrier: reusing an unconfirmed dying instance is unsafe.
    });
    return this.disposal;
  }
}
// Compatibility exports do not start a process merely by importing this module.
let shared;
// Compatibility helpers must honor the same boundary as every other caller.
const compatRequiresManaged = process.platform === 'win32' && process.env.DSH_NOTIFIER_ALLOW_RAW_SPAWN !== '1';
function link() { return shared || (shared = new HostLink({ requireManagedProcess: compatRequiresManaged })); }
export const readState = () => link().readState();
export const writeHostConfig = cfg => link().configure(cfg);
export const ensureHost = () => link().ready();
export const waitForState = () => link().ready();
export const postNotification = message => link().show(message);
export const sendControl = payload => link().control(payload);
export const drainEvents = () => link().drainEvents();
export const clearAll = () => link().control({ type: 'clear' });
export const reloadHostConfig = () => link().control({ type: 'reload' });
