/** Adapter for the DSH Session feed; approval observation does not own the decision. */
import { extractError, oneLine, resolveObjectName } from './message.js';

export const TURN_END_MAP = Object.freeze({completed:'chat.completed', error:'chat.failed', 'max-tokens':'chat.failed', blocked:'chat.failed', interrupted:'chat.failed'});
export function isSubagent(session) {
  return session?.header?.origin === 'subagent' || (Number.isSafeInteger(session?.header?.delegationDepth) && session.header.delegationDepth > 0);
}
export function humanText(event) {
  if (event?.type !== 'user/message' || event.data?.source?.kind !== 'user') return '';
  const blocks = event.data.content;
  return Array.isArray(blocks) ? oneLine(blocks.filter(b => b?.type === 'text' && typeof b.text === 'string').map(b => b.text).join(' '),120) : '';
}

export class EventRouter {
  constructor({engine, getTitle = () => '', isSessionCurrent = () => true, log = () => {}, approvalGraceMs = 300, timers = globalThis} = {}) {
    Object.assign(this, {engine, getTitle, isSessionCurrent, log, approvalGraceMs, timers});
    this.firstText = new WeakMap();
    this.disposedSessions = new WeakSet();
    this.observed = new WeakMap();
    this.approvals = new Map();
    this.disposed = false;
  }
  payload(session) {
    let title = '';
    try { const snapshot = this.getTitle(session); title = typeof snapshot === 'string' ? snapshot : snapshot?.title || ''; } catch {}
    const cwd = session.header?.cwd || '', sessionId = session.id;
    return {sessionId, cwd, objectName: resolveObjectName({title, firstUserMessage: this.firstText.get(session), cwd, sessionId})};
  }
  endApproval(session, id, dismiss = true) {
    const group = this.approvals.get(session), entry = group?.get(id);
    if (!entry) return;
    group.delete(id);
    if (!group.size) this.approvals.delete(session);
    if (entry.timer !== null) this.timers.clearTimeout(entry.timer);
    entry.controller.abort();
    if (dismiss && entry.started) this.engine.cancelTarget(entry.target);
  }
  approveEvent(session, event) {
    const id = event.data?.id;
    if (isSubagent(session) || typeof id !== 'string' || !id || id.length > 160) return;
    let seen = this.observed.get(session);
    if (!seen) this.observed.set(session, seen = {seq: -1, settled: new Set()});
    if (Number.isSafeInteger(event.seq)) {
      if (event.seq <= seen.seq) return;
      seen.seq = event.seq;
    }
    if (event.type === 'approval/decided') {
      // Live DSH sequences reject replay. Keep a bounded fallback for unsequenced adapters.
      seen.settled.add(id);
      if (seen.settled.size > 512) seen.settled.delete(seen.settled.values().next().value);
      this.endApproval(session, id);
      return;
    }
    let group = this.approvals.get(session);
    if (seen.settled.has(id) || group?.has(id)) return;
    if (!group) this.approvals.set(session, group = new Map());
    const target = `${session.id}:approval:${id}`;
    const entry = {target, controller: new AbortController(), timer: null, started: false};
    const reason = [event.data.toolName && '工具：' + oneLine(event.data.toolName,80), oneLine(event.data.reason,160)].filter(Boolean).join(' · ');
    group.set(id, entry);
    entry.timer = this.timers.setTimeout(() => {
      if (this.disposed || this.disposedSessions.has(session) || group.get(id) !== entry || entry.controller.signal.aborted || entry.started) return;
      entry.timer = null;
      try {
        if (!this.isSessionCurrent(session)) { this.endApproval(session, id); return; }
        entry.started = true;
        void Promise.resolve(this.engine.deliver('task.confirmationRequired', {...this.payload(session), targetId:target, eventIdentity:id, reason}, {signal:entry.controller.signal}))
          .catch(error => this.log('approval-notify-error', {error:oneLine(error?.message,160)}));
      } catch (error) {
        this.endApproval(session, id);
        this.log('approval-notify-error', {error:oneLine(error?.message,160)});
      }
    }, this.approvalGraceMs);
    entry.timer?.unref?.();
  }
  async accept(session, event) {
    if (this.disposed || !session || typeof session.id !== 'string' || !session.id || this.disposedSessions.has(session) || !event) return;
    if (Number.isSafeInteger(session.firstLiveSeq) && Number.isSafeInteger(event.seq) && event.seq < session.firstLiveSeq) return;
    const text = humanText(event);
    if (text && !this.firstText.has(session)) this.firstText.set(session, text);
    if (event.type === 'approval/asked' || event.type === 'approval/decided') return this.approveEvent(session, event);
    if (event.type !== 'turn/end' || isSubagent(session)) return;
    const reason = event.data?.reason, kind = TURN_END_MAP[reason?.kind];
    if (!kind) return;
    const descriptions = {'max-tokens':'本轮达到输出上限，内容可能不完整。', interrupted:'上次运行被中断。', blocked:'本轮被阻塞，需要查看会话中的待处理事项。'};
    return this.engine.deliver(kind, {
      ...this.payload(session), targetId:session.id, eventIdentity:'turn:' + String(event.data.turn ?? event.seq ?? event.time ?? ''),
      error:reason.kind === 'error' ? extractError(reason) : '', reason:descriptions[reason.kind] || ''
    });
  }
  disposeSession(session) {
    if (!session || typeof session !== 'object' || this.disposedSessions.has(session)) return;
    this.disposedSessions.add(session);
    this.firstText.delete(session);
    this.observed.delete(session);
    for (const id of this.approvals.get(session)?.keys() ?? []) this.endApproval(session, id, false);
    if (typeof session.id === 'string' && session.id) this.engine.cancelTarget(session.id);
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const [session, group] of this.approvals) for (const id of group.keys()) this.endApproval(session, id);
  }
}
