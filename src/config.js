/** Pure, detached configuration normalization. No filesystem or runtime effects. */
export const CONFIG_VERSION = 2;
export const DURATION_MIN = 3000;
export const DURATION_MAX = 120000;
export const WIDTH_MIN = 280;
export const WIDTH_MAX = 560;
export const TRIGGER_MODES = Object.freeze(["background", "tray-only", "always"]);
export const POSITIONS = Object.freeze(["bottom-right", "bottom-left", "top-right", "top-left"]);

function freezeDeep(value) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

export const DEFAULT_CONFIG = freezeDeep({
  configVersion: CONFIG_VERSION,
  enabled: true,
  trigger: { mode: "always" },
  events: {
    chatCompleted: true, chatFailed: true, taskCompleted: false,
    taskFailed: false, confirmationRequired: true
  },
  appearance: {
    width: 380, theme: "auto", position: "bottom-right", opacity: 0.97,
    borderless: true, followTheme: true
  },
  behavior: {
    durationMs: { success: 8000, failure: 25000, confirm: 0 },
    pauseOnHover: true, clickToOpen: true, showSuggestion: true,
    dedupeMs: 3000, idleMinutes: 10, stackLimit: 3
  },
  sound: {
    enabled: true, scheme: "wood", onlyOnFailure: false,
    quietWhenFocused: true, quietWhenDoNotDisturb: true
  },
  filters: { mutedSessionIds: [], mutedWorkspaces: [], ignoreKeywords: [] },
  // residentHost controls prewarming; delivery still needs a host when false.
  advanced: { logLevel: "info", historyLimit: 200, residentHost: true }
});

export const PRESETS = freezeDeep({
  quiet: {
    label: "安静",
    trigger: { mode: "background" },
    events: { chatCompleted: false, chatFailed: true, taskCompleted: false, taskFailed: true, confirmationRequired: true },
    appearance: { width: 340, theme: "auto" },
    behavior: { durationMs: { success: 5000, failure: 20000, confirm: 0 }, pauseOnHover: true, clickToOpen: true, showSuggestion: true, dedupeMs: 5000, idleMinutes: 10 },
    sound: { enabled: false, scheme: "semantic", onlyOnFailure: true, quietWhenFocused: true, quietWhenDoNotDisturb: true },
    advanced: { logLevel: "info", historyLimit: 200, residentHost: true }
  },
  standard: {
    label: "标准",
    trigger: { mode: "always" },
    events: { chatCompleted: true, chatFailed: true, taskCompleted: true, taskFailed: true, confirmationRequired: true },
    appearance: { width: 380, theme: "auto" },
    behavior: { durationMs: { success: 8000, failure: 25000, confirm: 0 }, pauseOnHover: true, clickToOpen: true, showSuggestion: true, dedupeMs: 3000, idleMinutes: 10 },
    sound: { enabled: true, scheme: "semantic", onlyOnFailure: false, quietWhenFocused: true, quietWhenDoNotDisturb: true },
    advanced: { logLevel: "info", historyLimit: 200, residentHost: true }
  },
  talkative: {
    label: "话痨",
    trigger: { mode: "always" },
    events: { chatCompleted: true, chatFailed: true, taskCompleted: true, taskFailed: true, confirmationRequired: true },
    appearance: { width: 420, theme: "auto" },
    behavior: { durationMs: { success: 15000, failure: 40000, confirm: 0 }, pauseOnHover: true, clickToOpen: true, showSuggestion: true, dedupeMs: 1000, idleMinutes: 10 },
    sound: { enabled: true, scheme: "semantic", onlyOnFailure: false, quietWhenFocused: false, quietWhenDoNotDisturb: true },
    advanced: { logLevel: "info", historyLimit: 200, residentHost: true }
  }
});

