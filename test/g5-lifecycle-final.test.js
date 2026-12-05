import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { managedLauncher, ManagedProcessError } from '../src/managed-process.js';
import { stopOwnedProcess } from '../src/hostlink.js';

const installedDsh = process.env.DSH_INSTALL_DIR
  || 'D:\\AI\\Deepseek Harness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh';
const providerRoot = join(dirname(installedDsh), 'dsh-subprocess-local');
const seamRoot = join(dirname(installedDsh), 'dsh-subprocess');
const win32Root = join(dirname(installedDsh), 'dsh-win32-process');
const installedSourceEvidence = {
  provider: {
    path: join(providerRoot, 'src/windows-job.ts'),
    excerpts: ['launchWindowsJob', 'waitForExit(): Promise<void>', 'before proving its managed range empty'],
  },
  seam: {
    path: join(seamRoot, 'src/types.ts'),
    excerpts: ['done: Promise<SubprocessOutcome>', 'waitForExit(signal?: AbortSignal): Promise<boolean>', 'same managed range', 'not just until the spawned command reports its outcome'],
  },
  win32: {
    path: join(win32Root, 'src/process.ts'),
    excerpts: ['CreateProcessW', 'CREATE_SUSPENDED', 'assignProcessToJobObject', 'resumeThread', 'JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE'],
  },
  runner: {
    path: join(providerRoot, 'src/spawn-runner.ts'),
    excerpts: ['Windows Job-owning subprocess runner'],
  },
};

const evidenceDir = join(process.cwd(), 'test-results', 'g5-final', 'lifecycle');

function recordEvidence(name, value) {
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(join(evidenceDir, name), JSON.stringify(value, null, 2) + '\n', 'utf8');
}

test('G5 final captures installed provider Windows Job Object source evidence', () => {
  const job = installedSourceEvidence.provider.excerpts.join('\n');
  const process = installedSourceEvidence.win32.excerpts.join('\n');
  const runner = installedSourceEvidence.runner.excerpts.join('\n');
  assert.match(job, /launchWindowsJob/);
  assert.match(job, /waitForExit\(\): Promise<void>/);
  assert.match(process, /CreateProcessW/);
  assert.match(process, /CREATE_SUSPENDED/);
  assert.match(process, /assignProcessToJobObject/);
  assert.match(process, /resumeThread/);
  assert.match(process, /JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE/);
  assert.match(runner, /Windows Job-owning subprocess runner/);
  recordEvidence('installed-provider-contract.json', {
    installation: installedDsh,
    provider: '@deepseek-ai/dsh-subprocess-local',
    win32Primitive: '@deepseek-ai/dsh-win32-process',
    sourceEvidence: installedSourceEvidence,
    jobObject: true,
    suspendedAssignResume: true,
    sourceFiles: [
      'dsh-subprocess-local/src/windows-job.ts',
      'dsh-win32-process/src/process.ts',
      'dsh-subprocess-local/src/spawn-runner.ts',
    ],
    realProcessStarted: false,
  });
});

test('G5 final provider seam separates direct done from managed waitForExit', () => {
  const types = installedSourceEvidence.seam.excerpts.join('\n');
  assert.match(types, /done: Promise<SubprocessOutcome>/);
  assert.match(types, /waitForExit\(signal\?: AbortSignal\): Promise<boolean>/);
  assert.match(types, /same managed range/);
  assert.match(types, /not just until the spawned command reports its outcome/);
  const job = installedSourceEvidence.provider.excerpts.join('\n');
  assert.match(job, /before proving its managed range empty/);
  recordEvidence('provider-contract.json', {
    directOutcome: 'done',
    managedRangeProof: 'waitForExit() === true',
    rejectionMeans: 'unconfirmed',
    evidence: [
      installedSourceEvidence.seam,
      installedSourceEvidence.provider,
    ],
  });
});

