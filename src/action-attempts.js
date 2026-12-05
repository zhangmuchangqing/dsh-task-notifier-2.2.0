/** One engine-side owner for native action attempts. Transport retries never rerun an action. */
const SAFE_ATTEMPT = /^[0-9a-f]{32}$/;
const MAX_ATTEMPT_WINDOW = 10000;
const RESULT_RETRY_DELAY = 250;
const MAX_RESULT_SENDS = 3;
const ACK_GRACE_MS = 30000;
const DEFAULT_MUTE_DELAYS = [200, 400];

export function actionIdentity(event) {
  return `${event.instance}:${event.attemptId}`;
}

export class ActionAttempts {
  constructor({clock = Date.now, execute, send, acknowledge, onResult = () => {}, report = () => {}, muteDelays = DEFAULT_MUTE_DELAYS} = {}) {
    Object.assign(this, {clock, execute, send, acknowledge, onResult, report, muteDelays});
    this.workers = new Map();
    this.retired = new Set();
    // Bounded, in-memory settlement memory. Keeps enough identity + result to reconcile a
    // late native ACK after the worker was retired (cancellation, shutdown, timeout) without
    // ever re-running the business action.
    this.settled = new Map();
    this.disposed = false;
  }
  begin(event, row) {
    const {id, instance, attemptId} = event;
    const deadline = Number(event.deadline), now = this.clock();
    const action = event.type === 'open-request' ? 'open' : event.type === 'mute-request' ? 'mute' : '';
    if (this.disposed || !action || !SAFE_ATTEMPT.test(attemptId ?? '') || !Number.isSafeInteger(deadline)
      || deadline <= now || deadline - now > MAX_ATTEMPT_WINDOW || row.deliveryState !== 'shown' || !row.shown) {
      this.acknowledge(event);
      return false;
    }
    const key = actionIdentity(event);
    if (this.retired.has(key)) { this.acknowledge(event); return false; }
    const existing = this.workers.get(key);
    if (existing) {
      // The same journal item is deliberately retained until settlement; drop only copies.
      if (existing.event._file !== event._file) this.acknowledge(event);
      return true;
    }
    const settled = this.settled.get(key);
    if (settled) {
      // A previously settled attempt must never be reopened, not even after a crash or
      // journal replay. Reconciliation happens only through applied() (native evidence).
      this.acknowledge(event);
      return true;
    }
    // One pending button operation per native card. A subsequent operation may arrive
    // before JS has seen the predecessor's native ACK, so retire only if it is terminal.
    if ([...this.workers.values()].some(w => w.id === id && w.instance === instance && !w.result && w.deadline > now)) {
      this.acknowledge(event);
      return false;
    }
    const controller = new AbortController();
    const w = {key,id,instance,attemptId,action,deadline,event,row,controller,result:null,sends:0,nextSend:0,retries:0,timer:null,retry:null};
    const timer = setTimeout(() => this.expire(w), Math.max(1, deadline - now));
    w.timer = timer; timer.unref?.();
    this.workers.set(key, w);
    this.run(w);
    return true;
  }
  run(w) {
    const {signal} = w.controller;
    void Promise.resolve().then(() => {
      if (signal.aborted || this.clock() >= w.deadline) return {ok:false,reason:'timeout'};
      return this.execute(w.action, w.row, {signal,attemptId:w.attemptId,instance:w.instance,deadline:w.deadline});
    }).then(result => this.settle(w, result), error => this.settle(w, {ok:false,reason:'operation-failed',error}));
  }
  settle(w, result) {
    if (this.workers.get(w.key) !== w || w.controller.signal.aborted || w.result) return;
    const now = this.clock();
    if (now >= w.deadline) { this.retire(w,'timeout'); return; }
    const next = this.muteDelays[w.retries];
    if (w.action === 'mute' && result?.ok === false && result.retryable === true && next !== undefined && now + next < w.deadline) {
      w.retries++;
      w.retry = setTimeout(() => { w.retry = null; this.run(w); }, next);
      w.retry.unref?.();
      return;
    }
    const ok = result === true || result?.ok === true;
    const stage = ok && w.action === 'open' ? 'navigation-submitted' : ok ? 'mute-committed' : '';
    const reason = !ok && typeof result?.reason === 'string' && /^[a-z][a-z0-9-]{0,79}$/.test(result.reason)
      ? result.reason : ok ? '' : 'action-rejected';
    w.result = {ok,stage,reason};
    this.flush(w);
  }
  flush(w) {
    const now = this.clock();
    if (now >= w.deadline) { this.expire(w); return; }
    if (!w.result || w.sends >= MAX_RESULT_SENDS || now < w.nextSend) return;
    const {id,instance,attemptId,action,deadline} = w;
    const {ok,stage,reason} = w.result;
    w.sends++;
    w.nextSend = now + RESULT_RETRY_DELAY;
    this.send({type:'action-result',id,attemptId,action,ok:ok ? 1 : 0,stage,reason}, {expectedInstance:instance,deadline});
  }
  tick() { for (const w of this.workers.values()) this.flush(w); }
  applied(event) {
    const key = actionIdentity(event);
    const active = this.workers.get(key), w = active || this.settled.get(key);
    if (!w) return true; // duplicate, native-only wake, or unknown generation
    if (!w.result || w.id !== event.id || w.action !== event.action || w.deadline !== Number(event.deadline)
      || (w.result.ok ? '1' : '0') !== String(event.ok) || w.result.stage !== (event.stage || '')) return true;
    const at = Number(event.ts);
    if (!Number.isSafeInteger(at) || at <= 0 || at >= w.deadline || this.clock() >= w.deadline + ACK_GRACE_MS) return true;
    if (!active && w.recorded) return true; // already reconciled; idempotent
    // The native ACK may race the history lock. Keep both source and ACK until committed.
    if (!this.onResult(w, at)) return false;
    if (active) this.retire(w, w.result.ok ? 'succeeded' : w.result.reason, {recorded:true});
    else { w.recorded = true; this.report('applied-after-settle',{id:w.id,action:w.action,reason:w.outcome}); }
    return true;
  }
  expire(w) {
    if (!w.sends || this.clock() >= w.deadline + ACK_GRACE_MS) this.retire(w,'timeout');
  }
  expired(event) {
    const w = this.workers.get(actionIdentity(event));
    if (w && w.id === event.id && w.action === event.action && w.deadline === Number(event.deadline) && !w.sends) this.retire(w,'timeout');
  }
  cancelCard(id, instance) {
    for (const w of this.workers.values()) if (w.id === id && w.instance === instance) {
      // Stop executing, but keep settlement memory when a result was already sent to Native.
      w.controller.abort();
      clearTimeout(w.timer); clearTimeout(w.retry);
      this.retire(w, 'cancelled');
    }
  }
  retire(w, reason, {recorded} = {}) {
    if (this.workers.get(w.key) !== w) return;
    this.workers.delete(w.key);
    clearTimeout(w.timer); clearTimeout(w.retry);
    w.controller.abort();
    this.retired.add(w.key);
    if (this.retired.size > 1024) this.retired.delete(this.retired.values().next().value);
    // Keep enough to reconcile a late applied event; never keep a reusable authorization.
    this.settled.set(w.key, {
      key:w.key, id:w.id, instance:w.instance, attemptId:w.attemptId, action:w.action,
      deadline:w.deadline, result:w.result, outcome:reason,
      recorded:recorded === undefined ? !(w.result && w.sends > 0) : recorded,
      expires:w.deadline + ACK_GRACE_MS,
    });
    if (this.settled.size > 1024) this.pruneSettled();
    this.acknowledge(w.event);
    if (reason !== 'succeeded') this.report('action-settled', {id:w.id,action:w.action,reason});
  }
  pruneSettled() {
    const now = this.clock();
    for (const [key,entry] of this.settled) if (entry.expires <= now || entry.recorded) {
      if (!entry.recorded && entry.expires > now) continue;
      this.settled.delete(key);
    }
    while (this.settled.size > 1024) this.settled.delete(this.settled.keys().next().value);
  }
  /** Called after final drain. Returns attempt identities whose native result stayed unknown. */
  finalize() {
    const unknown = [];
    for (const entry of this.settled.values()) if (!entry.recorded && entry.expires > this.clock()) {
      unknown.push({id:entry.id,action:entry.action,attemptId:entry.attemptId,outcome:entry.outcome});
    }
    this.pruneSettled();
    return unknown;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const w of [...this.workers.values()]) this.retire(w, w.sends > 0 ? 'shutdown-unknown' : 'cancelled');
  }
}