const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);
function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Copy JSON-like values, never retain a caller/default reference or unsafe key. */
function cloneData(value, ancestors = new Set(), depth = 0) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if ((!isPlainObject(value) && !Array.isArray(value)) || depth > 64 || ancestors.has(value)) return undefined;
  ancestors.add(value);
  let out;
  if (Array.isArray(value)) {
    out = value.map((item) => cloneData(item, ancestors, depth + 1) ?? null);
  } else {
    out = {};
    for (const key of Object.keys(value)) {
      if (UNSAFE_KEYS.has(key)) continue;
      const copied = cloneData(value[key], ancestors, depth + 1);
      if (copied !== undefined) out[key] = copied;
    }
  }
  ancestors.delete(value);
  return out;
}

/** Merge only supplied keys; even untouched subtrees and replacement arrays are detached. */
export function deepMerge(target, source) {
  const out = cloneData(target);
  if (!isPlainObject(source)) return out;
  const result = isPlainObject(out) ? out : {};
  const input = cloneData(source) || {};
  for (const [key, value] of Object.entries(input)) {
    result[key] = isPlainObject(value) && isPlainObject(result[key])
      ? deepMerge(result[key], value) : cloneData(value);
  }
  return result;
}

function numberValue(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return NaN;
}
function clampNumber(value, min, max, fallback, integer = false) {
  const n = numberValue(value);
  if (!Number.isFinite(n)) return fallback;
  const bounded = Math.min(Math.max(n, min), max);
  return integer ? Math.trunc(bounded) : bounded;
}
function clampDuration(value, fallback) {
  const n = numberValue(value);
  if (!Number.isFinite(n)) return fallback;
  return n === 0 ? 0 : clampNumber(n, DURATION_MIN, DURATION_MAX, fallback, true);
}
function bool(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}
function enumValue(value, values, fallback) {
  return values.includes(value) ? value : fallback;
}
function object(value) { return isPlainObject(value) ? value : {}; }
function toStringArray(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item) => typeof item === "string")
    .map((item) => item.trim()).filter(Boolean))];
}

/** v1 chatTurn governs chat only; completed/failed govern tasks only. */
export function migrate(raw) {
  const out = cloneData(raw);
  if (!isPlainObject(out)) return out;
  const version = numberValue(out.configVersion ?? 1);
  if (version >= CONFIG_VERSION) return out;
  const timeout = numberValue(out.timeoutMs);
  const dedupe = numberValue(out.dedupeMs);
  if (Number.isFinite(timeout) || Number.isFinite(dedupe)) {
    const behavior = object(out.behavior);
    if (Number.isFinite(timeout)) {
      const duration = object(behavior.durationMs);
      // Preserve the old timeout for every unspecified outcome, never halve success.
      for (const key of ["success", "failure", "confirm"]) {
        if (duration[key] === undefined) duration[key] = timeout;
      }
      behavior.durationMs = duration;
    }
    if (Number.isFinite(dedupe) && behavior.dedupeMs === undefined) behavior.dedupeMs = dedupe;
    out.behavior = behavior;
  }
  delete out.timeoutMs;
  delete out.dedupeMs;
  if (typeof out.sound === "boolean") out.sound = { enabled: out.sound };
  if (Array.isArray(out.mutedSessionIds)) {
    const filters = object(out.filters);
    if (filters.mutedSessionIds === undefined) filters.mutedSessionIds = toStringArray(out.mutedSessionIds);
    out.filters = filters;
  }
  delete out.mutedSessionIds;
  if (isPlainObject(out.events)) {
    const e = out.events;
    const mappings = { taskCompleted: "completed", taskFailed: "failed", chatCompleted: "chatTurn", chatFailed: "chatTurn" };
    for (const [key, legacy] of Object.entries(mappings)) {
      if (e[key] === undefined && typeof e[legacy] === "boolean") e[key] = e[legacy];
    }
    delete e.completed;
    delete e.failed;
    delete e.chatTurn;
  }
  out.configVersion = CONFIG_VERSION;
  return out;
}

