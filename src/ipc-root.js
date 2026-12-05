/**
 * Structural checks for the local IPC root.
 *
 * The plugin's "IPC" is a directory of small KV files shared with the native Helper,
 * not a named pipe or socket. There is therefore no peer identity to authenticate: any
 * process that may write this directory may write these files. What this module can
 * establish is narrower and is all that is claimed:
 *
 *   1. the root is a real directory, not a reparse point, and no ancestor redirects it;
 *   2. callers may only use a root under a location this deployment already treats as
 *      user-private (the DSH data/home directory or the temporary root for fixtures);
 *   3. the ACL basis is reported honestly ('user-private-location' vs 'unverified');
 *   4. a deployment-supplied ACL verifier may attest the actual Windows DACL.
 *
 * It does not, and cannot, make the directory contents an authentication token.
 */
import { lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

const canonical = value => resolve(value).toLowerCase();

export class IpcRootError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'IpcRootError';
    this.code = code;
    this.details = details;
  }
}

function within(base, child) {
  const rel = relative(canonical(base), canonical(child));
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + (process.platform === 'win32' ? '\\' : '/')) && !isAbsolute(rel));
}

/** Every existing component from the volume root down to `target`, nearest last. */
function chain(target) {
  const out = [];
  let current = resolve(target);
  for (;;) {
    out.push(current);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return out.reverse();
}

/** First component that redirects elsewhere (symlink or junction), or ''. */
export function findRedirectedComponent(target) {
  for (const entry of chain(target)) {
    try {
      const info = lstatSync(entry);
      // On Windows, Node may expose a directory junction as an ordinary directory
      // (isSymbolicLink() === false). realpath is the portable second signal: a
      // redirected component resolves to a different canonical path. Hard links do
      // not change the directory path and therefore are not treated as redirects.
      if (info.isSymbolicLink()) return entry;
      const real = realpathSync.native(entry);
      if (canonical(real) !== canonical(entry)) return entry;
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw new IpcRootError('IPC_ROOT_UNREADABLE', 'IPC root component cannot be inspected', { entry, code: error.code });
    }
  }
  return '';
}

/**
 * This is a location label only. A path under a home/data directory is not evidence of
 * its effective Windows DACL, inherited ACEs, or protection against another writer.
 */
export function aclBasisFor(root) {
  const privateRoots = [homedir(), process.env.LOCALAPPDATA, process.env.APPDATA, process.env.DSH_HOME]
    .filter(value => typeof value === 'string' && value.length > 0);
  return privateRoots.some(base => within(base, root)) ? 'user-private-location' : 'unverified';
}

/**
 * Validate (and optionally create) the IPC root.
 * @param {string} root absolute candidate directory.
 * @param {object} [options]
 * @param {boolean} [options.create] create the directory tree if absent.
 * @param {string[]} [options.allowedBases] required ancestor allow-list; empty skips containment.
 * @param {boolean} [options.requirePrivate] refuse a root outside the user-private locations.
 * @param {boolean} [options.allowRedirectChain] test-only escape hatch.
 */
export function assertIpcRoot(root, { create = false, allowedBases = [], requirePrivate = false, requireAclVerified = false, aclVerifier, allowRedirectChain = false } = {}) {
  if (typeof root !== 'string' || !root.trim() || !isAbsolute(root)) {
    throw new IpcRootError('IPC_ROOT_INVALID', 'IPC root must be an absolute path', { root: String(root).slice(0, 260) });
  }
  const target = resolve(root);
  // Inspect existing ancestors before any mkdir. Creating first could follow an
  // attacker-controlled junction/symlink and only reject after writing elsewhere.
  if (!allowRedirectChain) {
    const redirected = findRedirectedComponent(target);
    if (redirected) throw new IpcRootError('IPC_ROOT_REDIRECTED', 'IPC root chain contains a reparse point', { root: target, component: redirected });
  }
  if (create) mkdirSync(target, { recursive: true });
  let info;
  try { info = lstatSync(target); }
  catch (error) {
    if (error.code === 'ENOENT') return { status: 'absent', root: target };
    throw new IpcRootError('IPC_ROOT_UNAVAILABLE', 'IPC root cannot be inspected', { root: target, code: error.code });
  }
  if (!allowRedirectChain) {
    const redirected = findRedirectedComponent(target);
    if (redirected) throw new IpcRootError('IPC_ROOT_REDIRECTED', 'IPC root chain contains a reparse point', { root: target, component: redirected });
  }
  if (!info.isDirectory()) throw new IpcRootError('IPC_ROOT_NOT_DIRECTORY', 'IPC root is not a directory', { root: target });
  if (!allowRedirectChain) {
    let real;
    try { real = realpathSync.native(target); }
    catch (error) { throw new IpcRootError('IPC_ROOT_UNRESOLVED', 'IPC root cannot be canonicalised', { root: target, code: error.code }); }
    if (canonical(real) !== canonical(target)) {
      throw new IpcRootError('IPC_ROOT_REDIRECTED', 'IPC root canonical path differs from the requested path', { root: target, real });
    }
  }
  const bases = allowedBases.filter(value => typeof value === 'string' && value.length > 0);
  if (bases.length && !bases.some(base => within(base, target))) {
    throw new IpcRootError('IPC_ROOT_OUTSIDE_ALLOWED_BASE', 'IPC root is outside every permitted base directory', { root: target, allowedBases: bases.slice(0, 8) });
  }
  const aclBasis = aclBasisFor(target);
  let aclVerified = false;
  if (typeof aclVerifier === 'function') {
    let verdict;
    try { verdict = aclVerifier(target); }
    catch (error) { throw new IpcRootError('IPC_ROOT_ACL_VERIFIER_FAILED', 'IPC root ACL verifier failed closed', { root: target, cause: error?.code || error?.message || String(error) }); }
    aclVerified = verdict === true || verdict?.aclVerified === true;
  }
  if (requirePrivate && aclBasis !== 'user-private-location') {
    throw new IpcRootError('IPC_ROOT_ACL_UNVERIFIED', 'IPC root is not inside a user-private location', { root: target, aclVerified: false });
  }
  if (requireAclVerified && !aclVerified) {
    throw new IpcRootError('IPC_ROOT_ACL_UNVERIFIED', 'IPC root Windows ACL has not been verified by the configured ACL verifier', { root: target, aclVerified: false });
  }
  return { status: 'ok', root: target, aclBasis, aclVerified };
}

/** Default bases: the deployment's own data/home tree plus the temporary root used by fixtures. */
export function defaultIpcBases({ dataDir, runtimeBase } = {}) {
  return [dataDir, runtimeBase, process.env.DSH_HOME, join(homedir(), 'AppData', 'Local'), tmpdir()]
    .filter(value => typeof value === 'string' && value.length > 0);
}
