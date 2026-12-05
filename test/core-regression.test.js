import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, statSync, readdirSync, openSync, closeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { normalize, migrate, deepMerge, applyPreset, DEFAULT_CONFIG, PRESETS } from "../src/config.js";
import { composeNotification, extractError, resolveObjectName, stripInternalCodes, suggestionFor, oneLine } from "../src/message.js";
import { History, normalizeRecord, HISTORY_MAX_BYTES } from "../src/history.js";
import { synthesize, ensureSoundFiles, SOUND_SIGNATURES, SAMPLE_RATE } from "../src/sound.js";

// These tests import only pure core modules. No hostlink/index/native/desktop entry point.
function isolated(t) {
  const dir = resolve(mkdtempSync(join(tmpdir(), "dsh-notifier-core-")));
  t.after(() => {
    assert.equal(dirname(dir), resolve(tmpdir()));
    assert.match(dir, /dsh-notifier-core-[^\\/]+$/);
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}
function record(id, extra = {}) {
  return { id, kind: "chat.completed", ts: 1000, object: "会话", deliveryState: "queued", ...extra };
}

test("configuration tolerates null, invalid groups and typed numeric edges", () => {
  for (const value of [undefined, null, false, 3, "bad", [], new Date()]) assert.equal(normalize(value).appearance.width, 380);
  for (const group of ["trigger", "events", "appearance", "behavior", "sound", "filters", "advanced"]) {
    for (const value of [null, 1, "bad", []]) assert.doesNotThrow(() => normalize({ [group]: value }));
  }
  assert.equal(normalize({ behavior: { durationMs: null } }).behavior.durationMs.success, 8000);
  assert.equal(normalize({ behavior: { durationMs: { success: null, failure: false, confirm: "" } } }).behavior.durationMs.success, 8000);
  assert.equal(normalize({ behavior: { durationMs: { success: 0 } } }).behavior.durationMs.success, 0);
  assert.equal(normalize({ appearance: { width: "450" } }).appearance.width, 450);
  assert.equal(normalize({ sound: { enabled: "false", onlyOnFailure: "true" } }).sound.onlyOnFailure, false);
});

test("v1 chat and task switches migrate independently for every boolean combination", () => {
  for (const chatTurn of [true, false]) for (const completed of [true, false]) for (const failed of [true, false]) {
    const cfg = normalize({ events: { chatTurn, completed, failed } });
    assert.equal(cfg.events.chatCompleted, chatTurn);
    assert.equal(cfg.events.chatFailed, chatTurn);
    assert.equal(cfg.events.taskCompleted, completed);
    assert.equal(cfg.events.taskFailed, failed);
  }
  const explicit = normalize({ events: { chatTurn: false, completed: false, chatCompleted: true, taskCompleted: true } });
  assert.equal(explicit.events.chatCompleted, true);
  assert.equal(explicit.events.taskCompleted, true);
  assert.equal(normalize({ events: { completed: false } }).events.chatCompleted, true);
});

test("legacy timeouts are not halved and explicit outcome durations win", () => {
  const raw = { timeoutMs: 30000, dedupeMs: 1500, sound: false, mutedSessionIds: ["s1"] };
  const cfg = normalize(raw);
  assert.deepEqual(cfg.behavior.durationMs, { success: 30000, failure: 30000, confirm: 30000 });
  assert.equal(cfg.behavior.dedupeMs, 1500);
  assert.equal(cfg.sound.enabled, false);
  assert.deepEqual(cfg.filters.mutedSessionIds, ["s1"]);
  assert.equal(raw.timeoutMs, 30000);
  assert.equal(cfg.timeoutMs, undefined);
  assert.equal(normalize({ timeoutMs: 0 }).behavior.durationMs.success, 0);
  const partial = normalize({ timeoutMs: 20000, behavior: { durationMs: { failure: 40000 } } });
  assert.deepEqual(partial.behavior.durationMs, { success: 20000, failure: 40000, confirm: 20000 });
});

test("defaults, presets, source and nested unknown fields never share mutable references", () => {
  const input = { appearance: { extra: { list: ["a"] } }, behavior: { durationMs: { custom: { x: 1 } } }, custom: { arr: [1] } };
  const a = normalize(input);
  const b = normalize(input);
  a.appearance.extra.list.push("b");
  a.behavior.durationMs.custom.x = 9;
  a.custom.arr.push(2);
  a.filters.mutedSessionIds.push("muted");
  assert.deepEqual(b.appearance.extra.list, ["a"]);
  assert.equal(input.behavior.durationMs.custom.x, 1);
  assert.deepEqual(DEFAULT_CONFIG.filters.mutedSessionIds, []);
  const merged = deepMerge(DEFAULT_CONFIG, {});
  assert.notEqual(merged.behavior, DEFAULT_CONFIG.behavior);
  const source = { list: [{ x: 1 }] };
  const copy = deepMerge({}, source);
  copy.list[0].x = 2;
  assert.equal(source.list[0].x, 1);
  const current = { configVersion: 2, nested: { x: 1 } };
  const migrated = migrate(current);
  migrated.nested.x = 9;
  assert.equal(current.nested.x, 1);
  const preset = applyPreset("quiet", input);
  preset.behavior.durationMs.success = 123;
  assert.equal(PRESETS.quiet.behavior.durationMs.success, 5000);
  const hostile = normalize(JSON.parse('{"__proto__":{"polluted":true},"appearance":{"constructor":{"x":1}}}'));
  assert.equal({}.polluted, undefined);
  assert.equal(Object.hasOwn(hostile, "__proto__"), false);
});

test("new options have explicit bounds and retain nested extensions", () => {
  const cfg = normalize({ appearance: { position: "top-left", opacity: 0.1, borderless: false, followTheme: false }, behavior: { stackLimit: 99, pauseOnHover: false, clickToOpen: false }, sound: { quietWhenDoNotDisturb: false } });
  assert.equal(cfg.appearance.position, "top-left");
  assert.equal(cfg.appearance.opacity, 0.8);
  assert.equal(cfg.appearance.borderless, false);
  assert.equal(cfg.appearance.followTheme, false);
  assert.equal(cfg.behavior.stackLimit, 5);
  assert.equal(cfg.behavior.pauseOnHover, false);
  assert.equal(cfg.behavior.clickToOpen, false);
  assert.equal(cfg.sound.quietWhenDoNotDisturb, false);
  assert.equal(normalize({ behavior: { stackLimit: -1 } }).behavior.stackLimit, 1);
  assert.equal(normalize({ appearance: { opacity: 99 } }).appearance.opacity, 1);
});

test("success text does not repeat its result, and session IDs have useful short suffixes", () => {
  const { message, record: rec } = composeNotification({ id: "success", kind: "chat.completed", title: "真实标题", sessionId: "session-abcdef123", reason: "回复已结束" });
  assert.equal(message.detail, "真实标题");
  assert.equal(rec.deliveryState, "created");
  assert.equal(rec.enqueuedAt, undefined);
  assert.equal(rec.shown, false);
  const failure = composeNotification({ id: "failure-label", kind: "chat.failed", objectName: "对象", reason: "运行失败" });
  assert.equal(failure.message.detail, "对象");
  assert.equal(resolveObjectName({ sessionId: "session-abcdef123", cwd: "D:/same-workspace" }), "same-workspace");
  assert.equal(resolveObjectName({ sessionId: "session-abcdef123" }), "会话 abcdef12");
  assert.equal(normalize({}).behavior.stackLimit, 3);
  assert.equal(normalize({}).trigger.mode, "always");
  assert.equal(normalize({ trigger: { mode: "invalid" } }).trigger.mode, "always");
  assert.equal(normalize({ trigger: { mode: "background" } }).trigger.mode, "background");
  assert.equal(normalize({}).appearance.opacity, 0.97);
  assert.equal(resolveObjectName({ title: "优先标题", sessionId: "session-abcdef" }), "优先标题");
  assert.equal(resolveObjectName({ firstUserMessage: { role: "user", content: "system context" }, sessionId: "session-abcdef" }), "会话 abcdef");
  assert.equal(oneLine("😀😀😀", 2), "😀…");
});

test("structured DSH errors retain original English and context-sensitive suggestions", () => {
  const reason = { kind: "error", error: { message: "fetch failed: workspace not found: default", code: "UNKNOWN" } };
  assert.equal(extractError(reason), reason.error.message);
  const { message } = composeNotification({ id: "failure", kind: "chat.failed", objectName: "构建", reason });
  assert.match(message.detail, /fetch failed: workspace not found/);
  assert.match(message.detail, /检查任务绑定的工作区/);
  assert.equal(stripInternalCodes("turn failed with error"), "turn failed with error");
  assert.equal(stripInternalCodes("completed"), "");
  assert.equal(suggestionFor("resource not found"), "");
  assert.match(suggestionFor("model not found"), /模型/);
  assert.match(suggestionFor("ENOENT: no such file"), /文件|路径/);
  assert.equal(extractError({ kind: "error", arbitrary: "unsafe context" }), "");
  const exact = composeNotification({ id: "literal", kind: "chat.failed", error: "failed" });
  assert.match(exact.message.detail, /failed/);
});

test("history never upgrades queue acceptance into display evidence", (t) => {
  const h = new History(join(isolated(t), "history.jsonl"), 20);
  assert.equal(h.append(record("a", { shown: true })), true);
  assert.equal(h.read()[0].shown, false);
  assert.equal(h.markById("a", { shown: true }), false);
  assert.equal(h.markById("a", { deliveryState: "shown", shownAt: 2000 }), true);
  assert.equal(h.read()[0].shown, true);
  assert.equal(h.read()[0].shownAt, 2000);
  assert.equal(h.markById("a", { deliveryState: "disposed", closedAt: 3000 }), true);
  assert.equal(h.read()[0].shown, true);
  assert.equal(h.markById("a", { deliveryState: "shown", shownAt: 4000 }), false);
  assert.equal(h.append(record("a")), false);
  assert.equal(h.append(record("b")), true);
  assert.equal(h.markById("b", { deliveryState: "disposed", shownAt: 3000 }), false);
  assert.equal(h.markById("b", { deliveryState: "shown", shownAt: "invalid" }), false);
  assert.equal(h.markById("b", { deliveryState: "disposed", closedAt: 3000 }), true);
  assert.equal(h.read().find((item) => item.id === "b").shown, false);
});

test("history validates schema and rejects identity/content patches", (t) => {
  const h = new History(join(isolated(t), "history.jsonl"));
  for (const invalid of [null, [], "x", { id: "a" }, record("bad", { kind: "invented" }), record("future", { schemaVersion: 99 }), record("x", { ts: NaN }), record("x", { deliveryState: "delivered" })]) assert.equal(h.append(invalid), false);
  assert.equal(h.append(record("a")), true);
  assert.equal(h.markById("a", { id: "changed" }), false);
  assert.equal(h.markById("a", { kind: "task.failed" }), false);
  assert.equal(h.markById("a", { detail: "injected" }), false);
  assert.equal(h.markById("a", { clicked: true }), true);
  assert.equal(h.read()[0].clicked, false);
  assert.equal(h.markById("a", { deliveryState: "failed", failureReason: "host-exited" }), true);
  assert.equal(h.markById("a", { deliveryState: "shown" }), false);
  assert.equal(normalizeRecord(record("long", { detail: "a".repeat(10000) })).detail.length, 512);
});

test("history atomic snapshots stay bounded and locked writes preserve old data", (t) => {
  const dir = isolated(t);
  const file = join(dir, "history.jsonl");
  const h = new History(file, 20);
  for (let i = 0; i < 30; i++) assert.equal(h.append(record("id" + i)), true);
  assert.equal(h.read().length, 20);
  assert.equal(h.read()[0].id, "id10");
  assert.equal(h.read(0).length, 0);
  const before = readFileSync(file, "utf8");
  const lock = openSync(file + ".lock", "wx");
  try {
    assert.equal(h.append(record("blocked")), false);
    assert.equal(readFileSync(file, "utf8"), before);
  } finally {
    closeSync(lock);
    assert.equal(resolve(file + ".lock"), join(dir, "history.jsonl.lock"));
    rmSync(file + ".lock");
  }
  assert.deepEqual(readdirSync(dir), ["history.jsonl"]);
  assert.equal(h.clear(), true);
  assert.equal(h.read().length, 0);
});

test("history reads only a bounded tail and skips invalid/partial records", (t) => {
  const file = join(isolated(t), "history.jsonl");
  const h = new History(file, 20);
  const good = JSON.stringify(record("valid")) + "\n";
  writeFileSync(file, "x".repeat(HISTORY_MAX_BYTES + 1024) + "\nnull\n[]\n{}\n" + good + '{"id":"partial"');
  assert.deepEqual(h.read().map((item) => item.id), ["valid"]);
  assert.equal(h.append(record("next")), true);
  assert.ok(statSync(file).size < HISTORY_MAX_BYTES);
  assert.deepEqual(h.read().map((item) => item.id), ["valid", "next"]);
});

test("semantic WAVs have bounded peaks, exact-zero endpoints and fade envelopes", () => {
  for (const [name, segments] of Object.entries(SOUND_SIGNATURES)) {
    const wav = synthesize(segments);
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.toString("ascii", 8, 12), "WAVE");
    assert.equal(wav.readUInt32LE(24), SAMPLE_RATE);
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.length, 44 + wav.readUInt32LE(40));
    let sampleOffset = 0;
    for (const seg of segments) {
      const count = Math.round(seg.ms / 1000 * SAMPLE_RATE);
      const fadeIn = Math.min(Math.round(.005 * SAMPLE_RATE), Math.floor(count / 4));
      const fadeOut = Math.min(Math.round(.025 * SAMPLE_RATE), Math.floor(count / 3));
      assert.equal(wav.readInt16LE(44 + sampleOffset * 2), 0, name + " starts at zero");
      assert.equal(wav.readInt16LE(44 + (sampleOffset + count - 1) * 2), 0, name + " ends at zero");
      let peak = 0;
      for (let i = 0; i < count; i++) {
        const sample = Math.abs(wav.readInt16LE(44 + (sampleOffset + i) * 2));
        const envelope = Math.min(1, i / Math.max(1, fadeIn), (count - 1 - i) / Math.max(1, fadeOut));
        assert.ok(sample <= Math.ceil(seg.peak * 32767 * envelope), name + " fade/peak bound");
        peak = Math.max(peak, sample);
      }
      if (seg.freq) assert.ok(peak > seg.peak * 32767 * .9);
      else assert.equal(peak, 0);
      sampleOffset += count;
    }
  }
  for (const invalid of [null, [], [{ freq: 440, ms: Infinity, peak: .2 }], [{ freq: 440, ms: 10, peak: 2 }], [{ freq: -1, ms: 10, peak: .2 }]]) assert.throws(() => synthesize(invalid));
});

test("WAV cache repairs corrupt files without native sound playback", (t) => {
  const dir = isolated(t);
  let files = ensureSoundFiles(dir);
  for (const [name, path] of Object.entries(files)) assert.deepEqual(readFileSync(path), synthesize(SOUND_SIGNATURES[name]));
  writeFileSync(files.success, "bad wav");
  files = ensureSoundFiles(dir);
  assert.deepEqual(readFileSync(files.success), synthesize(SOUND_SIGNATURES.success));
  assert.equal(readdirSync(dir).some((name) => name.includes(".tmp-")), false);
});
