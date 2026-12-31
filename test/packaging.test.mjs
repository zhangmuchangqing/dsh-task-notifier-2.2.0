import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { HELPER_PROTOCOL_MAX, HELPER_PROTOCOL_MIN } from '../src/helper-supervisor.js';
import { packageFiles, stagePackage, verifyExtracted } from '../scripts/pack-support.mjs';

const project = fileURLToPath(new URL('..', import.meta.url));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const metadataPath = 'bin/dsh-notifier-host.metadata.json';
const executablePath = 'bin/dsh-notifier-host.exe';
const manifestPath = 'package.json';
const parse = file => JSON.parse(readFileSync(file, 'utf8'));
const save = (file, value) => writeFileSync(file, JSON.stringify(value));

function fixture(t) {
  const prefix = resolve(project, '.pack-test-');
  const directory = mkdtempSync(prefix);
  t.after(() => {
    assert.equal(dirname(directory), resolve(project));
    assert.ok(directory.startsWith(prefix) && !directory.slice(prefix.length).includes(sep));
    rmSync(directory, { recursive: true, force: true });
  });
  const root = join(directory, 'source with spaces');
  mkdirSync(root);
  const manifest = parse(join(project, manifestPath));
  const filesWithoutHelper = manifest.files.filter(path => ![metadataPath, executablePath].includes(path));
  for (const relative of packageFiles(resolve(project), { files: filesWithoutHelper })) {
    const target = join(root, relative);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(project, relative), target);
  }
  mkdirSync(join(root, 'scripts'));
  for (const script of ['pack.ps1', 'pack-support.mjs', 'verify-helper-signature.ps1']) cpSync(join(project, 'scripts', script), join(root, 'scripts', script));

  // A synthetic PE/CLR header tests verification without building or running a helper.
  const binary = Buffer.alloc(512);
  const pe = 64, optional = pe + 24, section = optional + 224, clr = 352;
  binary.write('MZ');
  binary.writeUInt32LE(pe, 60);
  binary.writeUInt32LE(0x4550, pe);
  binary.writeUInt16LE(0x14c, pe + 4);
  binary.writeUInt16LE(1, pe + 6);
  binary.writeUInt16LE(224, pe + 20);
  binary.writeUInt16LE(0x10b, optional);
  binary.writeUInt32LE(16, optional + 92);
  binary.writeUInt32LE(0x2000, optional + 96 + 14 * 8);
  binary.writeUInt32LE(72, optional + 96 + 14 * 8 + 4);
  binary.writeUInt32LE(0x2000, section + 12);
  binary.writeUInt32LE(binary.length - clr, section + 16);
  binary.writeUInt32LE(clr, section + 20);
  binary.writeUInt32LE(72, clr);
  binary.writeUInt32LE(1, clr + 16);
  writeFileSync(join(root, executablePath), binary);
  save(join(root, metadataPath), {
    schemaVersion: 1, pluginVersion: manifest.version, helperVersion: manifest.version,
    protocol: { min: HELPER_PROTOCOL_MIN, max: HELPER_PROTOCOL_MAX },
    platform: 'win32', architecture: 'anycpu', executable: 'dsh-notifier-host.exe', sha256: hash(binary).toUpperCase(), size: binary.length,
  });
  return { root, manifest, stage: join(directory, 'stage'), extracted: join(directory, 'extracted') };
}

test('POSIX globs preserve relative paths and package.json is implicit', t => {
  const { root, manifest, stage } = fixture(t);
  mkdirSync(join(root, 'src/nested'));
  writeFileSync(join(root, 'src/nested/leaf.js'), 'export const leaf = true;');
  manifest.files = manifest.files.map(path => path === 'src/*.js' ? './src/**/*.js' : path);
  save(join(root, manifestPath), manifest);
  const result = stagePackage(root, stage);
  // Staging must report the manifest's own version, not a hardcoded release number.
  assert.equal(result.version, manifest.version);
  assert.ok(result.files.includes(manifestPath) && result.files.includes('src/nested/leaf.js'));
  assert.ok(result.files.every(path => !path.includes('\\')));
  assert.deepEqual(result.files, [...result.files].sort());
});

test('release files exclude runtime state, tests, diagnostics, and Leap audio', t => {
  const { root, manifest, stage } = fixture(t);
  for (const relative of ['test/smoke.mjs', 'runtime/state.kv', 'logs/host.log', 'assets/leap-success.wav', 'bin/dsh-notifier-host-candidate.exe']) {
    const path = join(root, relative);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, 'fixture');
    assert.throws(() => packageFiles(root, { files: [...manifest.files, relative] }), /Excluded release file/);
  }
  const result = stagePackage(root, stage);
  assert.ok(result.files.includes(metadataPath));
  assert.ok(!result.files.some(path => /(?:^test\/|^scripts\/|^runtime\/|^logs\/|\.wav$|candidate\.exe$)/.test(path)));
  for (const invalid of ['../outside.js', 'C:/outside.js', 'src\\*.js']) {
    assert.throws(() => packageFiles(root, { files: [invalid] }), /Invalid POSIX package path/);
  }
  assert.throws(() => packageFiles(root, { files: ['locale/*.wat'] }), /glob had no matches/);
});

