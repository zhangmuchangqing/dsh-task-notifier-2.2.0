import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { History } from '../src/history.js';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'notifier-g5-history-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return { root, file: join(root, 'history.jsonl') };
}

const create = (id, ts = 100) => ({
  id,
  kind: 'chat.completed',
  schemaVersion: 2,
  ts,
  deliveryState: 'created'
});

function quarantineFiles(root) {
  return readdirSync(root).filter(name => name.includes('.corrupt-')).map(name => join(root, name));
}

function quarantineName(file, bytes) {
  return `${file}.corrupt-${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.jsonl`;
}

test('G5-D tail remains readable but degrades, and rewrite preserves every source byte', t => {
  const { root, file } = fixture(t);
  const original = Buffer.from(JSON.stringify(create('valid')) + '\n{"tail":');
  writeFileSync(file, original);
  const h = new History(file);

  const status = h.readStatus();
  assert.equal(status.status, 'ok');
  assert.deepEqual(status.records.map(row => row.id), ['valid']);
  assert.equal(status.degraded, true);
  assert.ok(status.issues.some(issue => issue.code === 'history-truncated-tail'));

  assert.equal(h.append(create('new', 101)), true);
  const preserved = quarantineFiles(root);
  assert.equal(preserved.length, 1);
  assert.deepEqual(readFileSync(preserved[0]), original);
  assert.deepEqual(h.read().map(row => row.id), ['valid', 'new']);
});

test('G5-D refuses rewrite when degraded-source preservation fails', t => {
  const { file } = fixture(t);
  const original = Buffer.from(JSON.stringify(create('valid')) + '\n{"tail":');
  writeFileSync(file, original);
  const h = new History(file);
  h.preserveDegradedSource = () => false;

  assert.equal(h.append(create('blocked', 101)), false);
  assert.deepEqual(readFileSync(file), original);
});

test('G5-D never overwrites a mismatched user quarantine and saves a unique copy', t => {
  const { root, file } = fixture(t);
  const original = Buffer.from(JSON.stringify(create('valid')) + '\n{"tail":');
  writeFileSync(file, original);
  const userCopy = Buffer.from('user-owned-copy');
  const canonical = quarantineName(file, original);
  writeFileSync(canonical, userCopy);
  const h = new History(file);

  assert.equal(h.append(create('new', 101)), true);
  assert.deepEqual(readFileSync(canonical), userCopy);
  const preserved = quarantineFiles(root).filter(path => path !== canonical);
  assert.equal(preserved.length, 1);
  assert.deepEqual(readFileSync(preserved[0]), original);
});

test('G5-D repeated recovery is idempotent and does not create duplicate evidence', t => {
  const { root, file } = fixture(t);
  const original = Buffer.from(JSON.stringify(create('valid')) + '\n{"tail":');
  writeFileSync(file, original);
  const h = new History(file);

  assert.equal(h.append(create('first', 101)), true);
  assert.equal(h.append(create('second', 102)), true);
  const preserved = quarantineFiles(root);
  assert.equal(preserved.length, 1);
  assert.deepEqual(readFileSync(preserved[0]), original);
  assert.deepEqual(h.read().map(row => row.id), ['valid', 'first', 'second']);
});
