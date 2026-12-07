/**
 * Protocol 4 control-plane client.
 *
 * Protocol 3 let any process that could write the IPC directory forge control
 * messages: stop the host, dismiss cards, or answer an action with a fabricated
 * result. Protocol 4 sends those six control messages over a Windows named pipe
 * whose server checks the OS-reported client PID, the client token SID, and an
 * ancestry relationship before it accepts a single frame.
 *
 * What this client can and cannot do:
 *   - it authenticates the *channel*: the server knows the OS identity of this
 *     process, not a string this process typed;
 *   - it does not by itself make the queue/state/events files trustworthy. Those
 *     remain files and are documented as a weaker data channel.
 *
 * Framing matches the server: 4-byte little-endian payload length, then UTF-8
 * `key=value` lines in the same dialect the file transport used.
 */
import { connect } from 'node:net';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';

const MAX_PAYLOAD = 65536;
const CONNECT_TIMEOUT_MS = 8000;
const ACK_TIMEOUT_MS = 5000;

export class PipeError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'PipeError';
    this.code = code;
    this.details = details;
  }
}

export const PIPE_PROTOCOL = 4;
export const pipeNameFor = instance => `\\\\.\\pipe\\dsh-notifier-v4-${instance}`;

export function encodeKv(fields) {
  return Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => {
      if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(key)) throw new PipeError('frame-key-invalid', 'Control frame key is invalid');
      return key + '=' + String(value).replace(/\\/g, '\\\\').replace(/\r/g, '').replace(/\n/g, '\\n');
    })
    .join('\n') + '\n';
}

export function decodeKv(text) {
  const out = Object.create(null);
  for (const line of String(text).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const at = line.indexOf('=');
    if (at < 1) continue;
    out[line.slice(0, at)] = line.slice(at + 1).replace(/\\(\\|n)/g, (_, value) => (value === 'n' ? '\n' : '\\'));
  }
  return out;
}

export const frame = fields => {
  const payload = Buffer.from(encodeKv(fields), 'utf8');
  if (payload.length === 0 || payload.length > MAX_PAYLOAD) throw new PipeError('frame-size-invalid', 'Control frame size is invalid');
  const header = Buffer.alloc(4);
  header.writeInt32LE(payload.length, 0);
  return Buffer.concat([header, payload]);
};

/** Incremental parser: feed chunks, receive whole key=value objects. */
export class FrameReader extends EventEmitter {
  constructor() {
    super();
    this.buffer = Buffer.alloc(0);
    this.end = null;
  }
  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      if (this.buffer.length < 4) return;
      const length = this.buffer.readInt32LE(0);
      if (length <= 0 || length > MAX_PAYLOAD) {
        this.emit('protocol-error', new PipeError('frame-size-invalid', 'Control response frame size is invalid', { length }));
        return;
      }
      if (this.buffer.length < 4 + length) return;
      const payload = this.buffer.subarray(4, 4 + length).toString('utf8');
      this.buffer = this.buffer.subarray(4 + length);
      this.emit('message', decodeKv(payload));
    }
  }
}

export class PipeClient {
  constructor({ instance, protocol = PIPE_PROTOCOL, log = () => {}, connectFn = connect, clock = Date.now, connectTimeoutMs = CONNECT_TIMEOUT_MS } = {}) {
    if (typeof instance !== 'string' || !/^[0-9a-f]{16,32}$/.test(instance)) throw new PipeError('instance-invalid', 'Control pipe instance identifier is invalid');
    this.instance = instance;
    this.protocol = protocol;
    this.log = log;
    this.connectFn = connectFn;
    this.clock = clock;
    this.connectTimeoutMs = connectTimeoutMs;
    this.socket = null;
    this.reader = null;
    this.authed = false;
    this.pending = new Map();
    this.closed = false;
    this.lastError = '';
  }

  report(name, data) { try { this.log(name, data); } catch { /* diagnostics must not break control */ } }

  async open() {
    if (this.socket) return this;
    const socket = this.connectFn({ path: pipeNameFor(this.instance) });
    this.socket = socket;
    const reader = new FrameReader();
    this.reader = reader;
    reader.on('message', message => {
      if (message.type === 'hello-ok') {
        this.authed = true;
        return;
      }
      if (message.type === 'control-ack') {
        const waiter = this.pending.get(message.requestId);
        if (waiter) {
          this.pending.delete(message.requestId);
          waiter({ ok: message.ok === '1', reason: message.reason || '' });
        }
        return;
      }
      this.report('pipe-unknown-message', { type: String(message.type || '').slice(0, 32) });
    });
    reader.on('protocol-error', error => {
      this.lastError = error.code;
      this.report('pipe-protocol-error', { code: error.code });
      this.close();
    });
    socket.on('data', chunk => reader.push(chunk));
    socket.on('error', error => { this.lastError = error.code || 'socket-error'; this.report('pipe-socket-error', { code: this.lastError }); this.close(); });
    socket.on('close', () => { this.closed = true; this.authed = false; for (const [, resolve] of this.pending) resolve({ ok: false, reason: 'pipe-closed' }); this.pending.clear(); });

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new PipeError('pipe-connect-timeout', 'Control pipe connection timed out')), this.connectTimeoutMs);
      const done = error => { clearTimeout(timer); error ? reject(error) : resolve(); };
      socket.once('connect', () => done());
      socket.once('error', error => done(new PipeError('pipe-connect-failed', 'Control pipe could not be opened', { code: error.code })));
      socket.once('close', () => done(new PipeError('pipe-connect-failed', 'Control pipe closed before connecting')));
    });
    socket.write(frame({ type: 'hello', protocol: this.protocol, pid: String(process.pid), instance: this.instance }));
    // Handshake waits on real time: an injected logical clock must not be able to
    // make this loop spin forever.
    const deadline = Date.now() + this.connectTimeoutMs;
    while (!this.authed) {
      if (this.closed || Date.now() >= deadline) throw new PipeError('pipe-handshake-failed', 'Control pipe handshake was refused', { reason: this.lastError || 'closed' });
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    return this;
  }

  /** Sends one authenticated control message and waits for the server's ack. */
  async send(fields, { timeoutMs = ACK_TIMEOUT_MS } = {}) {
    await this.open();
    if (this.closed) throw new PipeError('pipe-closed', 'Control pipe is closed');
    const requestId = randomUUID();
    const message = { ...fields, requestId, instance: this.instance, protocol: this.protocol };
    if (typeof message.type !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(message.type)) throw new PipeError('message-type-invalid', 'Control message type is invalid');
    let settle;
    const reply = new Promise(resolve => { settle = resolve; this.pending.set(requestId, resolve); });
    this.socket.write(frame(message));
    // The resolver must be captured: the executor's parameter is not visible here.
    const timer = setTimeout(() => {
      if (this.pending.delete(requestId)) settle({ ok: false, reason: 'ack-timeout' });
    }, timeoutMs);
    timer.unref?.();
    try {
      return await reply;
    } finally {
      clearTimeout(timer);
    }
  }

  close() {
    this.closed = true;
    this.authed = false;
    try { this.socket?.destroy(); } catch { /* already gone */ }
    this.socket = null;
    this.reader = null;
  }
}

/** Reads the hello-ok line without inventing authentication. */
export const pipeDiagnostics = client => ({
  instance: client.instance,
  connected: !!client.socket && !client.closed,
  authed: client.authed,
  lastError: client.lastError,
});