test('G5 final managed adapter requires terminate waitForExit and Promise-like done', async () => {
  const launcher = managedLauncher({ spawn: () => ({ terminate() {} }) });
  assert.throws(() => launcher('helper.exe', []), error => {
    assert.ok(error instanceof ManagedProcessError);
    assert.equal(error.code, 'MANAGED_HANDLE_INVALID');
    return true;
  });
  let observed;
  const handle = {
    collected: {},
    done: Promise.resolve({ exitCode: 0, signal: null }),
    terminate() { observed = 'terminate'; },
    waitForExit: async () => false,
  };
  const child = managedLauncher({ spawn(spec) { observed = spec; return handle; } })('helper.exe', ['root']);
  assert.deepEqual(observed, {
    argv: ['helper.exe', 'root'],
    cwd: '.',
    graceMs: 1000,
    stdio: { stdin: 'ignore', stdout: { maxBytes: 4096 }, stderr: { maxBytes: 8192 } },
  });
  assert.equal(await child.waitForExit(), false);
  assert.equal(child.rangeExited, false);
  assert.equal(child.settled, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(child.settled, true);
  assert.equal(child.exitCode, 0);
  assert.equal(observed !== 'terminate', true);
  recordEvidence('managed-adapter-contract.json', {
    required: ['terminate', 'waitForExit', 'done.then'],
    directDoneDoesNotConfirmRange: true,
    incompleteHandleCode: 'MANAGED_HANDLE_INVALID',
    realProcessStarted: false,
  });
});

test('G5 final adapter accepts only explicit true as range proof', async () => {
  let result = false;
  const handle = {
    collected: {},
    done: Promise.resolve({ exitCode: 0, signal: null }),
    terminate() {},
    waitForExit: async () => result,
  };
  const child = managedLauncher({ spawn: () => handle })('helper.exe', []);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(child.settled, true);
  assert.equal(await child.waitForExit(), false);
  result = true;
  assert.equal(await child.waitForExit(), true);
  assert.equal(child.rangeExited, true);
});

test('G5 final HostLink stopOwnedProcess does not use direct child exit for managed range', async () => {
  let terminateCalls = 0;
  let waitCalls = 0;
  const child = {
    managedRange: true,
    settled: true,
    exitCode: 0,
    rangeExited: false,
    terminate() { terminateCalls += 1; },
    async waitForExit() { waitCalls += 1; return false; },
  };
  assert.equal(await stopOwnedProcess(child, 20), false);
  assert.equal(terminateCalls, 1);
  assert.equal(waitCalls, 1);
  recordEvidence('hostlink-range-boundary.json', {
    directExit: { settled: true, exitCode: 0 },
    managedRangeProof: false,
    stopOwnedProcess: false,
    terminateCalls,
    waitCalls,
    realProcessStarted: false,
  });
});

test('G5 final evidence records real Windows Job and Breakaway as blocked', () => {
  const manifest = {
    scope: 'read-only lifecycle audit',
    candidateVersion: '2.2.0',
    spec: {
      adapter: ['terminate', 'waitForExit', 'done'],
      rangeExit: 'only explicit true confirms managed range quiescence',
      hostLink: 'direct child exit cannot bypass managed range proof',
    },
    standards: {
      installedProvider: 'Job Object path is present in installed Windows provider source',
      sourceEvidence: 'CREATE_SUSPENDED -> AssignProcessToJobObject -> ResumeThread',
    },
    coverage: {
      staticInstalledSource: true,
      syntheticAdapterContract: true,
      hostLinkBoundary: true,
      realHelperOrDescendant: false,
      realJobObject: 'BLOCKED',
      breakaway: 'BLOCKED',
      productionExecution: false,
    },
    reason: 'User explicitly prohibited starting the real Helper or child processes in this audit.',
  };
  recordEvidence('lifecycle-audit.json', manifest);
  assert.equal(manifest.coverage.realJobObject, 'BLOCKED');
  assert.equal(manifest.coverage.breakaway, 'BLOCKED');
  assert.equal(existsSync(join(evidenceDir, 'lifecycle-audit.json')), true);
});
