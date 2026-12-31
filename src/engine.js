/** Runtime policy and durable receipt lifecycle, with injectable host/history boundaries. */
import { randomUUID } from 'node:crypto';
import { loadConfig } from './config.js';
import { KIND_META, composeNotification, workspaceName } from './message.js';
import { ActionAttempts } from './action-attempts.js';

const errorText = error => error instanceof Error ? error.message : String(error);
const targeted = (row, target) => row.sessionId === target || row.key === `${row.kind}:${target}`;
export function triggerDecision(cfg, state, { force = false } = {}) {
  if (force) return { ok: true };
  // A Do-Not-Disturb quiet state only silences sound; it must never decide display.
  // Display is governed by the trigger mode below (see quietForSound).
  if (cfg.trigger.mode === 'always') return { ok: true };
  if (cfg.trigger.mode === 'tray-only') return state?.trayKnown ? { ok: state.inTray, reason: state.inTray ? '' : 'not-in-tray' } : { ok: false, reason: 'tray-state-unavailable' };
  if (!state?.windowKnown) return { ok: false, reason: 'window-state-unavailable' };
  return { ok: !state.foreground, reason: state.foreground ? 'foreground' : '' };
}

/** Whether the OS quiet state should mute sound only (never display). */
export function quietForSound(cfg, state) {
  return cfg.sound.quietWhenDoNotDisturb !== false && [1, 2, 3, 4, 6].includes(state?.notificationState);
}

