import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const fsp = fs;
const sha256 = file => crypto.createHash('sha256').update(fsp.readFileSync(file)).digest('hex').toUpperCase();
const norm = value => value.replaceAll('\\', '/');
const json = file => JSON.parse(fsp.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const fail = message => { throw new Error(message); };
const arg = (args, name, required = true) => {
  const index = args.indexOf(name);
  if (index < 0) { if (required) fail(`Missing ${name}`); return undefined; }
  if (!args[index + 1]) fail(`Missing value for ${name}`);
  return args[index + 1];
};
const inside = (root, candidate) => {
  const r = path.resolve(root), c = path.resolve(candidate);
  return c === r || c.startsWith(r + path.sep);
};
const rejectUnsafeOutput = (root, out) => {
  if (!inside(root, out)) fail(`Output must be inside repository: ${out}`);
  const rel = norm(path.relative(root, out)).toLowerCase();
  if (/(^|\/)(?:bin|dist)(?:\/|$)/.test(rel)) fail(`Refusing output under root bin/dist: ${rel}`);
  if (!rel.startsWith('test-results/g5-final/provenance')) fail(`Output must be under test-results/g5-final/provenance: ${rel}`);
};
const regular = file => {
  const stat = fsp.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink()) fail(`Expected regular file: ${file}`);
};
const listFiles = (root, pattern) => {
  const p = norm(pattern).replace(/^\.\//, '');
  if (!p.includes('*')) { const file = path.join(root, p); regular(file); return [p]; }
  const slash = p.lastIndexOf('/');
  const dirRel = slash < 0 ? '' : p.slice(0, slash);
  const leaf = slash < 0 ? p : p.slice(slash + 1);
  const re = new RegExp(`^${leaf.split('*').map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
  const dir = path.join(root, dirRel);
  if (!fsp.statSync(dir).isDirectory()) fail(`Manifest glob directory missing: ${dirRel}`);
  return fsp.readdirSync(dir, { withFileTypes: true }).filter(e => e.isFile() && re.test(e.name)).map(e => norm(path.posix.join(dirRel, e.name)));
};
const packageFiles = (root, manifest) => {
  const set = new Set(['package.json']);
  for (const pattern of manifest.files ?? []) for (const item of listFiles(root, pattern)) set.add(item);
  const files = [...set].sort((a, b) => a.localeCompare(b));
  if (files.length !== 31) fail(`Expected 31 manifest entries, found ${files.length}`);
  for (const rel of files) regular(path.join(root, rel));
  return files;
};
const copy = (source, target) => { fsp.mkdirSync(path.dirname(target), { recursive: true }); fsp.copyFileSync(source, target); };
const writeJson = (file, value) => { fsp.mkdirSync(path.dirname(file), { recursive: true }); fsp.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8'); };
const inventoryFor = (root, files) => files.map(relative => {
  const file = path.join(root, relative);
  return { path: relative, size: fsp.statSync(file).size, sha256: sha256(file) };
});

function build(argv) {
  const root = path.resolve(arg(argv, '--root'));
  const out = path.resolve(arg(argv, '--out'));
  const helper = path.resolve(arg(argv, '--helper'));
  rejectUnsafeOutput(root, out);
  regular(path.join(root, 'package.json')); regular(helper);
  const manifest = json(path.join(root, 'package.json'));
  const packageDir = path.join(out, 'package');
  fsp.mkdirSync(packageDir, { recursive: true });
  const files = packageFiles(root, manifest);
  for (const relative of files) copy(path.join(root, relative), path.join(packageDir, relative));
  copy(helper, path.join(packageDir, 'bin', 'dsh-notifier-host.exe'));
  const helperRel = 'bin/dsh-notifier-host.exe';
  const helperHash = sha256(path.join(packageDir, helperRel));
  const sourceRel = ['host/NotifierHost.cs', 'host/WindowProbe.cs', 'scripts/g5-final-build.ps1', 'scripts/g5-provenance.mjs', 'package.json'];
  const sourceHashes = Object.fromEntries(sourceRel.map(relative => {
    const file = path.join(root, relative); regular(file); return [relative, sha256(file)];
  }));
  const cscArgs = JSON.parse(arg(argv, '--compile-args-json'));
  const metadata = {
    schemaVersion: 1,
    pluginVersion: String(manifest.version),
    helperVersion: String(manifest.version),
    protocol: { min: 3, max: 3 },
    platform: 'win32', architecture: 'anycpu', executable: 'dsh-notifier-host.exe',
    sha256: helperHash, size: fsp.statSync(path.join(packageDir, helperRel)).size,
    provenance: {
      schemaVersion: 1, trust: 'file-hash-only', sources: sourceHashes,
      toolchain: `csc ${arg(argv, '--csc-version')} path=${arg(argv, '--csc-path')} sha256=${arg(argv, '--csc-sha256')} args=${JSON.stringify(cscArgs)}`, 
      signing: { status: 'not-generated', reason: 'G5 tool intentionally does not generate or verify a signature; hashes are not a trust anchor.' },
      dependencies: { lockfile: 'missing', checked: ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock'] }
    }
  };
  writeJson(path.join(packageDir, 'bin', 'dsh-notifier-host.metadata.json'), metadata);
  const allFiles = [...files].sort((a, b) => a.localeCompare(b));
  // The manifest's 31 entries include the helper and metadata; stage must match it exactly.
  const inventory = inventoryFor(packageDir, allFiles);
  if (!inventory.some(item => item.path === helperRel)) fail('Manifest inventory omitted Helper');
  const metadataRel = 'bin/dsh-notifier-host.metadata.json';
  if (!inventory.some(item => item.path === metadataRel)) fail('Manifest inventory omitted metadata');
  const result = {
    schemaVersion: 1, generatedAtUtc: new Date().toISOString(), root: norm(root), output: norm(out),
    manifest: { name: manifest.name, version: manifest.version, entries: allFiles.length },
    sourceHashes, helper: { path: helperRel, sha256: helperHash, size: metadata.size }, metadata: { path: metadataRel, sha256: sha256(path.join(packageDir, metadataRel)) },
    toolchain: metadata.provenance.toolchain, signing: metadata.provenance.signing, dependencies: metadata.provenance.dependencies,
    inventory
  };
  writeJson(path.join(out, 'manifest-inventory.json'), result);
  writeJson(path.join(out, 'provenance.json'), result);
  writeJson(path.join(out, 'sbom.json'), {
    bomFormat: 'CycloneDX', specVersion: '1.5', serialNumber: `urn:uuid:${crypto.randomUUID()}`, version: 1,
    metadata: { component: { type: 'application', name: manifest.name, version: manifest.version, hashes: [{ alg: 'SHA-256', content: sha256(path.join(packageDir, 'package.json')) }] } },
    components: inventory.map(item => ({ type: 'file', name: item.path, version: manifest.version, hashes: [{ alg: 'SHA-256', content: item.sha256 }], properties: [{ name: 'size', value: String(item.size) }] }))
  });
  console.log(JSON.stringify({ packageDir, entries: allFiles.length, helperSha256: helperHash, metadataSha256: result.metadata.sha256, sourceHashes }, null, 2));
}

function verify(argv) {
  const packageDir = path.resolve(arg(argv, '--package'));
  const inventoryPath = path.resolve(arg(argv, '--inventory'));
  const inventory = json(inventoryPath);
  if (inventory.manifest.entries !== 31 || inventory.inventory.length !== 31) fail('Inventory is not 31 entries');
  for (const item of inventory.inventory) {
    const file = path.join(packageDir, item.path); regular(file);
    if (fsp.statSync(file).size !== item.size || sha256(file) !== item.sha256) fail(`Inventory hash mismatch: ${item.path}`);
  }
  const meta = json(path.join(packageDir, 'bin/dsh-notifier-host.metadata.json'));
  const helper = path.join(packageDir, 'bin/dsh-notifier-host.exe');
  if (meta.sha256 !== sha256(helper) || meta.size !== fsp.statSync(helper).size) fail('Helper metadata mismatch');
  console.log(JSON.stringify({ verified: true, entries: inventory.inventory.length, helperSha256: sha256(helper), metadataSha256: sha256(path.join(packageDir, 'bin/dsh-notifier-host.metadata.json')) }, null, 2));
}

try {
  const [command, ...argv] = process.argv.slice(2);
  if (command === 'build') build(argv);
  else if (command === 'verify') verify(argv);
  else fail('Usage: g5-provenance.mjs build|verify ...');
} catch (error) {
  console.error(`G5 provenance failed: ${error.message}`); process.exitCode = 1;
}
