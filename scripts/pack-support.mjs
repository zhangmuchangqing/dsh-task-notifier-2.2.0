import { validateHelperArtifact } from '../src/helper-supervisor.js';
import { copyFileSync, globSync, lstatSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script, SourceTextModule } from 'node:vm';

const manifestFile = 'package.json';
const helperFile = 'bin/dsh-notifier-host.exe';
const helperMetadataFile = 'bin/dsh-notifier-host.metadata.json';
const packageName = 'dsh-task-notifier';
const versionPattern = /^\d+\.\d+\.\d+(?:-[\da-z]+(?:[.-][\da-z]+)*)?$/i;
const forbiddenDirectories = /(?:^|\/)(?:\.[^/]+|test|tests|test-results|scripts|host|node_modules|dist|runtime|cache|logs)(?:\/|$)/i;
const forbiddenFile = /(?:\.log(?:\.|$)|\.(?:kv|jsonl)$|\.tmp(?:-|$)|\.test\.[^/]+$)/i;
const unverifiedAudio = /(?:^|\/)leap-success\.wav$/i;
const json = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}

// Only relative POSIX paths. Windows strips trailing dots/spaces and reserves
// device names, so these names cannot round-trip across source, ZIP and extraction.
function packagePath(value, { glob = false } = {}) {
  requireThat(typeof value === 'string' && value.length > 0, 'Package path is required');
  const path = value.startsWith('./') ? value.slice(2) : value;
  const segmentPattern = glob ? /^[a-z0-9_.@*?-]+$/i : /^[a-z0-9_.@-]+$/i;
  requireThat(path.split('/').every(segment => segmentPattern.test(segment)
    && segment !== '.' && segment !== '..' && !segment.endsWith('.')
    && !/^(?:aux|con|nul|prn|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment)), `Invalid POSIX package path: ${value}`);
  return path;
}

function fileAt(root, relative) {
  let path = root;
  const segments = packagePath(relative).split('/');
  for (const [index, segment] of segments.entries()) {
    path = resolve(path, segment);
    const info = lstatSync(path);
    requireThat(info && !info.isSymbolicLink() && (index === segments.length - 1 ? info.isFile() : info.isDirectory()),
      `Package path must resolve to a regular file without links: ${relative}`);
  }
  return path;
}

function productionPath(relative) {
  requireThat(!forbiddenDirectories.test(relative) && !forbiddenFile.test(relative) && !unverifiedAudio.test(relative)
    && (!/\.exe$/i.test(relative) || relative === helperFile), `Excluded release file selected by manifest: ${relative}`);
  return relative;
}

function expands(root, pattern) {
  const normalized = packagePath(pattern, { glob: true });
  if (!/[?*]/.test(normalized)) return [normalized];
  const matches = globSync(normalized, { cwd: root, withFileTypes: true })
    .filter(entry => !entry.isDirectory())
    .map(entry => resolve(entry.parentPath, entry.name))
    .map(file => {
      const prefix = root + (process.platform === 'win32' ? '\\' : '/');
      requireThat(file.startsWith(prefix), `Glob resolved outside package: ${pattern}`);
      return file.slice(prefix.length).replaceAll('\\', '/');
    });
  requireThat(matches.length > 0, `Manifest glob had no matches: ${pattern}`);
  return matches;
}

export function packageFiles(root, manifest) {
  requireThat(Array.isArray(manifest.files) && manifest.files.length > 0, 'package.json must declare a files allowlist');
  const paths = new Set([manifestFile]);
  for (const pattern of manifest.files) {
    for (const match of expands(root, pattern)) paths.add(productionPath(match));
  }
  const sorted = [...paths].sort();
  requireThat(new Set(sorted.map(path => path.toLowerCase())).size === sorted.length, 'Case-insensitive package path collision');
  for (const relative of sorted) fileAt(root, relative);
  return sorted;
}

function reference(files, value, role) {
  const path = packagePath(value);
  requireThat(files.has(path), `Missing ${role} in production files: ${path}`);
  return path;
}

function verifyPatch(root, patch, name) {
  // This bundle owns one insertion. A change to the patch form needs a matching
  // verifier update and is also covered by the separate DSH install check.
  const lines = readFileSync(fileAt(root, patch), 'utf8').split(/\r?\n/)
    .filter(line => line.trim() && !line.trimStart().startsWith('#'));
  requireThat(lines.length === 3 && /^- insert:\s*$/.test(lines[0])
    && /^    - id: task-notifier\s*$/.test(lines[1]) && lines[2].trimEnd() === `      name: ${name}`,
  'Cordis patch must insert the expected task-notifier package row');
}

