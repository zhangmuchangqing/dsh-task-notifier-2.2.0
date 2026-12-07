import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PipeClient, FrameReader, frame, encodeKv, decodeKv, PIPE_PROTOCOL, pipeNameFor, PipeError } from '../src/pipe-client.js';

const INSTANCE = 'a'.repeat(24);
const plain = value => Object.assign({}, value);

/** Minimal socket double: records writes, lets the test push server frames. */
class FakeSocket extends EventEmitter {
  constructor() {
    super();
    this.written = [];
    this.destroyed = false;
  }
  write(buffer) { this.written.push(buffer); return true; }
  connect() { setImmediate(() => this.emit('connect')); }
  destroy() { this.destroyed = true; this.emit('close'); }
  feed(fields) { this.emit('data', frame(fields)); }
}

function client(overrides = {}) {
  const socket = new FakeSocket();
  const events = [];
  const instance = {
    instance: INSTANCE,
    log: (name, data) => events.push([name, data]),
    connectFn: () => { socket.connect(); return socket; },
    clock: () => 1000,
    connectTimeoutMs: 300,
    ...overrides,
  };
  const pipe = new PipeClient(instance);
  return { pipe, socket, events };
}

test('frame encodes a length prefix and the key=value dialect the server parses', () => {
  const buffer = frame({ type: 'hello', protocol: PIPE_PROTOCOL, instance: INSTANCE });
  assert.equal(buffer.readInt32LE(0), buffer.length - 4);
  assert.deepEqual(plain(decodeKv(buffer.subarray(4).toString('utf8'))),
    { type: 'hello', protocol: '4', instance: INSTANCE });
});

test('kv encoding escapes backslashes and newlines without inventing fields', () => {
  const text = encodeKv({ type: 'dismiss', id: 'a\\b', reason: 'x\ny' });
  assert.deepEqual(plain(decodeKv(text)), { type: 'dismiss', id: 'a\\b', reason: 'x\ny' });
});

test('an invalid frame length is reported as a protocol error, not parsed', () => {
  const reader = new FrameReader();
  const errors = [];
  reader.on('protocol-error', error => errors.push(error));
  const bad = Buffer.alloc(8);
  bad.writeInt32LE(65537, 0);
  reader.push(bad);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].code, 'frame-size-invalid');
});

test('the client refuses a malformed instance instead of guessing a pipe name', () => {
  assert.throws(() => new PipeClient({ instance: 'not-a-hex-instance' }), error => error.code === 'instance-invalid');
  assert.equal(pipeNameFor('0123456789abcdef0123456789abcdef'), '\\\\.\\pipe\\dsh-notifier-v4-0123456789abcdef0123456789abcdef');
});

test('handshake requires a server hello-ok before any control message is sent', async () => {
  const { pipe, socket } = client();
  const opening = pipe.open();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(pipe.authed, false);
  assert.equal(socket.written.length, 1, 'only the hello frame is written before authentication');
  socket.feed({ type: 'hello-ok', protocol: '4' });
  await opening;
  assert.equal(pipe.authed, true);
});

test('a rejected connection surfaces as a handshake failure', async () => {
  const { pipe, socket } = client();
  const opening = pipe.open().catch(error => error);
  await new Promise(resolve => setImmediate(resolve));
  socket.destroy();
  const error = await opening;
  assert.equal(error.code, 'pipe-handshake-failed');
  assert.equal(pipe.authed, false);
});

test('control messages carry requestId and instance, and only a matching ack settles', async () => {
  const { pipe, socket } = client();
  const opening = pipe.open();
  await new Promise(resolve => setImmediate(resolve));
  socket.feed({ type: 'hello-ok', protocol: '4' });
  await opening;
  const pending = pipe.send({ type: 'dismiss', id: 'card-1' });
  await new Promise(resolve => setImmediate(resolve));
  const sent = plain(decodeKv(socket.written.at(-1).subarray(4).toString('utf8')));
  assert.equal(sent.type, 'dismiss');
  assert.equal(sent.instance, INSTANCE);
  assert.match(sent.requestId, /^[0-9a-f-]{36}$/);
  socket.feed({ type: 'control-ack', requestId: 'someone-else', ok: '1' });
  socket.feed({ type: 'control-ack', requestId: sent.requestId, ok: '0', reason: 'instance-mismatch' });
  const ack = await pending;
  assert.deepEqual(ack, { ok: false, reason: 'instance-mismatch' });
});

test('an ack timeout never reports success', async () => {
  const { pipe, socket } = client();
  const opening = pipe.open();
  await new Promise(resolve => setImmediate(resolve));
  socket.feed({ type: 'hello-ok', protocol: '4' });
  await opening;
  const ack = await pipe.send({ type: 'exit' }, { timeoutMs: 30 });
  assert.deepEqual(ack, { ok: false, reason: 'ack-timeout' });
  pipe.close();
});

test('an invalid message type is refused before anything is written', async () => {
  const { pipe, socket } = client();
  const opening = pipe.open();
  await new Promise(resolve => setImmediate(resolve));
  socket.feed({ type: 'hello-ok', protocol: '4' });
  await opening;
  const before = socket.written.length;
  await assert.rejects(pipe.send({ type: 'Bad Type!' }), error => error.code === 'message-type-invalid');
  assert.equal(socket.written.length, before, 'a rejected frame must not reach the pipe');
  pipe.close();
});

test('a closed pipe fails pending and later messages instead of hanging', async () => {
  const { pipe, socket } = client();
  const opening = pipe.open();
  await new Promise(resolve => setImmediate(resolve));
  socket.feed({ type: 'hello-ok', protocol: '4' });
  await opening;
  const pending = pipe.send({ type: 'clear' });
  await new Promise(resolve => setImmediate(resolve));
  socket.destroy();
  const ack = await pending;
  assert.deepEqual(ack, { ok: false, reason: 'pipe-closed' });
  await assert.rejects(pipe.send({ type: 'clear' }), error => error.code === 'pipe-closed');
});

test('diagnostics never claim authentication just because a socket exists', () => {
  const { pipe } = client();
  assert.equal(pipe.authed, false);
  assert.equal(pipe.closed, false);
});