export class NotificationEngine {
  constructor({ getConfig, history, host, sounds = {}, clock = Date.now, log = () => {}, persistMute = async () => false,
    onOpenRequested = async () => false, shutdownTimeoutMs = 5000, actionClock = clock, muteDelays,
    epoch = { generation: '', startedAt: 0, helperInstance: null }, actionJournal = null } = {}) {
    this.getConfig = getConfig; this.history = history; this.host = host; this.sounds = sounds; this.clock = clock;
    this.log = log; this.shutdownTimeoutMs = shutdownTimeoutMs;
    this.live = new Map(); this.dedupe = new Map(); this.lastSound = new Map(); this.pendingMarks = new Map();
    this.disposed = false; this.disposal = null; this.draining = null;
    // A runtime generation fences replay of pre-restart action requests. It carries no
    // credential: it only says "this process started at T and was bound to helper instance X".
    this.epoch = epoch;
    this.actionJournal = actionJournal;
    this.unknownActions = [];
    this.journalByAttempt = new Map();
    this.journalRecovery = [];
     this.journalRecoveryError = null;
    if (this.actionJournal) { try { this.journalRecovery = this.actionJournal.recover(); } catch (e) { this.report('action-journal-recovery-failed',{code:e.code||'journal-error'}); this.journalRecoveryError = e.code||'journal-error'; } }
    this.actions = new ActionAttempts({
      clock:actionClock, muteDelays,
      execute:async(action,row,attempt) => {
        if (!this.actionJournal) return action === 'open' ? onOpenRequested(row,{...attempt,signal:attempt.signal,instance:attempt.instance,deadline:attempt.deadline}) : persistMute(row.sessionId,{...attempt,signal:attempt.signal,deadline:attempt.deadline});
        if (this.journalRecoveryError) return {ok:false,reason:'journal-recovery-failed'};
        {
          const event={instance:attempt.instance||this.host.lastState?.instance,id:row.id,attemptId:attempt.attemptId,deadline:attempt.deadline};
          let record;
          try {
            // A request already applied by the Helper is answered from its journal record,
            // not re-executed. This covers retries after a lost applied event.
            const key=this.actionJournal.keyFor(event);
            record=this.actionJournal.read(key);
            // result-ready after a crash: the business result is durable, so the replay
            // is answered from the record (at-most-once result delivery, never re-execution).
            if (record?.state === 'applied' || record?.state === 'result-ready') {
              const ok=record.outcome?.status === 'succeeded';
              return {ok,stage:record.outcome?.stage||'',reason:record.outcome?.reason||(ok?'':'duplicate-already-applied')};
            }
            if (!record) record=this.actionJournal.reserve(event,{generation:this.epoch.generation,action}).record;
            if (record.state === 'unknown') return {ok:false,reason:'action-unknown'};
            if (record.state !== 'prepared' || record.action !== action || record.deadline !== Number(attempt.deadline))
              return {ok:false,reason:'already-started'};
            const owner=`${this.epoch.generation}:${attempt.attemptId}:${randomUUID()}`;
            const claim=this.actionJournal.claim(record.key,{owner,action,deadline:attempt.deadline});
            if (!claim.ok) return {ok:false,reason:claim.reason||'already-claimed'};
            record=claim.record;
            if (!this.actionJournal.markStarted(record.key,claim.token)) return {ok:false,reason:'journal-unavailable'};
            this.journalByAttempt.set(attempt.attemptId,{key:record.key,token:claim.token});
          } catch(error) { return {ok:false,reason:'journal-unavailable'}; }
          const binding=this.journalByAttempt.get(attempt.attemptId);
          if (attempt.signal?.aborted || Date.now() >= attempt.deadline) {
            this.actionJournal.markUnknown(binding.key,'cancelled-before-execution',binding.token);
            return {ok:false,reason:'cancelled'};
          }
        }
        let result;
        try { result = action === 'open' ? await onOpenRequested(row,attempt) : await persistMute(row.sessionId,{...attempt,signal:attempt.signal,deadline:attempt.deadline}); }
        catch (error) { result={ok:false,reason:'operation-failed'}; }
        if (this.actionJournal) {
          const binding=this.journalByAttempt.get(attempt.attemptId);
          if (binding) {
            // A retryable failure is emitted only before the writer took the serialized
            // lock, so the action provably did not commit. Release the claim so the
            // bounded retry can re-enter the prepared record; the binding stays so the
            // final native ack can still resolve this identity durably.
            if (result && result.ok === false && result.retryable === true) {
              if (this.actionJournal.release(binding.key,binding.token)) return result;
              // The release itself failed: fence instead of guessing.
              this.actionJournal.markUnknown(binding.key,'retry-release-failed',binding.token);
              return {ok:false,reason:'action-unknown'};
            }
            if (!this.actionJournal.markResult(binding.key,result,binding.token)) {
              // The side effect may have happened, but the durable result did not. Refuse to
              // claim success or retry the action; the journal's started state recovers as unknown.
              this.actionJournal.markUnknown(binding.key,'result-persistence-failed',binding.token);
              return {ok:false,reason:'action-unknown'};
            }
          }
        }
        return result;
      },
      send:(result,binding) => {
        if (this.actionJournal) {
          const binding=this.journalByAttempt.get(result.attemptId);
          if (binding) {
            const record=this.actionJournal.read(binding.key);
            if (!record) return false;
            // A success reply must reference a durable result fact. A failure reply may
            // additionally follow a released claim (provably no committed effect) or an
            // unknown fence; it must never leave while an execution is still in flight.
            if (String(result.ok) === '1' && !['result-ready','applied'].includes(record.state)) return false;
            if (String(result.ok) === '0' && ['claimed','started'].includes(record.state)) return false;
          }
        }
        return this.host.control(result,binding);
      },
      acknowledge:event => this.host.ackEvent?.(event),
      onResult:(worker,at) => {
        if (worker.result.ok && !this.mark(worker.id, worker.action === 'mute'
          ? {muted:true,mutedAt:at} : {clicked:true,clickedAt:at,clickStage:worker.result.stage})) return false;
        if (this.actionJournal) {
          const binding=this.journalByAttempt.get(worker.attemptId);
          if (binding) {
            const record=this.actionJournal.read(binding.key);
            // Already-fenced identities are terminal: ack the event instead of wedging
            // the drain with an update that can never succeed.
            if (record && ['unknown','refused'].includes(record.state)) return true;
            // A released claim whose retries were exhausted has no result-ready fact;
            // the native ok=0 ack is the durable terminal outcome for this identity.
            if (record?.state === 'prepared' && worker.result.ok === false) {
              return this.actionJournal.markRefused(binding.key,worker.result);
            }
            if (!this.actionJournal.markApplied(binding.key,at,worker.result,binding.token)) {
              // The external effect may already have happened. A failed applied
              // write is therefore an unknown outcome and must fence all retries.
              this.actionJournal.markUnknown(binding.key,'applied-persistence-failed',binding.token);
              return false;
            }
          }
        }
        return true;
      },
      report:(name,data) => this.report(name,data),
    });
  }
  report(name, data) { try { this.log(name, data); } catch { /* Diagnostics cannot affect the main task. */ } }
  config() { const cfg = loadConfig(this.getConfig()); this.history.limit = cfg.advanced.historyLimit; return cfg; }
  mark(id, patch) {
    try { if (this.history.markById(id, patch)) return true; }
    catch (e) { this.report('history-update-error', { id, error: errorText(e) }); }
    this.report('history-update-rejected', { id, state: patch.deliveryState }); return false;
  }
  queueMark(id, patch, receipt, kind = 'patch') {
    const list = this.pendingMarks.get(id) || [];
    if (list.length < 8) list.push({patch,receipt,kind,expires:Date.now()+30000});
    this.pendingMarks.set(id,list);
    return this.flushMarks(id);
  }
  flushMarks(id) {
    const list = this.pendingMarks.get(id);
    if (!list) return true;
    while (list.length) {
      const next = list[0], lookup = this.history.lookup(id);
      if (next.expires <= Date.now()) {
        this.report('history-update-expired',{id,kind:next.kind});
        list.shift(); // receipt remains for bounded on-disk reconciliation
        continue;
      }
      if (lookup.status === 'error') return false;
      if (lookup.status === 'ok') {
        const row = lookup.record;
        const patch = next.patch;
        const committed = next.kind === 'paint' ? row.paintVerified || this.history.recordPaint(id,patch)
          : next.kind === 'close' ? row.closed || this.history.recordClose(id,patch)
          : patch.deliveryState === 'queued' && ['shown','suppressed','failed','disposed'].includes(row.deliveryState)
            ? row.enqueuedAt !== undefined || this.mark(id,{enqueuedAt:patch.enqueuedAt})
            : this.mark(id,patch);
        if (!committed) return false;
      }
      // History can intentionally be cleared or evicted; don't reconstruct deleted rows.
      if (next.receipt && this.host.ackReceipt && !this.host.ackReceipt(next.receipt)) return false;
      list.shift();
    }
    this.pendingMarks.delete(id); return true;
  }
  suppress(record, reason) {
    record.deliveryState = 'suppressed'; record.suppressed = reason; record.muted = reason.startsWith('muted-');
    if (!this.history.append(record)) return { ok: false, id: record.id, status: 'failed', reason: 'history-unwritable' };
    return { ok: false, id: record.id, status: 'suppressed', reason };
  }
  async deliver(kind, payload = {}, options = {}) {
    let cfg, meta;
    try { cfg = this.config(); meta = KIND_META[kind]; if (!meta) throw Error('Unsupported notification kind'); }
    catch (e) { return { ok: false, status: 'failed', reason: errorText(e) }; }
    if (this.disposed || options.signal?.aborted) return { ok: false, status: 'disposed', reason:'cancelled' };
    if (this.pendingMarks.size >= 512) return {ok:false,status:'failed',reason:'history-backlog'};
    const at = this.clock(), id = randomUUID(), workspace = workspaceName(payload.cwd) || payload.workspace || '';
    const target = payload.targetId || payload.sessionId || payload.taskId || id, key = kind + ':' + target;
    const durationMs = meta.failed ? cfg.behavior.durationMs.failure : meta.severity === 'warn' ? cfg.behavior.durationMs.confirm : cfg.behavior.durationMs.success;
    const { message, record } = composeNotification({ ...payload, id, key, kind, workspace, at, durationMs, showSuggestion: cfg.behavior.showSuggestion });
    Object.assign(message, { id, key, soundFile: '' }); Object.assign(record, { id, kind, key });
    let identity, reservation, delivered = false, soundReservation;
    if (!options.force) {
      if (!cfg.enabled) return this.suppress(record, 'disabled');
      if (!cfg.events[meta.eventKey]) return this.suppress(record, 'event-off');
      if (cfg.filters.mutedSessionIds.includes(payload.sessionId)) return this.suppress(record, 'muted-session');
      if (cfg.filters.mutedWorkspaces.includes(workspace)) return this.suppress(record, 'muted-workspace');
      const text = [record.object, record.detail].join(' ').toLowerCase();
      if (cfg.filters.ignoreKeywords.some(k => text.includes(k.toLowerCase()))) return this.suppress(record, 'ignored-keyword');
      identity = payload.eventIdentity ? key + ':' + payload.eventIdentity : key;
      const prev = this.dedupe.get(identity);
      if (prev && at - prev.at < cfg.behavior.dedupeMs) return this.suppress(record, 'dedupe');
      reservation = { at, id }; this.dedupe.set(identity, reservation);
      if (this.dedupe.size > 1000) for (const [k, v] of this.dedupe) if (at - v.at > 60000) this.dedupe.delete(k);
      if (this.dedupe.size > 2000) this.dedupe.delete(this.dedupe.keys().next().value);
    }
    const controller = new AbortController(), abort = () => controller.abort();
    options.signal?.addEventListener('abort', abort, { once: true }); if (options.signal?.aborted) abort();
    let finish;
    const done = new Promise(resolve => { finish = resolve; });
    this.live.set(id, { controller, record, key, done, instance:null });
    try {
      if (!this.history.append(record)) throw Error('history-unwritable');
      if (controller.signal.aborted) throw Error('Cancelled');
      this.host.configure(cfg);
      const state = await this.host.ready(controller.signal);
      if (this.disposed || controller.signal.aborted) throw Error('Cancelled');
      if (!state.instance) throw Error('Unverified host instance');
      if (!this.mark(id,{hostInstance:state.instance})) throw Error('history-unwritable');
      this.live.get(id).instance = state.instance;
      if (!this.epoch.helperInstance) this.epoch.helperInstance = state.instance;
      const decision = triggerDecision(cfg, state, options);
      if (!decision.ok) {
        this.queueMark(id, { deliveryState: 'suppressed', suppressed: decision.reason });
        return { ok: false, id, status: 'suppressed', reason: decision.reason };
      }
      const audible = cfg.sound.enabled && cfg.sound.scheme !== 'none' && (!cfg.sound.onlyOnFailure || meta.failed)
        && !(cfg.sound.quietWhenFocused && state.foreground)
        && !quietForSound(cfg, state);
      const last = this.lastSound.get(meta.severity);
      if (audible && (!last || at - last.at >= 2000)) {
        if (cfg.sound.scheme === 'wood' || cfg.sound.scheme === 'semantic') message.soundFile = (cfg.sound.scheme === 'wood' ? this.sounds.wood : this.sounds)?.[meta.severity] || '';
        else message.systemSound = meta.severity;
        soundReservation = { at, id }; this.lastSound.set(meta.severity, soundReservation);
      }
      Object.assign(message, { triggerMode: cfg.trigger.mode, isTest: options.force ? 1 : 0,
        respectQuiet: cfg.sound.quietWhenDoNotDisturb ? 1 : 0, quietWhenFocused: cfg.sound.quietWhenFocused ? 1 : 0 });
      const receipt = await this.host.show(message, {signal:controller.signal,expectedInstance:state.instance,
        onEnqueued:queued => {
          if (queued?.id === id && queued.instance === state.instance && Number.isSafeInteger(queued.at) && queued.at > 0)
            this.queueMark(id,{deliveryState:'queued',enqueuedAt:queued.at});
        }});
      if (receipt?.suppressed) {
        this.queueMark(id, { deliveryState: 'suppressed', suppressed: receipt.reason }, receipt);
        return { ok: false, id, status: 'suppressed', reason: receipt.reason };
      }
      if (!receipt?.shown || receipt.id !== id || !Number.isSafeInteger(receipt.shownAt) || receipt.shownAt <= 0
        || (state.instance && receipt.instance !== state.instance)) throw Error('Invalid native paint receipt');
      delivered = true;
      const committed = this.queueMark(id,{shownAt:receipt.shownAt,hostInstance:receipt.instance},receipt,'paint');
      if (this.disposed || controller.signal.aborted) {
        this.host.control({type:'dismiss',id},{expectedInstance:state.instance});
        return { ok: false, id, status: 'disposed', shown: true, historyPending: !committed };
      }
      this.report('native-shown', { id, kind, latencyMs: receipt.shownAt - at });
      return { ok: true, id, status: 'shown', shownAt: receipt.shownAt, historyPending: !committed };
    } catch (e) {
      const cancelled = this.disposed || controller.signal.aborted;
      const patch = cancelled ? {deliveryState:'disposed',closeReason:'cancelled'}
        : { deliveryState: 'failed', failedAt: this.clock(), failureReason: errorText(e) };
      if (this.history.lookup(id).status !== 'absent') this.queueMark(id,patch,e?.receipt);
      this.report(cancelled ? 'cancelled' : 'native-failed', { id, error: errorText(e) });
      return { ok: false, id, status: cancelled ? 'disposed' : 'failed', reason: cancelled ? 'cancelled' : errorText(e) };
    } finally {
      if (!delivered && reservation && this.dedupe.get(identity) === reservation) this.dedupe.delete(identity);
      if (!delivered && soundReservation && this.lastSound.get(meta.severity) === soundReservation) this.lastSound.delete(meta.severity);
      this.live.delete(id); options.signal?.removeEventListener('abort', abort); finish();
    }
  }
  /** Refuse an action without executing it, but let the native card unlock and retry. */
  refuseAction(event, action, reason) {
    if (this.actionJournal && /^[a-f0-9]{32}$/.test(event.attemptId||'')) {
      try { const key=this.actionJournal.keyFor(event); if (this.actionJournal.read(key)) this.actionJournal.markUnknown(key,reason); } catch {}
    }
    try {
      const deadline = Number(event.deadline);
      if (Number.isSafeInteger(deadline) && deadline > this.clock() && event.instance
        && /^[a-f0-9]{32}$/.test(event.attemptId || '') && typeof this.host.control === 'function') {
        this.host.control({ type:'action-result', id:event.id, attemptId:event.attemptId, action, ok:0, stage:'', reason },
          { expectedInstance:event.instance, deadline });
      }
    } catch (e) { this.report('action-refusal-write-failed', { id:event.id, error: errorText(e) }); }
    this.host.ackEvent?.(event);
  }
  cancelTarget(targetId) {
    for (const [id, pending] of this.live) if (targeted(pending.record, targetId)) {
      pending.controller.abort();
      if (pending.instance) this.host.control({type:'dismiss',id},{expectedInstance:pending.instance});
    }
    for (const r of this.history.read()) if (targeted(r, targetId) && r.deliveryState === 'shown') {
      this.actions.cancelCard(r.id, r.hostInstance);
      if (!this.live.has(r.id)) this.host.control({ type: 'dismiss', id: r.id }, {expectedInstance:r.hostInstance});
    }
  }
  drain() {
    if (this.draining) return this.draining;
    this.draining = Promise.resolve().then(() => {
      for (const id of this.pendingMarks.keys()) this.flushMarks(id);
      if (this.host.recoverReceipt) {
        const pending = this.history.read().filter(row => row.hostInstance && !row.paintVerified && row.schemaVersion === 2
          && row.deliveryState !== 'suppressed' && !this.live.has(row.id) && !this.pendingMarks.has(row.id));
        if (pending.length) {
          this.receiptCursor = (this.receiptCursor ?? 0) % pending.length;
          for (let i = 0; i < Math.min(16, pending.length); i++) {
            const row = pending[(this.receiptCursor + i) % pending.length];
            const receipt = this.host.recoverReceipt(row);
            if (receipt) this.queueMark(row.id,{shownAt:receipt.shownAt,hostInstance:receipt.instance},receipt,'paint');
          }
          this.receiptCursor += 16;
        }
      }
      this.actions.tick();
      const blocked = new Set();
      for (const event of this.host.drainEvents()) {
        try {
          const lookup = this.history.lookup(event.id);
          if (lookup.status === 'error') continue;
          const row = lookup.record;
          if (!row) { this.host.ackEvent?.(event); continue; }
          if (row.hostInstance && event.instance !== row.hostInstance) { this.report('stale-event', { id: event.id, instance: event.instance }); this.host.ackEvent?.(event); continue; }
          if (blocked.has(row.id) || this.pendingMarks.has(row.id)) continue;
          if (!row.hostInstance || event.instance !== row.hostInstance) continue;
          let handled = false;
          const at = Number(event.ts), validTime = Number.isSafeInteger(at) && at > 0;
          if (event.type === 'shown') {
            // The live delivery owns the matching receipt until its waiter settles.
            // Draining this event first could unlink the receipt between polls.
            if (this.live.has(row.id)) { blocked.add(row.id); continue; }
            handled = !validTime || row.paintVerified || row.deliveryState === 'suppressed'
              || this.history.recordPaint(row.id,{shownAt:at,hostInstance:event.instance});
          } else if (event.type === 'closed') {
            this.actions.cancelCard(row.id,event.instance);
            handled = !validTime || row.closed || this.history.recordClose(row.id,{closedAt:at,hostInstance:event.instance,closeReason:event.closeReason || 'native-closed'});
          } else if (event.type === 'action-applied') {
            if (event.stage === 'app-woken' && event.action === 'open' && event.ok === '1' && validTime && row.shown
              && /^[a-f0-9]{32}$/.test(event.attemptId || '') && at < Number(event.deadline)) {
              handled = row.clickStage === 'app-woken' || this.mark(row.id,{clicked:true,clickedAt:at,clickStage:'app-woken'});
            } else handled = this.actions.applied(event);
          } else if (event.type === 'action-expired') {
            this.actions.expired(event); handled = true;
          }
          else if (event.type === 'opened') handled = !validTime || row.schemaVersion === 2 || !row.shown || this.mark(event.id,{clicked:true,clickedAt:at});
          else if (event.type === 'failed') handled = row.deliveryState === 'failed'
            || this.mark(event.id, { deliveryState: 'failed', failedAt: validTime ? at : this.clock(), failureReason: event.error || event.reason || 'native-failed' });
          else if (event.type === 'open-failed') { this.report('open-failed', { id: event.id }); handled = true; }
          else if (event.type === 'mute-request' || event.type === 'open-request') {
            const action = event.type === 'open-request' ? 'open' : 'mute';
            const clickedAt = Number(event.ts);
            const foreignInstance = this.epoch.helperInstance !== null && event.instance !== this.epoch.helperInstance;
            // A click recorded before this runtime started belongs to a previous generation.
            // Executing it could repeat an already-applied side effect, so it is refused and
            // the card is told to retry (a retry produces a fresh attemptId and timestamp).
            const preRuntime = !(Number.isSafeInteger(clickedAt) && clickedAt >= this.epoch.startedAt);
            const sessionMismatch = !row.sessionId || row.sessionId !== event.sessionId;
            if (!this.disposed && !foreignInstance && !preRuntime && !sessionMismatch) {
              const accepted = this.actions.begin(event,row);
              if (accepted) continue;
              // ActionAttempts acknowledges invalid/replayed inputs itself. Do not leave
              // the same event blocked forever when business admission was refused.
              continue;
            }
            const reason = foreignInstance ? 'foreign-instance' : preRuntime ? 'stale-attempt' : 'card-mismatch';
            this.report('stale-action', { id: event.id, action, instance: event.instance, attemptId: event.attemptId, reason });
            this.refuseAction(event, action, reason);
            continue;
          }
          if (handled) {
            if (event.type === 'shown' && this.host.ackReceipt && !this.host.ackReceipt({ id: event.id, instance: event.instance })) { blocked.add(row.id); continue; }
            this.host.ackEvent?.(event);
          } else blocked.add(row.id);
        } catch (e) { blocked.add(event.id); this.report('receipt-process-failed', { id: event.id, error: errorText(e) }); }
      }
    }).finally(() => { this.draining = null; });
    return this.draining;
  }
  async testSound(kind, { signal } = {}) {
    if (this.disposed) return { ok: false, status: 'disposed' };
    const id = randomUUID();
    try {
      const cfg = this.config(), meta = KIND_META[kind];
      if (!meta) throw Error('Unsupported notification kind');
      if (cfg.sound.scheme === 'none') return { ok: false, id, status: 'suppressed', reason: 'sound-none' };
      this.host.configure(cfg);
      const result = await this.host.audition({ id, ...(cfg.sound.scheme === 'system'
        ? { systemSound: meta.severity } : { soundFile: (cfg.sound.scheme === 'wood' ? this.sounds.wood : this.sounds)?.[meta.severity] || '' }) }, { signal });
      if (!result?.played || result.id !== id || !Number.isSafeInteger(result.playedAt) || result.playedAt <= 0) throw Error('Invalid native sound receipt');
      return { ok: true, id, status: 'played', played: true, playedAt: result.playedAt };
    } catch (e) { return { ok: false, id, status: signal?.aborted || this.disposed ? 'disposed' : 'failed', reason: errorText(e) }; }
  }
  status() {
    const s = this.host.readState();
    return { available: !this.disposed, hostReady: !!s, windowMode: s?.windowMode || 'unknown', traySupported: s?.trayKnown === true,
      navigation: (this.host.canNavigate ? this.host.canNavigate() : this.host.navigationSupported === true) ? 'session-request' : 'restore-window-only', soundOnly: typeof this.host.audition === 'function',
      live: this.live.size, pendingHistory: this.pendingMarks.size };
  }
  dispose() {
    if (this.disposal) return this.disposal;
    this.disposed = true;
    const live = [...this.live.values()];
    // Do not retire action workers first: a native acknowledgement that was already applied
    // must still be able to record its fact. New work is refused by this.disposed above.
    for (const [id,pending] of this.live) {
      pending.controller.abort();
      if (pending.instance) this.host.control({type:'dismiss',id},{expectedInstance:pending.instance});
    }
    this.disposal = Promise.resolve().then(async () => {
      const shutdown = Promise.resolve(this.host.dispose());
      const tasks = Promise.all(live.map(item => item.done));
      let error;
      try { await Promise.all([shutdown, tasks]); } catch (e) { error = e; }
      const deadline = Date.now() + this.shutdownTimeoutMs;
      do {
        await this.drain();
        const shownPending = this.history.read().some(r => r.deliveryState === 'shown' && (!this.host.lastState || r.hostInstance === this.host.lastState.instance));
        if (!this.pendingMarks.size && !this.actions.workers.size && !shownPending) break;
        await new Promise(resolve => setTimeout(resolve, 25));
      } while (Date.now() < deadline);
      // Retire what remains, then report the attempts whose native outcome stayed unknown.
      this.actions.dispose();
      this.unknownActions = this.actions.finalize();
      if (this.unknownActions.length) this.report('action-outcome-unknown', { count: this.unknownActions.length });
      if (error) throw error;
      if (this.pendingMarks.size) throw Error('Notification history updates remain pending after shutdown');
      if (this.history.read().some(r => r.deliveryState === 'shown' && (!this.host.lastState || r.hostInstance === this.host.lastState.instance))) throw Error('Native close receipts remain missing after shutdown');
      return { disposed: true, unknownActions: this.unknownActions };
    });
    // Callers can await the same promise; ignored disposal cannot produce an unhandled rejection.
    this.disposal.catch(e => this.report('engine-shutdown-failed', { error: errorText(e) }));
    return this.disposal;
  }
}
