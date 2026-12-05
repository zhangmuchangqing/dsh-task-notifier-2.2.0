/** Owner-only settings operations on DSH's existing authenticated /api carrier.
 * Requires ctx.connection (dsh-client-connection). Never creates a listener.
 * Authentication, Host/Origin admission and owner Peer checks remain with DSH.
 */
import { projectConfig } from './config.js';
import { isConfigField, isConfigRevision, parseConfigPatch } from './config-store.js';

export const SETTINGS_API_PREFIX = '/api/task-notifier';
export const SETTINGS_BODY_LIMIT = 8192;
export const SETTINGS_KINDS = Object.freeze(['chat.completed', 'chat.failed', 'task.confirmationRequired']);
const ALL_KINDS = new Set(SETTINGS_KINDS);
const STATES = new Set(['created', 'queued', 'shown', 'suppressed', 'failed', 'disposed']);
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
class RequestError extends Error {
  constructor(code, status, fields) {
    super(code);
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

const CONFIG_ERRORS = new Map([
  ['invalid-input', 400], ['upgrade-required', 409], ['conflict', 409], ['stale-entry', 409],
  ['readonly', 409], ['commit-unknown', 409], ['retryable', 503],
]);

/** Text-only output; never forward arbitrary callbacks, errors, settings, or native handles. */
export function publicText(value, max = 256) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/(?:[A-Za-z]:[\\/]|\\\\)[^\s\n"'<>]*/g, '[path]')
    .replace(/(?<![:/\w])\/(?:[^/\s"'<>]+\/)+[^\s"'<>]*/g, '[path]')
    .replace(/\b(?:(?:bearer|basic)\s+)[^\s,;]+/gi, '[credential]')
    .replace(/\b(?:sk-[A-Za-z0-9_-]{8,}|[A-Za-z0-9_-]*(?:token|api[_-]?key|password|secret)["']?\s*[:=]\s*["']?[^\s,;"']+)/gi, '[credential]')
    .slice(0, max);
}
function id(value) {
  return typeof value === 'string' && /^[\w.:@-]{1,160}$/.test(value) ? value : '';
}
function time(value) { return Number.isSafeInteger(value) && value >= 0 ? value : undefined; }
function record(value) {
  if (!plain(value) || !id(value.id) || !ALL_KINDS.has(value.kind)) return null;
  return {
    id: id(value.id), kind: value.kind, sessionId: id(value.sessionId), ts: time(value.ts),
    title: publicText(value.title, 160), object: publicText(value.object, 160),
    detail: publicText(value.detail, 512), suggestion: publicText(value.suggestion),
    workspace: publicText(typeof value.workspace === 'string' ? value.workspace.split(/[\\/]/).filter(Boolean).at(-1) : '', 100),
    deliveryState: STATES.has(value.deliveryState) ? value.deliveryState : 'created',
    shown: value.shown === true, clicked: value.clicked === true, muted: value.muted === true,
    closed: value.closed === true, clickStage: ['app-woken','navigation-submitted'].includes(value.clickStage) ? value.clickStage : undefined,
    enqueuedAt: time(value.enqueuedAt), closeReason: publicText(value.closeReason,160), shownAt: time(value.shownAt), failedAt: time(value.failedAt), closedAt: time(value.closedAt),
    suppressed: publicText(value.suppressed, 160), failureReason: publicText(value.failureReason),
  };
}
/** Wire-safe diagnostic codes only: never paths, never free text. */
const diagCode = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/.test(value) ? value : undefined;
/**
 * Runtime diagnostics are operational facts, not credentials. Absolute paths
 * (install roots, active helper path) are dropped; only bounded status codes, the
 * opaque runtime generation and counters survive. Additive for old consumers.
 */
function projectDiagnostics(value) {
  if (!plain(value)) return undefined;
  const helperSource = plain(value.helper) ? value.helper : {};
  const helper = {
    status: diagCode(helperSource.status),
    helperVersion: diagCode(helperSource.helperVersion),
    protocolVersion: Number.isSafeInteger(helperSource.protocolVersion) && helperSource.protocolVersion > 0 ? helperSource.protocolVersion : undefined,
    activeVersion: plain(helperSource.active) ? diagCode(helperSource.active.helperVersion) : undefined,
  };
  const out = {
    logFault: diagCode(value.logFault),
    lifecycle: diagCode(value.lifecycle),
    generation: typeof value.generation === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.generation) ? value.generation : undefined,
    unknownActions: Number.isSafeInteger(value.unknownActions) && value.unknownActions >= 0 ? value.unknownActions : undefined,
  };
  if (Object.values(helper).some(field => field !== undefined)) out.helper = helper;
  return Object.values(out).some(field => field !== undefined) ? out : undefined;
}
function project(action, value) {
  if (action === 'history') {
    const source = Array.isArray(value) ? value : value?.items;
    if (!Array.isArray(source)) throw new RequestError('invalid-result', 502);
    return { items: source.slice(-200).map(record).filter(Boolean) };
  }
  if (!plain(value)) throw new RequestError('invalid-result', 502);
  if (action === 'status') return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : undefined,
    hostReady: typeof value.hostReady === 'boolean' ? value.hostReady : undefined,
    platform: ['win32', 'darwin', 'linux'].includes(value.platform) ? value.platform : 'unknown',
    focusState: ['focused', 'background', 'unknown'].includes(value.focusState) ? value.focusState : 'unknown',
    trayState: ['tray', 'visible', 'unknown'].includes(value.trayState) ? value.trayState : 'unknown',
    // UI deliberately keeps tray-only disabled until a supported contract is separately verified.
    soundAvailable: typeof value.soundAvailable === 'boolean' ? value.soundAvailable : undefined,
    diagnostics: projectDiagnostics(value.diagnostics),
    message: publicText(value.message),
  };
  if (action === 'clear') {
    if (value.cleared !== true) throw new RequestError('operation-refused', 409);
    return { cleared: true };
  }
  if (action === 'config') {
    if (!plain(value.config)) throw new RequestError('invalid-result', 502);
    return {
      config: projectConfig(value.config),
      revision: isConfigRevision(value.revision) ? value.revision : null,
      writable: value.writable === true && isConfigRevision(value.revision),
    };
  }
  if (!id(value.id) && !STATES.has(value.deliveryState) && typeof value.played !== 'boolean' && value.shown !== true) {
    throw new RequestError('invalid-result', 502);
  }
  return {
    id: id(value.id), deliveryState: STATES.has(value.deliveryState) ? value.deliveryState : undefined,
    shown: value.shown === true, played: value.played === true,
    message: publicText(value.message), reason: publicText(value.reason),
  };
}
async function jsonBody(request, signal, limit = SETTINGS_BODY_LIMIT) {
  if ((request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError('json-required', 415);
  }
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) throw new RequestError('body-too-large', 413);
  if (!request.body) throw new RequestError('invalid-json', 400);
  const reader = request.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new RequestError('body-too-large', 413); }
      chunks.push(value);
    }
  } finally { signal.removeEventListener('abort', cancel); reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let body;
  try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new RequestError('invalid-json', 400); }
  if (!plain(body)) throw new RequestError('invalid-input', 400);
  return body;
}
function exactKeys(body, keys) {
  if (Object.keys(body).some(key => !keys.includes(key))) throw new RequestError('invalid-input', 400);
}
function response(value, status = 200) {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
}

