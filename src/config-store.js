import { createHmac, randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { CONFIG_VERSION, DEFAULT_CONFIG, DURATION_MAX, DURATION_MIN, POSITIONS, TRIGGER_MODES, WIDTH_MAX, WIDTH_MIN, migrate, projectConfig } from './config.js';

const plain = value => value !== null && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const integer = (min, max) => value => Number.isInteger(value) && value >= min && value <= max;
const choice = values => value => values.includes(value);
const list = value => Array.isArray(value) && value.every(item => typeof item === 'string' && item !== '' && item === item.trim() && !/[\r\n]/.test(item)) && new Set(value).size === value.length;
const overrides = {
  'trigger.mode': choice(TRIGGER_MODES),
  'appearance.width': integer(WIDTH_MIN, WIDTH_MAX),
  'appearance.theme': choice(['auto', 'dark', 'light']),
  'appearance.position': choice(POSITIONS),
  'appearance.opacity': value => typeof value === 'number' && value >= 0.8 && value <= 1,
  'behavior.stackLimit': integer(1, 5),
  'behavior.dedupeMs': integer(0, 60000),
  'behavior.idleMinutes': integer(1, 240),
  'sound.scheme': choice(['wood', 'semantic', 'system', 'none']),
  'advanced.logLevel': choice(['off', 'info', 'debug']),
  'advanced.historyLimit': integer(20, 2000),
};
const duration = value => value === 0 || integer(DURATION_MIN, DURATION_MAX)(value);
const fields = new Map();
function registerFields(shape, prefix = []) {
  for (const [key, example] of Object.entries(shape)) {
    if (key === 'configVersion') continue;
    const path = [...prefix, key];
    const name = path.join('.');
    if (plain(example)) registerFields(example, path);
    else fields.set(name, overrides[name] ?? (Array.isArray(example) ? list : typeof example === 'boolean' ? value => typeof value === 'boolean' : duration));
  }
}
registerFields(DEFAULT_CONFIG);

export const isConfigRevision = value => typeof value === 'string' && /^v1\.[a-f0-9]{64}$/.test(value);
export const isConfigField = value => typeof value === 'string' && fields.has(value);
const at = (value, path) => path.reduce((node, key) => node && Object.hasOwn(node, key) ? node[key] : undefined, value);
const failure = (code, paths = []) => ({ ok: false, error: { code, ...(paths.length ? { fields: paths } : {}) } });
const success = value => ({ ok: true, value });
const expression = value => plain(value) && Object.hasOwn(value, '__jsExpr');

/** Validate wire input before it can reach the editor. Base is for conflict details, not authorization. */
export function parseConfigPatch(input) {
  if (!plain(input) || !isConfigRevision(input.revision) || !Array.isArray(input.ops) || input.ops.length < 1 || input.ops.length > fields.size) return null;
  const seen = new Set();
  const ops = [];
  for (const op of input.ops) {
    if (!plain(op) || Object.keys(op).length !== 3 || !['path', 'value', 'base'].every(key => Object.hasOwn(op, key)) ||
        !Array.isArray(op.path) || op.path.length < 1 || op.path.length > 3 || op.path.some(part => typeof part !== 'string' || !/^[a-zA-Z]+$/.test(part))) return null;
    const name = op.path.join('.');
    const validate = fields.get(name);
    if (seen.has(name) || !validate?.(op.value)) return null;
    const validBase = Array.isArray(op.value)
      ? Array.isArray(op.base) && op.base.every(item => typeof item === 'string')
      : validate(op.base);
    if (!validBase) return null;
    if (Array.isArray(op.value) && Buffer.byteLength(op.value.join('\n'), 'utf8') > 8192) return null;
    seen.add(name);
    ops.push({ path: [...op.path], value: structuredClone(op.value), base: structuredClone(op.base) });
  }
  return { revision: input.revision, ops };
}

// Use tagged containers so arrays, objects and undefined cannot collide. Sort object members for a content token.
function canonical(value, depth = 0) {
  if (depth > 64) throw Error('Configuration snapshot is too deeply nested');
  if (value === undefined) return ['undefined'];
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return value;
  if (Array.isArray(value)) return ['array', value.map(item => canonical(item, depth + 1))];
  if (plain(value)) return ['object', Object.keys(value).sort().map(key => [key, canonical(value[key], depth + 1)])];
  throw Error('Unsupported data in configuration snapshot');
}

// Cordis returns caller-scoped service proxies whose object identity can change on each lookup.
// The Loader entry is the stable scope for the lifetime of this editable row.
const entryKeys = new WeakMap();
function revisionOf(entry, raw, inherited) {
  if (!entryKeys.has(entry)) entryKeys.set(entry, randomBytes(32));
  const data = JSON.stringify(canonical([entry.options.id, raw, inherited]));
  return 'v1.' + createHmac('sha256', entryKeys.get(entry)).update(data).digest('hex');
}

// Work on a detached raw tree. Refuse paths whose parent or value carries an expression.
function patchLeaf(raw, path, value) {
  let node = raw;
  for (const key of path.slice(0, -1)) {
    if (expression(node)) return false;
    const child = Object.hasOwn(node, key) ? node[key] : undefined;
    if (child === undefined) node[key] = {};
    else if (node === raw && key === 'sound' && typeof child === 'boolean' && Number(raw.configVersion ?? 1) < CONFIG_VERSION) node[key] = { enabled: child };
    else if (!plain(child)) return false;
    node = node[key];
  }
  const leaf = path.at(-1);
  if (expression(node) || carriesExpression(at(node, [leaf]))) return false;
  node[leaf] = structuredClone(value);
  return true;
}

function carriesExpression(value) {
  return expression(value) || ((plain(value) || Array.isArray(value)) && Object.values(value).some(carriesExpression));
}

function safeLegacy(raw) {
  if (Number(raw.configVersion ?? 1) >= CONFIG_VERSION) return false;
  const legacyEvents = ['completed', 'failed', 'chatTurn'];
  if (!['timeoutMs', 'dedupeMs', 'mutedSessionIds'].some(key => Object.hasOwn(raw, key)) && typeof raw.sound !== 'boolean' &&
      !legacyEvents.some(key => Object.hasOwn(raw.events ?? {}, key))) return false;
  // Automatic migration must never replace unknown extension values or expressions in malformed groups.
  const preservable = (value, depth = 0) => depth <= 64 && (
    value === null || ['boolean', 'string'].includes(typeof value) || Number.isFinite(value) ||
    (Array.isArray(value) && value.every(child => preservable(child, depth + 1))) ||
    (plain(value) && Object.keys(value).every(key => !['__proto__', 'prototype', 'constructor', '__jsExpr'].includes(key) && preservable(value[key], depth + 1)))
  );
  if (!preservable(raw)) return false;
  const mapOrMissing = value => value === undefined || plain(value);
  return mapOrMissing(raw.behavior) && mapOrMissing(raw.behavior?.durationMs) && mapOrMissing(raw.filters) && mapOrMissing(raw.events);
}

class EditRefused extends Error {
  constructor(result) { super('Configuration change stopped before persistence'); this.result = result; }
}
const refuse = result => { throw new EditRefused(result); };

/** All plugin configuration writes enter ConfigEditor's verified row write path. */
export function createConfigStore({ getEntry, getEditor, readConfig }) {
  function resolve() {
    const editor = getEditor();
    const entry = getEntry();
    return editor?.edit && entry ? { editor, entry } : null;
  }

  function snapshot() {
    const config = projectConfig(readConfig());
    try {
      const target = resolve();
      if (target) {
        const { editor, entry } = target;
        const layer = editor.configuration?.().find(row => row.entry === entry);
        if (layer && plain(layer.inherited)) return { config, revision: revisionOf(entry, entry.options.config ?? {}, layer.inherited), writable: true };
      }
    } catch { /* A missing authoritative snapshot makes the editor read-only. */ }
    return { config, revision: null, writable: false };
  }

  async function edit(signal, change) {
    if (signal?.aborted) return failure('cancelled');
    const target = resolve();
    if (!target) return failure('unavailable');
    const { editor, entry } = target;
    let handedOff = false;
    try {
      await editor.edit(entry, (raw, inherited) => {
        if (signal?.aborted) refuse(failure('cancelled'));
        if (getEntry() !== entry) refuse(failure('stale-entry'));
        if (!plain(raw) || !plain(inherited)) refuse(failure('unavailable'));
        const next = change(raw, inherited, target);
        handedOff = true;
        return next;
      });
      if (signal?.aborted) return failure(handedOff ? 'commit-unknown' : 'cancelled');
      return handedOff ? success({ changed: true }) : failure('unavailable');
    } catch (error) {
      if (error instanceof EditRefused) return signal?.aborted && error.result.ok ? failure('cancelled') : error.result;
      if (error?.message === `Configuration for "${entry.options.id}" is overridden by a home patch or command-line overlay`) return failure('readonly');
      if (handedOff) return failure('commit-unknown');
      if (signal?.aborted) return failure('cancelled');
      if (['EAGAIN', 'EBUSY', 'ETIMEDOUT'].includes(error?.code)) return failure('retryable');
      if (['Configuration entry is no longer available', 'Configuration entry changed during reload'].includes(error?.message)) return failure('stale-entry');
      return failure('operation-refused');
    }
  }

  async function save(input) {
    const patch = parseConfigPatch(input);
    if (!patch) return failure('invalid-input');
    const result = await edit(input.signal, (raw, inherited, { entry }) => {
      let actual;
      try { actual = revisionOf(entry, raw, inherited); }
      catch { refuse(failure('unavailable')); }
      const current = projectConfig(raw);
      const conflicts = patch.ops.filter(op => !isDeepStrictEqual(at(current, op.path), op.base)).map(op => op.path.join('.'));
      if (actual !== patch.revision || conflicts.length) refuse(failure('conflict', conflicts));
      const next = structuredClone(raw);
      const blocked = patch.ops.filter(op => !patchLeaf(next, op.path, op.value)).map(op => op.path.join('.'));
      if (blocked.length) refuse(failure('readonly', blocked));
      if (isDeepStrictEqual(next, raw)) refuse(success({ changed: false }));
      return next;
    });
    if (!result.ok) return result;
    const observed = snapshot();
    if (!observed.writable || patch.ops.some(op => !isDeepStrictEqual(at(observed.config, op.path), op.value))) return failure('commit-unknown');
    return success(observed);
  }

  async function mute(sessionId, { signal, deadline } = {}) {
    if (typeof sessionId !== 'string' || !/^[\w.:@-]{1,160}$/.test(sessionId)) return failure('invalid-input');
    if (signal?.aborted) return failure('cancelled');
    if (deadline !== undefined && (!Number.isSafeInteger(deadline) || deadline <= Date.now())) return failure('cancelled');
    return edit(signal, raw => {
      // Check again after ConfigEditor has entered its serialized write lock. A timeout
      // before the lock prevents the effect; a timeout after handoff remains commit-unknown.
      if (signal?.aborted || deadline !== undefined && deadline <= Date.now()) refuse(failure('cancelled'));
      const path = ['filters', 'mutedSessionIds'];
      const current = at(projectConfig(raw), path);
      if (current.includes(sessionId)) refuse(success({ changed: false }));
      const rawList = at(raw, path) ?? (Number(raw.configVersion ?? 1) < CONFIG_VERSION ? raw.mutedSessionIds : undefined);
      if (rawList !== undefined && (!Array.isArray(rawList) || rawList.some(item => typeof item !== 'string'))) refuse(failure('readonly'));
      const next = structuredClone(raw);
      if (!patchLeaf(next, path, [...(rawList ?? []), sessionId])) refuse(failure('readonly'));
      return next;
    });
  }

  async function migrateLegacy({ signal } = {}) {
    return edit(signal, raw => safeLegacy(raw) ? migrate(raw) : refuse(success({ changed: false })));
  }

  return { snapshot, save, mute, migrateLegacy };
}