function verifyDependency(root, files, peers, parent, specifier) {
  if (isBuiltin(specifier) || Object.hasOwn(peers, specifier)) return;
  requireThat(specifier.startsWith('./') || specifier.startsWith('../'), `Undeclared runtime dependency ${specifier} in ${parent}`);
  const target = posix.normalize(posix.join(posix.dirname(parent), specifier));
  reference(files, target, `dependency of ${parent}`);
  fileAt(root, target);
}

function verifyModules(root, files, client, peers) {
  requireThat(typeof SourceTextModule === 'function', 'Run the package verifier with Node --experimental-vm-modules');
  for (const entry of files) {
    if (!/\.[cm]?js$/.test(entry)) continue;
    const text = readFileSync(fileAt(root, entry), 'utf8');
    if (entry === client) {
      new Script(text, { filename: entry });
      requireThat(text.includes('window.__ModuleLoader__.load(')
        && /\bid:\s*['"]dsh-task-notifier['"]/.test(text), 'Client lazy factory must use the package ID');
      for (const call of text.matchAll(/\brequire\s*\(\s*([^)]*)\)/g)) {
        requireThat(/^(['"])react\1\s*$/.test(call[1]), `Unexpected Client dependency in ${entry}: ${call[1]}`);
      }
    } else {
      const source = new SourceTextModule(text, { identifier: entry });
      for (const item of source.moduleRequests) verifyDependency(root, files, peers, entry, item.specifier);
    }
    // SourceTextModule requests cover static imports and re-exports. Keep dynamic
    // imports as literals so their package closure can be validated without loading code.
    for (const call of text.matchAll(/\bimport\s*\(\s*([^)]*)\)/g)) {
      const literal = /^(['"])([^'"\\]+)\1\s*$/.exec(call[1]);
      requireThat(literal, `Dynamic import must use a literal package dependency in ${entry}`);
      verifyDependency(root, files, peers, entry, literal[2]);
    }
  }
}

function verifyNative(root, files, version) {
  reference(files, 'src/helper-supervisor.js', 'Helper verifier');
  const helper = fileAt(root, reference(files, helperFile, 'native Helper'));
  const metadata = json(fileAt(root, reference(files, helperMetadataFile, 'native Helper metadata')));
  requireThat(metadata?.pluginVersion === version && Number.isSafeInteger(metadata.protocol?.min)
    && metadata.protocol.min > 0, 'Invalid or incompatible native Helper metadata');
  const validation = validateHelperArtifact(helper, metadata, {
    expectedPlatform: 'win32', expectedArchitecture: 'anycpu', expectedExecutable: helper,
  });
  requireThat(validation.ok, `Native Helper ${validation.code}: ${validation.reason}`);
}

function verifyPackage(root, paths, manifest) {
  const files = new Set(paths);
  requireThat(manifest.name === packageName && typeof manifest.version === 'string'
    && versionPattern.test(manifest.version) && manifest.type === 'module' && manifest.private === true
    && Array.isArray(manifest.os) && manifest.os.length === 1 && manifest.os[0] === 'win32'
    && typeof manifest.engines?.dsh === 'string' && manifest.engines.dsh.trim(), 'Invalid Task Notifier package manifest');
  for (const key of ['dependencies', 'optionalDependencies', 'bundledDependencies', 'bundleDependencies']) {
    requireThat(manifest[key] === undefined || Object.keys(manifest[key]).length === 0,
      `This standalone bundle must not require package installations: ${key}`);
  }
  const peers = manifest.peerDependencies ?? {};
  requireThat(peers && typeof peers === 'object' && !Array.isArray(peers)
    && Object.entries(peers).every(([name, range]) => name === '@deepseek-ai/schemastery' && range === '~3.19.0'),
  'Only the installed DSH Schemastery peer is supported');
  for (const script of ['preinstall', 'install', 'postinstall', 'prepare']) {
    requireThat(!Object.hasOwn(manifest.scripts ?? {}, script), `Unexpected installation script: ${script}`);
  }
  const exports = manifest.exports;
  requireThat(exports && typeof exports === 'object' && !Array.isArray(exports), 'Missing package exports');
  for (const [specifier, target] of Object.entries(exports)) {
    requireThat((specifier === '.' || specifier.startsWith('./')) && typeof target === 'string' && target.startsWith('./'),
      `Invalid package export: ${specifier}`);
    const stars = value => [...value].filter(character => character === '*').length;
    requireThat(stars(specifier) === stars(target) && stars(target) <= 1, `Unsupported package export pattern: ${specifier}`);
    if (target.includes('*')) {
      for (const expanded of expands(root, target)) reference(files, expanded, `export ${specifier}`);
    } else {
      reference(files, target, `export ${specifier}`);
    }
  }
  const host = reference(files, manifest.main, 'Host entry');
  requireThat(packagePath(exports['.']) === host, 'Host entry and root export disagree');
  const client = reference(files, exports['./client'], 'Client entry');
  const icon = reference(files, manifest.icon, 'icon');
  requireThat(packagePath(exports['./icon']) === icon && exports['./package.json'] === './package.json', 'Missing icon or manifest export');
  requireThat(exports['./locale/*.json'] === './locale/*.json', 'Missing standard locale export');
  requireThat(manifest.dsh?.client?.platform === 'web' && manifest.dsh.client.immediately === true
    && Array.isArray(manifest.dsh.client.inject) && manifest.dsh.client.inject.every(item => typeof item === 'string' && /^@deepseek-ai\/dsh-client-[\w-]+$/.test(item)),
  'Invalid DSH Client manifest');
  requireThat(typeof manifest.bin === 'object' && manifest.bin !== null && !Array.isArray(manifest.bin)
    && typeof manifest.bin[packageName] === 'string', 'Missing notifier CLI entry');
  for (const target of Object.values(manifest.bin)) {
    const bin = reference(files, target, 'CLI entry');
    requireThat(readFileSync(fileAt(root, bin), 'utf8').startsWith('#!/usr/bin/env node'), `CLI entry must declare Node: ${bin}`);
  }
  reference(files, 'LICENSE', 'license');
  reference(files, 'README.md', 'README');
  requireThat(/^\s*<svg(?:\s|>)/.test(readFileSync(fileAt(root, icon), 'utf8')), 'Invalid SVG icon');
  for (const locale of ['en', 'zh']) {
    const path = reference(files, `locale/${locale}.json`, 'locale');
    const { meta } = json(fileAt(root, path));
    requireThat(typeof meta?.title === 'string' && meta.title.trim()
      && typeof meta.description === 'string' && meta.description.trim(), `Missing display metadata in ${path}`);
    if (meta.detail !== undefined) reference(files, meta.detail, 'locale detail');
  }
  verifyPatch(root, reference(files, manifest.dsh?.bundle?.patch, 'Cordis bundle patch'), manifest.name);
  verifyModules(root, files, client, peers);
  verifyNative(root, files, manifest.version);
}

function inventory(root, prefix = '') {
  const directory = resolve(root, prefix);
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const relative = packagePath(prefix ? `${prefix}/${entry.name}` : entry.name);
    if (entry.isDirectory()) return inventory(root, relative);
    requireThat(entry.isFile() && !entry.isSymbolicLink(), `Unexpected extracted path: ${relative}`);
    return [relative];
  }).sort();
}

export function stagePackage(root, stage) {
  const manifest = json(fileAt(root, manifestFile));
  const paths = packageFiles(root, manifest);
  for (const relative of paths) {
    const path = resolve(stage, relative);
    mkdirSync(dirname(path), { recursive: true });
    copyFileSync(fileAt(root, relative), path);
  }
  const stagedManifest = json(fileAt(stage, manifestFile));
  requireThat(JSON.stringify(stagedManifest) === JSON.stringify(manifest), 'Source manifest changed while staging');
  verifyPackage(stage, paths, stagedManifest);
  return { name: manifest.name, version: manifest.version, files: paths };
}

export function verifyExtracted(stage, extracted) {
  const manifest = json(fileAt(extracted, manifestFile));
  const paths = packageFiles(extracted, manifest);
  requireThat(JSON.stringify(paths) === JSON.stringify(inventory(stage))
    && JSON.stringify(paths) === JSON.stringify(inventory(extracted)), 'Extracted package inventory differs from the staged allowlist');
  for (const path of paths) {
    requireThat(readFileSync(fileAt(stage, path)).equals(readFileSync(fileAt(extracted, path))), `Extracted file differs from staging: ${path}`);
  }
  verifyPackage(extracted, paths, manifest);
  return paths.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [command, from, to] = process.argv.slice(2);
    requireThat(from && to && ['stage', 'verify'].includes(command), 'Usage: pack-support.mjs stage|verify FROM TO');
    const result = command === 'stage' ? stagePackage(resolve(from), resolve(to)) : verifyExtracted(resolve(from), resolve(to));
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(`Package validation failed: ${error.message}`);
    process.exitCode = 1;
  }
}