/**
 * Register routes; callbacks are real Host operations, never success stand-ins.
 * getStatus({signal}) -> status DTO; getHistory({signal,limit:200}) -> array | {items}.
 * clearHistory({signal}) -> {cleared:true} (or true).
 * testNotification({kind,soundOnly,signal}), replayNotification({id,signal}) -> result DTO.
 * All callbacks may instead return {ok:true,value} or {ok:false,error}; undefined refuses.
 * The callback owns delivery facts; accepted/queued is not a display receipt.
 */
export function registerSettingsBridge(ctx, callbacks = {}) {
  const owner = new AbortController();
  let busy = false;
  const definitions = [
    ['status', 'GET', 'getStatus'], ['history', 'GET', 'getHistory'],
    ['clear', 'POST', 'clearHistory'], ['test', 'POST', 'testNotification'], ['replay', 'POST', 'replayNotification'],
    ['config', 'GET', 'getConfig', 65536], ['config', 'POST', 'saveConfig', 65536],
  ];
  const disposers = [];
  try {
    for (const [action, method, callback, bodyLimit] of definitions) {
      const limit = bodyLimit || SETTINGS_BODY_LIMIT;
      disposers.push(ctx.connection.fetch.register({
        // Streaming means the shared bridge does not pre-buffer a large POST before our own limit check.
        path: `${SETTINGS_API_PREFIX}/${callback === 'saveConfig' ? 'config-save' : action}`, methods: [method], requestBody: method === 'POST' ? 'streaming' : 'buffered',
        fetch: async request => {
          let acquired = false;
          let configWriteStarted = false;
          const timer = new AbortController();
          const handle = setTimeout(() => timer.abort(), 10000);
          const signal = AbortSignal.any([request.signal, owner.signal, timer.signal]);
          try {
            if (request.method !== method) throw new RequestError('method-not-allowed', 405);
            if (new URL(request.url).search) throw new RequestError('invalid-input', 400);
            signal.throwIfAborted();
            let input = { signal };
            if (method === 'POST') {
              const body = await jsonBody(request, signal, limit);
              if (action === 'clear') {
                exactKeys(body, ['confirm']);
                if (body.confirm !== true) throw new RequestError('confirmation-required', 400);
              } else if (action === 'test') {
                exactKeys(body, ['kind', 'soundOnly']);
                if (!SETTINGS_KINDS.includes(body.kind) || typeof body.soundOnly !== 'boolean') throw new RequestError('invalid-input', 400);
                input = { ...input, kind: body.kind, soundOnly: body.soundOnly };
              } else if (action === 'config') {
                if (Object.hasOwn(body, 'config') || Object.hasOwn(body, 'expectedRevision')) throw new RequestError('upgrade-required', 409);
                exactKeys(body, ['revision', 'ops']);
                const patch = parseConfigPatch(body);
                if (!patch) throw new RequestError('invalid-input', 400);
                input = { ...input, ...patch };
              } else {
                exactKeys(body, ['id']);
                if (!id(body.id)) throw new RequestError('invalid-input', 400);
                input = { ...input, id: body.id };
              }
              if (busy) throw new RequestError('busy', 409);
              busy = true;
              acquired = true;
            } else if (request.body !== null) throw new RequestError('invalid-input', 400);
            if (typeof callbacks[callback] !== 'function') throw new RequestError('unavailable', 503);
            if (action === 'history') input.limit = 200;
            const work = Promise.resolve().then(() => {
              signal.throwIfAborted();
              if (callback === 'saveConfig') configWriteStarted = true;
              return callbacks[callback](input);
            });
            // Cancellation returns promptly, but an ignored cancellation never releases the
            // mutation gate early: a retry must not overlap an unfinished native side effect.
            if (acquired) {
              acquired = false;
              void work.then(() => { busy = false; }, () => { busy = false; });
            }
            let stop;
            const cancelled = new Promise((_, reject) => {
              stop = () => reject(new RequestError('cancelled', 408));
              if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
            });
            let value;
            try { value = await Promise.race([work, cancelled]); }
            finally { signal.removeEventListener('abort', stop); }
            signal.throwIfAborted();
            if (value?.ok === false) {
              const detail = value.error;
              if (action === 'config' && CONFIG_ERRORS.has(detail?.code)) {
                const fields = Array.isArray(detail.fields) ? [...new Set(detail.fields.filter(isConfigField))].slice(0, 40) : [];
                throw new RequestError(detail.code, CONFIG_ERRORS.get(detail.code), fields);
              }
              const code = ['unavailable', 'busy', 'cancelled'].includes(detail?.code) ? detail.code : 'operation-refused';
              throw new RequestError(code, code === 'unavailable' ? 503 : code === 'cancelled' ? 408 : 409);
            }
            if (value === undefined || value === null || value === false) throw new RequestError('operation-refused', 409);
            if (value?.ok === true) value = value.value;
            if (action === 'clear' && value === true) value = { cleared: true };
            return response({ ok: true, value: project(action, value) });
          } catch (error) {
            // Do not serialize callback exceptions: they can contain credentials or absolute paths.
            const code = signal.aborted ? (configWriteStarted ? 'commit-unknown' : 'cancelled') : error instanceof RequestError ? error.code : 'operation-failed';
            const status = signal.aborted ? (configWriteStarted ? 409 : 408) : error instanceof RequestError ? error.status : 500;
            const fields = !signal.aborted && error instanceof RequestError ? error.fields : undefined;
            return response({ ok: false, error: { code, message: code, ...(fields?.length ? { fields } : {}) } }, status);
          } finally {
            clearTimeout(handle);
            if (acquired) busy = false;
          }
        },
      }));
    }
  } catch (error) {
    owner.abort();
    for (const dispose of disposers) void dispose();
    throw error;
  }
  const dispose = async () => { owner.abort(); await Promise.all(disposers.map(off => off())); };
  // Route registrations themselves are caller-fiber effects; this additionally aborts active callbacks.
  ctx.effect(() => () => { owner.abort(); });
  return dispose;
}
