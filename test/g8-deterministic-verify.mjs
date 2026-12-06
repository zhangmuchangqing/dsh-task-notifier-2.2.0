// Deterministic-build verification: compile the Helper three times (two temp dirs +
// one project-relative dir), pin the MVID to a content-derived seed, and compare.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, mkdirSync, rmSync as rm } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve('..') === resolve('D:/AI/dsh-data/workspace') ? process.cwd() : process.cwd();
const csc = join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const sources = [join(root, 'host', 'NotifierHost.cs'), join(root, 'host', 'WindowProbe.cs'), join(root, 'host', 'PipeControl.cs')].filter(p => {
  try { readFileSync(p); return true; } catch { return false; }
});
if (sources.length < 2) throw Error('helper sources not found');
const sha = createHash('sha256');
const parts = sources.slice().sort().map(p => `${p}:${createHash('sha256').update(readFileSync(p)).digest('hex')}`);
const seed = createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 32);
console.log('seed=' + seed);

function build(outPath) {
  const args = ['/nologo', '/target:winexe', '/optimize+', '/warnaserror+', `/out:${outPath}`,
    '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.Security.dll', ...sources];
  execFileSync(csc, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const pin = execFileSync(process.execPath, [join(root, 'scripts', 'pin-helper-mvid.mjs'), outPath, seed], { encoding: 'utf8' });
  return JSON.parse(pin.trim());
}
const dirs = [mkdtempSync(join(tmpdir(), 'g8-a-')), mkdtempSync(join(tmpdir(), 'g8-b-'))];
const projectDir = join(root, `.g8-verify-${Date.now().toString(36)}`);
mkdirSync(projectDir, { recursive: true });
const builds = [];
for (const [index, dir] of [...dirs.entries(), [2, projectDir]]) {
  const exe = join(dir, 'h.exe');
  const info = build(exe);
  const digest = createHash('sha256').update(readFileSync(exe)).digest('hex').toUpperCase();
  builds.push({ index, digest, mvidOffset: info.mvidOffset });
  console.log(`build ${index}: sha256=${digest} mvidOffset=0x${info.mvidOffset.toString(16)}`);
}
const digests = new Set(builds.map(b => b.digest));
console.log('byte-identical across three builds: ' + (digests.size === 1));
console.log('VERDICT: ' + (digests.size === 1 ? 'DETERMINISTIC' : 'NOT DETERMINISTIC'));
for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
rmSync(projectDir, { recursive: true, force: true });
if (digests.size !== 1) process.exit(1);
