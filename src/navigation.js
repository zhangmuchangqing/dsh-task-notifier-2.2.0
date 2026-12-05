/** Owner-authenticated navigation protocol 3. Claim is a one-way submission fence.
 * Only a focused client holding an offer can claim. A lost claim response is
 * ambiguous, so claimed work is never reassigned or returned by poll again.
 * Success proves synchronous openSession submission, never content readiness.
 */
import { randomUUID } from 'node:crypto';
const safeId = value => typeof value === 'string' && /^[\w.:-]{1,160}$/.test(value);
const result = (ok, reason = '') => ({ ok, stage: ok ? 'navigation-submitted' : '', reason });
export const NAVIGATION_PROTOCOL = 3;
export class NavigationBroker {
  constructor({ clock = Date.now, knownSession = () => true, timeoutMs = 7000, offerMs = 2500 } = {}) {
    this.clock = clock; this.knownSession = knownSession; this.timeoutMs = timeoutMs; this.offerMs = offerMs;
    this.clients = new Map(); this.pending = new Map(); this.completed = new Map(); this.disposed = false;
  }
  sweep() {
    const now = this.clock();
    for (const [id, client] of this.clients) if (now - client.seen >= 30000) { this.clients.delete(id); this.releaseClient(id); }
    for (const [attemptId, p] of this.completed) if (now > p.deadline + 5000) this.completed.delete(attemptId);
    for (const p of this.pending.values()) {
      if (now >= p.deadline) this.finish(p, result(false, p.claimed ? 'submission-unknown' : 'timeout'));
      else if (!p.claimed && p.lease && now >= p.offerDeadline) this.clearOffer(p);
    }
  }
  get available() { this.sweep(); return !this.disposed && this.clients.size > 0; }
  request(row, { attemptId, deadline, signal } = {}) {
    this.sweep();
    if (this.disposed) return Promise.resolve(result(false, 'disposed'));
    if (!safeId(attemptId) || !safeId(row?.id) || !safeId(row?.sessionId) || !Number.isSafeInteger(deadline)) return Promise.resolve(result(false, 'invalid-attempt'));
    const old = this.pending.get(attemptId) || this.completed.get(attemptId);
    if (old) return old.id === row.id && old.sessionId === row.sessionId && old.deadline === deadline
      ? old.promise : Promise.resolve(result(false, 'attempt-conflict'));
    if (signal?.aborted) return Promise.resolve(result(false, 'cancelled'));
    const expiresAt = deadline;
    if (expiresAt <= this.clock()) return Promise.resolve(result(false, 'timeout'));
    if (expiresAt - this.clock() > 60000) return Promise.resolve(result(false, 'invalid-deadline'));
    let known = false;
    try { known = this.knownSession(row.sessionId) === true; } catch { /* Capability failure must refuse submission. */ }
    if (!known) return Promise.resolve(result(false, 'session-unavailable'));
    if (!this.clients.size) return Promise.resolve(result(false, 'no-desktop-client'));
    // Retain terminal attempt identities for this runtime; never evict and replay.
    if (this.pending.size >= 8 || this.completed.size >= 1024) return Promise.resolve(result(false, 'busy'));
    let resolve;
    const promise = new Promise(r => { resolve = r; });
    const p = { id: row.id, sessionId: row.sessionId, attemptId, deadline: expiresAt, promise, resolve,
      clientId: null, lease: null, claimed: false, offerDeadline: 0, signal };
    p.abort = () => this.finish(p, result(false, p.claimed ? 'submission-unknown' : 'cancelled'));
    p.timer = setTimeout(() => this.finish(p, result(false, p.claimed ? 'submission-unknown' : 'timeout')), Math.max(1, expiresAt - this.clock()));
    p.timer.unref?.(); this.pending.set(attemptId, p);
    signal?.addEventListener('abort', p.abort, { once: true });
    if (signal?.aborted) p.abort();
    return promise;
  }
  clearOffer(p) { p.clientId = null; p.lease = null; p.offerDeadline = 0; }
  releaseClient(clientId) { for (const p of this.pending.values()) if (!p.claimed && p.clientId === clientId) this.clearOffer(p); }
  poll(clientId, focused) {
    this.sweep();
    if (this.disposed || !safeId(clientId) || typeof focused !== 'boolean') return null;
    if (this.clients.size >= 32 && !this.clients.has(clientId)) return null;
    this.clients.set(clientId, { seen: this.clock(), focused });
    if (!focused) { this.releaseClient(clientId); return null; }
    for (const p of this.pending.values()) {
      if (p.claimed || p.clientId && p.clientId !== clientId) continue;
      if (!p.lease) { p.clientId = clientId; p.lease = randomUUID(); p.offerDeadline = Math.min(p.deadline, this.clock() + this.offerMs); }
      return { protocol: NAVIGATION_PROTOCOL, id: p.id, attemptId: p.attemptId, sessionId: p.sessionId,
        lease: p.lease, expiresAt: p.deadline, offerExpiresAt: p.offerDeadline };
    }
    return null;
  }
  matches(p, value) { return p && p.clientId === value.clientId && p.lease === value.lease; }
  claim(value) {
    this.sweep();
    const p = this.pending.get(value.attemptId), client = this.clients.get(value.clientId);
    if (!this.matches(p, value) || p.claimed || !client?.focused || this.clock() >= p.offerDeadline) return { proceed: false };
    p.claimed = true;
    return { proceed: true, expiresAt: p.deadline };
  }
  release(value) {
    this.sweep();
    const p = this.pending.get(value.attemptId);
    if (!this.matches(p, value) || p.claimed) return false;
    this.clearOffer(p); return true;
  }
  ack(value) {
    this.sweep();
    if (!['navigation-submitted', 'submission-unknown'].includes(value.outcome)) return false;
    const submitted = value.outcome === 'navigation-submitted';
    const p = this.pending.get(value.attemptId);
    if (!this.matches(p, value) || !p.claimed) {
      const old = this.completed.get(value.attemptId);
      return !!(this.matches(old, value) && old.acknowledged && old.outcome === value.outcome);
    }
    p.acknowledged = true; p.outcome = value.outcome;
    this.finish(p, submitted ? result(true) : result(false, 'submission-unknown'));
    return true;
  }
  finish(p, value) {
    if (this.pending.get(p.attemptId) !== p) return;
    clearTimeout(p.timer); p.signal?.removeEventListener('abort', p.abort);
    this.pending.delete(p.attemptId); this.completed.set(p.attemptId, p);
    p.signal = null; p.resolve(value);
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const p of this.pending.values()) this.finish(p, result(false, p.claimed ? 'submission-unknown' : 'cancelled'));
    this.clients.clear();
  }
}
export function registerNavigationBridge(ctx, broker) {
  const owner = new AbortController(), off = [];
  try {
    for (const action of ['poll', 'claim', 'release', 'result']) off.push(ctx.connection.fetch.register({
      path: '/api/task-notifier/navigation/' + action, methods: ['POST'], requestBody: 'streaming',
      fetch: async request => {
        const reply = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
        const refuse = status => reply({ ok: false, error: { code: 'invalid-navigation-request' } }, status);
        if (request.method !== 'POST') return refuse(405);
        if (new URL(request.url).search) return refuse(400);
        if ((request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') return refuse(415);
        const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 3000);
        const signal = AbortSignal.any([request.signal, owner.signal, controller.signal]);
        let reader;
        try {
          signal.throwIfAborted();
          if (!request.body) return refuse(400);
          reader = request.body.getReader(); const chunks = []; let length = 0;
          const cancel = () => { void reader.cancel().catch(() => {}); }; signal.addEventListener('abort', cancel, { once: true });
          try {
            for (;;) {
              signal.throwIfAborted(); const { value, done } = await reader.read(); signal.throwIfAborted();
              if (done) break; length += value.byteLength;
              if (length > 2048) { await reader.cancel(); return refuse(413); } chunks.push(value);
            }
          } finally { signal.removeEventListener('abort', cancel); }
          const bytes = new Uint8Array(length); let offset = 0;
          for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
          const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
          if (!body || Array.isArray(body) || typeof body !== 'object' || body.protocol !== NAVIGATION_PROTOCOL || !safeId(body.clientId)) return refuse(400);
          if (action === 'poll') {
            if (Object.keys(body).some(k => !['protocol', 'clientId', 'focused'].includes(k)) || typeof body.focused !== 'boolean') return refuse(400);
            return reply({ ok: true, value: broker.poll(body.clientId, body.focused) });
          }
          const keys = ['protocol', 'clientId', 'attemptId', 'lease', ...(action === 'result' ? ['outcome'] : [])];
          if (Object.keys(body).some(k => !keys.includes(k)) || !safeId(body.attemptId) || !safeId(body.lease) || action === 'result' && !['navigation-submitted', 'submission-unknown'].includes(body.outcome)) return refuse(400);
          if (action === 'claim') return reply({ ok: true, value: broker.claim(body) });
          return reply({ ok: true, value: { accepted: action === 'release' ? broker.release(body) : broker.ack(body) } });
        } catch { return refuse(signal.aborted ? 408 : 400); }
        finally { clearTimeout(timeout); reader?.releaseLock(); }
      },
    }));
  } catch (error) { owner.abort(); for (const release of off) void release(); throw error; }
  return async () => { owner.abort(); await Promise.all(off.map(release => release())); };
}
