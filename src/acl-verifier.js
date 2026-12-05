/**
 * Windows DACL verification for the IPC root.
 *
 * The structural checks in ipc-root.js cannot prove who may write the directory.
 * This module reads the *effective* security descriptor and answers one narrow
 * question: may a principal outside {current user, SYSTEM, Administrators} write
 * or replace entries here?
 *
 * It is deliberately conservative:
 *   - any Allow ACE granting write-family rights to Everyone / Users /
 *     Authenticated Users / Interactive / a foreign user SID fails the check;
 *   - an explicit Deny is not treated as proof that the principal cannot write
 *     through another path, so it never rescues a failing Allow;
 *   - failing to read the descriptor at all is a hard failure (fail closed).
 *
 * PowerShell is used only as a read-only descriptor reader. Its output is parsed
 * as data and never executed.
 */
import { execFileSync } from 'node:child_process';

const WRITE_RIGHTS = /write|append|delete|takeownership|changepermissions|fullcontrol|modify|createfiles|createsubdirectories/i;
/** Principals that legitimately get write access next to the owning user. */
const TRUSTED_WRITERS = new Set(['S-1-5-18', 'S-1-5-32-544']);
/** Principals whose write access to a user-private channel is never acceptable. */
const FOREIGN_WRITERS = new Set([
  'S-1-1-0', 'S-1-5-32-545', 'S-1-5-11', 'S-1-5-4', 'S-1-2-0', 'S-1-5-7',
]);

export class AclVerifierError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'AclVerifierError';
    this.code = code;
    this.details = details;
  }
}

/** Convert a possibly-numeric or already-SID identity to its string form. */
const sidText = value => typeof value === 'string' && value.length > 0 ? value : '';

/**
 * Pure verdict on a descriptor snapshot. Exported so the decision can be tested
 * without touching a real filesystem or PowerShell.
 */
export function evaluateAcl(snapshot, { expectedSid } = {}) {
  if (!snapshot || typeof snapshot !== 'object') return { ok: false, code: 'acl-snapshot-invalid' };
  const access = Array.isArray(snapshot.access) ? snapshot.access : null;
  if (!access) return { ok: false, code: 'acl-access-missing' };
  const currentSid = sidText(expectedSid) || sidText(snapshot.currentSid);
  if (!currentSid) return { ok: false, code: 'acl-current-sid-unknown' };
  const owner = sidText(snapshot.owner);
  if (!owner) return { ok: false, code: 'acl-owner-unknown' };
  const offending = [];
  for (const ace of access) {
    const sid = sidText(ace?.sid);
    if (!sid) return { ok: false, code: 'acl-ace-sid-unknown' };
    if (ace.type !== 'Allow') continue;
    const rights = sidText(ace.rights);
    if (!rights) return { ok: false, code: 'acl-ace-rights-unknown' };
    if (!WRITE_RIGHTS.test(rights)) continue;
    if (sid === currentSid || TRUSTED_WRITERS.has(sid)) continue;
    offending.push({ sid, rights });
  }
  if (offending.length) return { ok: false, code: 'acl-foreign-writer', offending: offending.slice(0, 8) };
  // The owner must be the running user (or a narrower machine administrator);
  // an owner outside those principals could replace the entire tree.
  if (owner !== currentSid && !TRUSTED_WRITERS.has(owner)) {
    return { ok: false, code: 'acl-foreign-owner', owner };
  }
  return { ok: true, code: 'acl-verified', owner, currentSid };
}

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$p = $env:DSH_ACL_TARGET
$id = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$a = Get-Acl -LiteralPath $p
$o = [ordered]@{
  currentSid = $id
  ownerSid = $a.GetOwner([Security.Principal.SecurityIdentifier]).Value
  access = @($a.Access | ForEach-Object {
    [ordered]@{
      sid = $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
      rights = $_.FileSystemRights.ToString()
      type = $_.AccessControlType.ToString()
      inherited = $_.IsInherited
    }
  })
}
ConvertTo-Json -InputObject $o -Depth 6 -Compress
`;

/** Read the live descriptor. Any failure propagates as AclVerifierError. */
export function readWindowsAcl(target, { powershell = 'powershell.exe', timeoutMs = 20000 } = {}) {
  let raw;
  try {
    raw = execFileSync(powershell, ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
      env: { ...process.env, DSH_ACL_TARGET: target },
      encoding: 'utf8',
      timeout: timeoutMs,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    throw new AclVerifierError('acl-read-failed', 'Windows ACL could not be read', { cause: error?.code || 'exec-failed' });
  }
  let parsed;
  try { parsed = JSON.parse(String(raw).trim()); }
  catch { throw new AclVerifierError('acl-read-invalid', 'Windows ACL reader returned unparsable output'); }
  if (parsed && typeof parsed === 'object' && typeof parsed.ownerSid === 'string') {
    return { currentSid: parsed.currentSid, owner: parsed.ownerSid, access: parsed.access };
  }
  throw new AclVerifierError('acl-read-invalid', 'Windows ACL reader returned an unexpected shape');
}

/**
 * Verifier factory for HostLink. Windows-only; on other platforms it returns
 * undefined so the existing structural behaviour is unchanged.
 */
export function createWindowsAclVerifier({ platform = process.platform, reader = readWindowsAcl } = {}) {
  if (platform !== 'win32') return undefined;
  return function verify(target) {
    const snapshot = reader(target);
    const verdict = evaluateAcl(snapshot);
    if (!verdict.ok) throw new AclVerifierError(verdict.code, 'IPC root DACL grants write access outside the owning user', verdict);
    return { aclVerified: true, owner: verdict.owner };
  };
}
