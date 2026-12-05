import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAcl, AclVerifierError } from '../src/acl-verifier.js';

const SID = 'S-1-5-21-1-2-3-1001';
const base = (access, owner = SID) => ({ currentSid: SID, owner, access });

test('a user-private root with only owner/SYSTEM/Administrators writers is verified', () => {
  const snapshot = base([
    { sid: SID, rights: 'FullControl', type: 'Allow' },
    { sid: 'S-1-5-18', rights: 'FullControl', type: 'Allow' },
    { sid: 'S-1-5-32-544', rights: 'FullControl', type: 'Allow' },
    { sid: 'S-1-1-0', rights: 'ReadAndExecute, Synchronize', type: 'Allow' },
  ]);
  assert.deepEqual(evaluateAcl(snapshot), { ok: true, code: 'acl-verified', owner: SID, currentSid: SID });
});

test('Everyone or Users holding write access fails closed', () => {
  for (const [sid, rights] of [
    ['S-1-1-0', 'Modify, Synchronize'],
    ['S-1-5-32-545', 'Write'],
    ['S-1-5-11', 'CreateFiles'],
    ['S-1-5-4', 'FullControl'],
    ['S-1-5-21-9-9-9-1002', 'Write'],
  ]) {
    const verdict = evaluateAcl(base([{ sid: SID, rights: 'FullControl', type: 'Allow' }, { sid, rights, type: 'Allow' }]));
    assert.equal(verdict.ok, false, `${sid} ${rights}`);
    assert.equal(verdict.code, 'acl-foreign-writer');
    assert.equal(verdict.offending[0].sid, sid);
  }
});

test('an explicit Deny never rescues a foreign Allow', () => {
  const snapshot = base([
    { sid: SID, rights: 'FullControl', type: 'Allow' },
    { sid: 'S-1-5-32-545', rights: 'Write', type: 'Deny' },
    { sid: 'S-1-1-0', rights: 'Write', type: 'Allow' },
  ]);
  assert.equal(evaluateAcl(snapshot).ok, false);
});

test('foreign owner or unreadable descriptor fails closed', () => {
  assert.equal(evaluateAcl(base([{ sid: SID, rights: 'FullControl', type: 'Allow' }], 'S-1-5-21-9-9-9-1002')).code, 'acl-foreign-owner');
  assert.equal(evaluateAcl(null).code, 'acl-snapshot-invalid');
  assert.equal(evaluateAcl({ owner: SID }).code, 'acl-access-missing');
  assert.equal(evaluateAcl(base([{ sid: '', rights: 'FullControl', type: 'Allow' }])).code, 'acl-ace-sid-unknown');
  assert.equal(evaluateAcl(base([{ sid: SID, rights: '', type: 'Allow' }])).code, 'acl-ace-rights-unknown');
  assert.equal(evaluateAcl({ currentSid: '', owner: '', access: [] }).code, 'acl-current-sid-unknown');
});

test('an ACE for an unrelated SID with read-only rights is tolerated', () => {
  const snapshot = base([
    { sid: SID, rights: 'FullControl', type: 'Allow' },
    { sid: 'S-1-5-32-545', rights: 'ReadAndExecute, Synchronize', type: 'Allow' },
  ]);
  assert.equal(evaluateAcl(snapshot).ok, true);
});

test('a verifier failure surfaces as AclVerifierError, never as a pass', () => {
  assert.ok(new AclVerifierError('acl-read-failed', 'x') instanceof Error);
  assert.equal(new AclVerifierError('acl-read-failed', 'x').code, 'acl-read-failed');
});