test('manifest references cannot cross a linked directory', t => {
  const { root } = fixture(t);
  const destination = join(dirname(root), 'outside-source');
  mkdirSync(destination);
  writeFileSync(join(destination, 'outside.js'), 'export {};');
  symlinkSync(destination, join(root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => packageFiles(root, { files: ['linked/outside.js'] }), /regular file without links/);
});

test('manifest, module dependencies, and Cordis patch must close inside the package', t => {
  const { root, manifest, stage } = fixture(t);
  const alternate = n => join(dirname(stage), `stage-${n}`);
  manifest.exports['./missing'] = './src/missing.js';
  save(join(root, manifestPath), manifest);
  assert.throws(() => stagePackage(root, stage), /Missing export.*src\/missing.js/);
  delete manifest.exports['./missing'];
  save(join(root, manifestPath), manifest);
  const newModule = join(root, 'src/new-runtime.js');
  writeFileSync(newModule, "export * from './absent.js';");
  assert.throws(() => stagePackage(root, alternate(1)), /Missing dependency.*src\/absent.js/);
  writeFileSync(newModule, "import('./absent.js');");
  assert.throws(() => stagePackage(root, alternate(2)), /Missing dependency.*src\/absent.js/);
  writeFileSync(newModule, "import 'unknown-package';");
  assert.throws(() => stagePackage(root, alternate(3)), /Undeclared runtime dependency unknown-package/);
  writeFileSync(newModule, 'export {};');
  writeFileSync(join(root, 'cordis.patch.yml'), '- insert:\n    - id: task-notifier\n      name: wrong-package\n');
  assert.throws(() => stagePackage(root, alternate(4)), /Cordis patch/);
});

test('Helper bytes, metadata, and CLR architecture must agree', t => {
  const { root, stage } = fixture(t);
  const metadata = parse(join(root, metadataPath));
  const file = join(root, executablePath);
  const binary = readFileSync(file);
  binary[binary.length - 1] = 1;
  writeFileSync(file, binary);
  assert.throws(() => stagePackage(root, stage), /Native Helper HELPER_HASH_MISMATCH/);
  binary.writeUInt32LE(3, 352 + 16); // ILONLY plus 32BITREQUIRED is x86-only.
  writeFileSync(file, binary);
  metadata.sha256 = hash(binary);
  save(join(root, metadataPath), metadata);
  assert.throws(() => stagePackage(root, `${stage}-machine`), /Native Helper HELPER_ARCHITECTURE_MISMATCH/);
  binary.writeUInt32LE(1, 352 + 16);
  writeFileSync(file, binary);
  metadata.sha256 = hash(binary);
  metadata.protocol = { min: HELPER_PROTOCOL_MAX + 1, max: HELPER_PROTOCOL_MAX + 1 };
  save(join(root, metadataPath), metadata);
  assert.throws(() => stagePackage(root, `${stage}-protocol`), /Native Helper HELPER_PROTOCOL_MISMATCH/);
  metadata.pluginVersion = '1.0.0';
  save(join(root, metadataPath), metadata);
  assert.throws(() => stagePackage(root, `${stage}-metadata`), /Invalid or incompatible native Helper metadata/);
});

test('extracted package verification rejects file changes and extras', t => {
  const { root, stage, extracted } = fixture(t);
  const result = stagePackage(root, stage);
  cpSync(stage, extracted, { recursive: true });
  assert.equal(verifyExtracted(stage, extracted), result.files.length);
  writeFileSync(join(extracted, 'README.md'), 'changed');
  assert.throws(() => verifyExtracted(stage, extracted), /Extracted file differs from staging: README.md/);
  writeFileSync(join(extracted, 'extra.js'), '');
  assert.throws(() => verifyExtracted(stage, extracted), /inventory differs/);
});

test('PowerShell produces byte-identical verified ZIPs and cleans its staging', { skip: process.platform !== 'win32' }, t => {
  const { root, manifest } = fixture(t);
  const zip = join(root, 'dist', `${manifest.name}-${manifest.version}.zip`);
  const script = join(root, 'scripts', 'pack.ps1');
  const pack = (...args) => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], {
    cwd: root, encoding: 'utf8', timeout: 20000,
  });
  const first = pack();
  assert.equal(first.status, 0, first.stderr || first.stdout || first.error?.message);
  assert.match(first.stdout, /Packed and verified \d+ files/);
  const original = readFileSync(zip);
  utimesSync(join(root, manifestPath), new Date('2024-01-01Z'), new Date('2024-01-01Z'));
  const second = pack();
  assert.equal(second.status, 0, second.stderr || second.stdout || second.error?.message);
  assert.deepEqual(readFileSync(zip), original);
  assert.deepEqual(readdirSync(dirname(zip)), [`${manifest.name}-${manifest.version}.zip`]);

  const unsigned = pack('-RequireSignerThumbprint', 'A'.repeat(40));
  assert.notEqual(unsigned.status, 0);
  assert.match(unsigned.stderr, /Helper Authenticode validation failed:/);
  assert.deepEqual(readFileSync(zip), original);
  assert.deepEqual(readdirSync(dirname(zip)), [`${manifest.name}-${manifest.version}.zip`]);

  // A new packaging failure must preserve an earlier valid artifact.
  const executable = join(root, executablePath);
  writeFileSync(executable, Buffer.concat([readFileSync(executable), Buffer.from([0])]));
  const failed = pack();
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /Native Helper HELPER_SIZE_MISMATCH/);
  assert.ok(existsSync(zip));
  assert.deepEqual(readFileSync(zip), original);
  assert.deepEqual(readdirSync(dirname(zip)), [`${manifest.name}-${manifest.version}.zip`]);
});
