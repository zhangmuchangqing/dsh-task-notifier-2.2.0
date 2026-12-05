import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { endianness, release } from 'node:os';
import { HELPER_PROTOCOL_MAX, validateHelperArtifact } from '../src/helper-supervisor.js';

export function nativeArtifact() {
  const exe = resolve(process.env.DSH_TEST_HOST_EXE || 'bin/dsh-notifier-host.exe');
  const sidecar = resolve(process.env.DSH_TEST_HOST_METADATA || resolve(dirname(exe), 'dsh-notifier-host.metadata.json'));
  const validation = validateHelperArtifact(exe, readFileSync(sidecar, 'utf8'), {
    expectedPlatform: 'win32', protocolVersion: HELPER_PROTOCOL_MAX,
  });
  assert.equal(validation.ok, true, `${validation.code}: ${validation.reason}`);
  const metadata = validation.metadata;
  return {
    exe, protocol: String(HELPER_PROTOCOL_MAX), helperVersion: metadata.helperVersion,
    evidence: {
      pluginVersion: metadata.pluginVersion, helperVersion: metadata.helperVersion, helperSha256: validation.digest.sha256,
      protocol: HELPER_PROTOCOL_MAX, node: process.version, windows: release(), arch: process.arch, endian: endianness(),
      command: process.argv, startedAt: new Date().toISOString(),
    },
  };
}

export function assertNativeState(state, artifact) {
  assert.equal(state.protocol, artifact.protocol);
  assert.equal(state.helperVersion, artifact.helperVersion);
  assert.equal(resolve(state.imagePath).toLowerCase(), artifact.exe.toLowerCase());
}