/** Normalize malformed groups while preserving safe unknown fields at every depth. */
export function normalize(raw) {
  const cfg = deepMerge(DEFAULT_CONFIG, object(migrate(raw)));
  for (const group of ["trigger", "events", "appearance", "behavior", "sound", "filters", "advanced"]) {
    cfg[group] = deepMerge(DEFAULT_CONFIG[group], object(cfg[group]));
  }
  cfg.behavior.durationMs = deepMerge(DEFAULT_CONFIG.behavior.durationMs, object(cfg.behavior.durationMs));
  cfg.configVersion = CONFIG_VERSION;
  cfg.enabled = bool(cfg.enabled, true);
  cfg.trigger.mode = enumValue(cfg.trigger.mode, TRIGGER_MODES, "always");
  for (const key of Object.keys(DEFAULT_CONFIG.events)) cfg.events[key] = bool(cfg.events[key], true);
  const a = cfg.appearance;
  a.width = clampNumber(a.width, WIDTH_MIN, WIDTH_MAX, 380, true);
  a.theme = enumValue(a.theme, ["auto", "dark", "light"], "auto");
  a.position = enumValue(a.position, POSITIONS, "bottom-right");
  a.opacity = clampNumber(a.opacity, 0.8, 1, 0.97);
  a.borderless = bool(a.borderless, true);
  a.followTheme = bool(a.followTheme, true);
  const b = cfg.behavior;
  b.stackLimit = clampNumber(b.stackLimit, 1, 5, 3, true);
  for (const key of ["success", "failure", "confirm"]) {
    b.durationMs[key] = clampDuration(b.durationMs[key], DEFAULT_CONFIG.behavior.durationMs[key]);
  }
  for (const key of ["pauseOnHover", "clickToOpen", "showSuggestion"]) b[key] = bool(b[key], true);
  b.dedupeMs = clampNumber(b.dedupeMs, 0, 60000, 3000, true);
  b.idleMinutes = clampNumber(b.idleMinutes, 1, 240, 10, true);
  const s = cfg.sound;
  s.enabled = bool(s.enabled, true);
  s.scheme = enumValue(s.scheme, ["wood", "semantic", "system", "none"], "wood");
  s.onlyOnFailure = bool(s.onlyOnFailure, false);
  s.quietWhenFocused = bool(s.quietWhenFocused, true);
  s.quietWhenDoNotDisturb = bool(s.quietWhenDoNotDisturb, true);
  for (const key of Object.keys(DEFAULT_CONFIG.filters)) cfg.filters[key] = toStringArray(cfg.filters[key]);
  cfg.advanced.logLevel = enumValue(cfg.advanced.logLevel, ["off", "info", "debug"], "info");
  cfg.advanced.historyLimit = clampNumber(cfg.advanced.historyLimit, 20, 2000, 200, true);
  cfg.advanced.residentHost = bool(cfg.advanced.residentHost, true);
  return cfg;
}

export function applyPreset(name, base) {
  const preset = Object.hasOwn(PRESETS, name) ? PRESETS[name] : undefined;
  if (!preset) return normalize(base);
  const { label, ...rest } = preset;
  return normalize(deepMerge(normalize(base), rest));
}
export function loadConfig(overrides) { return normalize(overrides); }

/** Keep the active notifier and its pending Mute result attached during a Mute write. */
export function createMuteConfigSchema(Schema) {
  return Schema.object({
    filters: Schema.object({ mutedSessionIds: Schema.any().volatile() }).default({}).loose(),
  }).default({}).loose();
}

/** Resolve the live reference on every read before applying the existing normalization. */
export function readMuteConfig(config) {
  const muted = config?.filters?.mutedSessionIds;
  if (typeof muted?.get !== 'function') return config;
  return { ...config, filters: { ...config.filters, mutedSessionIds: muted.get() } };
}

/** The browser receives only the plugin's documented preferences. */
export function projectConfig(raw) {
  const config = normalize(raw);
  function project(shape, value) {
    return Object.fromEntries(Object.entries(shape).map(([key, example]) => [key,
      isPlainObject(example) ? project(example, value[key]) : value[key],
    ]));
  }
  return project(DEFAULT_CONFIG, config);
}
