/** Test-only managed adapter over child_process.spawn.
 * Real Job/range semantics need the DSH subprocess service; in tests this adapter
 * provides the managed handle contract (terminate/waitForExit/done) over a direct
 * child, so the fail-closed launch guard is exercised without weakening it.
 * It accepts the DSH subprocess spec shape ({argv, cwd, ...}); waitForExit resolves
 * true only when the direct child has actually exited.
 */
import { spawn } from 'node:child_process';

export function rawManagedLauncher() {
  return spec => {
    const [exe, ...args] = spec.argv;
    const child = spawn(exe, args, { cwd: spec.cwd, stdio: 'ignore', windowsHide: true, detached: false });
    let settled = false;
    let resolveDone;
    const done = new Promise(resolve => { resolveDone = resolve; });
    child.once('exit', (code, signal) => { settled = true; resolveDone({ exitCode: code, signal: signal ?? null }); });
    child.once('error', () => { if (!settled) { settled = true; resolveDone({ exitCode: null, signal: null }); } });
    return {
      done,
      terminate: () => { try { return child.kill(); } catch { return false; } },
      waitForExit: async () => { const result = await done; return result.exitCode !== null || result.signal !== null; },
    };
  };
}
