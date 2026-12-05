import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, statSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { ensureSoundFiles, ensureLeapSuccessSound, SOUND_SIGNATURES, WOOD_SIGNATURES, SAMPLE_RATE, synthesize } from '../src/sound.js';
import { normalize } from '../src/config.js';

function isolated(t) {
  const root = resolve(mkdtempSync(join(tmpdir(), 'notifier-audio-')));
  t.after(() => {
    assert.equal(dirname(root), resolve(tmpdir()));
    assert.match(root, /notifier-audio-[^\\/]+$/);
    rmSync(root, { recursive: true, force: true });
  });
  return root;
}

function assertPcm(wav) {
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(wav.readUInt32LE(16), 16);
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), SAMPLE_RATE);
  assert.equal(wav.readUInt32LE(28), SAMPLE_RATE * 2);
  assert.equal(wav.readUInt16LE(32), 2);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(40), wav.length - 44);
  assert.equal(wav.readInt16LE(44), 0);
  assert.equal(wav.readInt16LE(wav.length - 2), 0);
}

test('both fallback banks generate all three exact deterministic PCM fixtures', t => {
  const root = isolated(t);
  for (const [bank, signatures] of [['classic', SOUND_SIGNATURES], ['wood', WOOD_SIGNATURES]]) {
    const dir = join(root, bank);
    const files = ensureSoundFiles(dir, bank);
    const stamps = {};
    for (const key of ['success', 'error', 'warn']) {
      assert.equal(files[key], join(dir, key + '.wav'));
      const wav = readFileSync(files[key]);
      assertPcm(wav);
      assert.deepEqual(wav, synthesize(signatures[key], bank));
      assert.ok(wav.length > 44 && wav.length < SAMPLE_RATE * 2);
      stamps[key] = statSync(files[key]).mtimeMs;
    }
    assert.deepEqual(ensureSoundFiles(dir, bank), files);
    for (const key of Object.keys(files)) assert.equal(statSync(files[key]).mtimeMs, stamps[key]);
    assert.deepEqual(readdirSync(dir).sort(), ['error.wav', 'success.wav', 'warn.wav']);
  }
  assert.notDeepEqual(readFileSync(join(root, 'classic', 'success.wav')), readFileSync(join(root, 'wood', 'success.wav')));
});

test('legacy Leap export is inert and never adopts or replaces a local fixture', t => {
  const root = isolated(t);
  const absent = join(root, 'absent');
  assert.equal(ensureLeapSuccessSound(absent), '');
  assert.equal(existsSync(absent), false);
  const dir = join(root, 'local');
  mkdirSync(dir);
  const fixture = synthesize(SOUND_SIGNATURES.success);
  const target = join(dir, 'success.wav');
  writeFileSync(target, fixture);
  assert.equal(ensureLeapSuccessSound(dir), '');
  assert.deepEqual(readFileSync(target), fixture);
  assert.deepEqual(readdirSync(dir), ['success.wav']);
});

test('corrupt, oversized, and previous-bank caches are repaired with generated PCM', t => {
  const root = isolated(t);
  const files = ensureSoundFiles(root, 'classic');
  const sameLength = Buffer.from(readFileSync(files.success));
  sameLength[45] ^= 0x01;
  writeFileSync(files.success, sameLength);
  writeFileSync(files.error, Buffer.alloc(4 * 1024 * 1024 + 1));
  writeFileSync(files.warn, 'incomplete WAV');
  const repaired = ensureSoundFiles(root, 'wood');
  for (const key of Object.keys(repaired)) {
    assert.ok(repaired[key]);
    assert.deepEqual(readFileSync(repaired[key]), synthesize(WOOD_SIGNATURES[key], 'wood'));
  }
  assert.equal(readdirSync(root).some(name => name.includes('.tmp-')), false);
});

test('cache failures return empty affected paths without altering sibling sounds', t => {
  const root = isolated(t);
  mkdirSync(join(root, 'success.wav'));
  const files = ensureSoundFiles(root, 'wood');
  assert.equal(files.success, '');
  assert.equal(statSync(join(root, 'success.wav')).isDirectory(), true);
  assertPcm(readFileSync(files.error));
  assertPcm(readFileSync(files.warn));
  assert.equal(readdirSync(root).some(name => name.includes('.tmp-')), false);
  const blocked = join(root, 'blocked');
  writeFileSync(blocked, 'regular file');
  assert.deepEqual(ensureSoundFiles(blocked), { success: '', error: '', warn: '' });
  assert.equal(readFileSync(blocked, 'utf8'), 'regular file');
});

test('existing failure and approval signatures remain unchanged', () => {
  assert.equal(createHash('sha256').update(synthesize(WOOD_SIGNATURES.error, 'wood')).digest('hex'), '1095552ceb828353cdd2397c202adac437979e8bf4f5b2171d0936186dc9ae46');
  assert.deepEqual(WOOD_SIGNATURES.warn.map(s => [s.freq, s.ms]), [[440, 55], [0, 80], [554.37, 145]]);
  assert.notDeepEqual(WOOD_SIGNATURES.error, SOUND_SIGNATURES.error);
});

test('wood remains default and saved v1 and v2 sound selections stay usable', () => {
  assert.equal(normalize({}).sound.scheme, 'wood');
  for (const scheme of ['wood', 'semantic', 'system', 'none']) {
    assert.equal(normalize({ sound: { scheme } }).sound.scheme, scheme);
  }
  assert.equal(normalize({ sound: false }).sound.enabled, false);
  assert.equal(normalize({ sound: true }).sound.enabled, true);
});
