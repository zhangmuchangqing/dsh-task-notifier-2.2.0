import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const probe = readFileSync(join(root, 'host', 'WindowProbe.cs'), 'utf8');
const host = readFileSync(join(root, 'host', 'NotifierHost.cs'), 'utf8');

test('G5-E policy is strict and complete tuple based', () => {
  assert.match(probe, /class WindowTrustPolicy/);
  assert.match(probe, /expected\.ExpectedStartTime <= 0/);
  assert.match(probe, /String\.IsNullOrEmpty\(expected\.UserIdentity\)/);
  assert.match(probe, /HasCompleteTuple\(WindowBindingData binding\)/);
  assert.match(probe, /CanAuthorizeDangerousAction\(\)/);
});

test('G5-E DshWindow dangerous probes fail closed without trusted binding', () => {
  assert.match(probe, /public static IntPtr Find\(\)[\s\S]*?if \(!CanAuthorizeDangerousAction\(\)\) return IntPtr\.Zero/);
  assert.match(probe, /public static FocusOperation FocusAsync[\s\S]*?FocusOperation\.Blocked\(completed, "window-binding-untrusted"\)/);
  assert.match(probe, /internal static FocusOperation Blocked/);
});

test('G5-E RaiseOpen rejects before focus or navigation', () => {
  assert.match(host, /public void RaiseOpen\(Card card\)[\s\S]*?if \(!DshWindow\.CanAuthorizeDangerousAction\(\)\)/);
  const raiseOpen = host.slice(host.indexOf('public void RaiseOpen(Card card)'));
  const guard = raiseOpen.indexOf('if (!DshWindow.CanAuthorizeDangerousAction())');
  const focus = raiseOpen.indexOf('DshWindow.FocusAsync');
  assert.ok(guard >= 0 && focus > guard, 'policy guard must precede FocusAsync');
  assert.match(raiseOpen.slice(guard, focus), /window-binding-untrusted/);
});

test('G5-E explicit TargetPid is not itself a trust source', () => {
  assert.match(probe, /process names cannot prove profile, session, creation-time or user/);
  assert.match(probe, /ancestor\.Created > previous\.Created/);
  assert.match(probe, /owner\.Session == ancestor\.Session[\s\S]*?owner\.Sid == ancestor\.Sid/);
  assert.match(probe, /HasTrustedBinding && IsCurrent\(boundHost\) && IsCurrent\(desktopOwner\)/);
  assert.match(probe, /pid != desktopOwner\.Pid/);
  assert.match(probe, /enumerated && count == 1 \? found : IntPtr\.Zero/);
  assert.doesNotMatch(probe, /dsh:\/\/open/);
});

test('remediation: every open affordance is gated by OpenAvailable, not promised', () => {
  assert.match(host, /public bool OpenAvailable \{ get \{ return ClickToOpen && DshWindow\.CanAuthorizeDangerousAction\(\); \} \}/);
  // Button enable in both render paths.
  assert.match(host, /openBtn\.Enabled = host\.OpenAvailable;/);
  assert.match(host, /openBtn\.Enabled = host\.OpenAvailable && pendingAction\.Length == 0;/);
  assert.match(host, /openBtn\.Visible = host\.OpenAvailable;/);
  assert.match(host, /openHint\.Visible = host\.ClickToOpen && !host\.OpenAvailable && SessionId\.Length > 0;/);
  // The whole-card click (button children, sub-controls and the card surface) must not
  // start an attempt that is guaranteed to fail; the hand cursor follows the same gate.
  const gatedClicks = (host.match(/\{ if \(host\.OpenAvailable\) host\.RaiseOpen\(this\); \}/g) || []).length;
  assert.equal(gatedClicks, 3, 'openBtn click, sub-control clicks and card click must all be gated');
  assert.equal((host.match(/Cursor = host\.OpenAvailable \? Cursors\.Hand : Cursors\.Default;/g) || []).length, 2, 'both cursor paths follow the gate');
  // No ungated RaiseOpen wiring may remain.
  assert.equal((host.match(/Click \+= delegate \{ host\.RaiseOpen\(this\); \}/g) || []).length, 0, 'no ungated card/button click may remain');
  // The RaiseOpen guard stays as the last line of defence for programmatic callers.
  assert.match(host, /if \(!DshWindow\.CanAuthorizeDangerousAction\(\)\)/);
});
