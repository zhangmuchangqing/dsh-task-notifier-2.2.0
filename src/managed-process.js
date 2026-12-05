/** Adapt the Host-owned process capability to HostLink's small child contract.
 * GUI helpers must use the composition's process owner rather than a raw spawn.
 * No permission override or elevation is requested here.
 */
import { EventEmitter } from 'node:events';
import { dirname } from 'node:path';

function collectDiagnostics(handle) {
  const diagnostics = {};
  for (const name of ['stdout', 'stderr']) {
    const reader = handle?.collected?.[name];
    if (!reader || typeof reader.readFrom !== 'function') continue;
    try {
      const result = reader.readFrom(0);
      diagnostics[name] = { text: String(result.text || '').slice(-8192), truncated: result.lossy === true, spillPath: result.spillPath };
    } catch (error) { diagnostics[name] = { text: '', error: error.message }; }
  }
  return diagnostics;
}

export class ManagedProcessError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ManagedProcessError';
    this.code = code;
    this.details = details;
  }
}

function requireHandle(handle) {
  if (!handle || typeof handle !== 'object' || typeof handle.terminate !== 'function'
      || typeof handle.waitForExit !== 'function' || !handle.done || typeof handle.done.then !== 'function') {
    throw new ManagedProcessError('MANAGED_HANDLE_INVALID', 'Subprocess provider returned an incomplete managed handle');
  }
  return handle;
}

export function managedLauncher(subprocess) {
  if (!subprocess || typeof subprocess.spawn !== 'function') {
    throw new ManagedProcessError('SUBPROCESS_UNAVAILABLE', 'Managed subprocess capability is required');
  }
  return (exe, args) => {
    let handle;
    try {
      handle = requireHandle(subprocess.spawn({
        argv: [exe, ...args], cwd: dirname(exe), graceMs: 1000,
        stdio: { stdin: 'ignore', stdout: { maxBytes: 4096 }, stderr: { maxBytes: 8192 } },
      }));
    } catch (error) {
      if (error instanceof ManagedProcessError) throw error;
      throw new ManagedProcessError('MANAGED_SPAWN_FAILED', error?.message || 'Managed subprocess spawn failed', { cause: error });
    }

    const child = new EventEmitter();
    child.exitCode = null;
    child.signal = null;
    child.signalCode = null;
    child.settled = false;
    // Direct command completion is not proof that descendants are gone. HostLink
    // must wait for the provider's explicit managed-range quiescence result.
    child.managedRange = true;
    child.rangeExited = false;
    child.spawnfile = exe;
    child.spawnargs = [exe, ...args];
    child.unref = () => child;
    let terminationRequested = false;
    child.kill = () => {
      if (terminationRequested) return true;
      terminationRequested = true;
      try { handle.terminate(); return true; } catch (error) {
        child.terminationError = error;
        return false;
      }
    };
    child.terminate = child.kill;
    child.waitForExit = signal => Promise.resolve().then(() => handle.waitForExit(signal)).then(value => {
      // The provider contract is deliberately strict here: only an explicit true
      // proves the entire managed range is quiescent. Undefined/false is unknown.
      if (value !== true) return false;
      child.rangeExited = true;
      return true;
    });
    void Promise.resolve(handle.done).then(result => {
      child.exitCode = result?.exitCode ?? null;
      child.signal = result?.signal ?? null;
      child.signalCode = result?.signal ?? null;
      child.settled = true;
      child.diagnostics = collectDiagnostics(handle);
      child.emit('exit', child.exitCode, child.signal);
    }, error => {
      child.failure = error;
      child.error = error;
      child.settled = true;
      child.diagnostics = collectDiagnostics(handle);
      // HostLink installs an error listener immediately after spawn. Do not let a
      // provider rejection become an unhandled EventEmitter 'error' event when a
      // caller uses this adapter directly.
      if (child.listenerCount('error') > 0) child.emit('error', error);
      child.emit('exit', null, null);
    });
    return child;
  };
}
