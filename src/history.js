/** Bounded JSONL snapshots. Delivery state is fact, not transport acceptance. */
import {
  closeSync, copyFileSync, existsSync, fstatSync, fsyncSync, mkdirSync, openSync, readFileSync, readSync,
  renameSync, rmSync, writeFileSync
} from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID, createHash } from "node:crypto";

export const HISTORY_SCHEMA_VERSION = 2;
export const HISTORY_MAX_BYTES = 4 * 1024 * 1024;
export const HISTORY_MAX_RECORD_BYTES = 8192;
export const DELIVERY_STATES = Object.freeze(["created", "queued", "shown", "suppressed", "failed", "disposed"]);
const KINDS = new Set(["chat.completed", "chat.failed", "task.confirmationRequired"]);
const TEXT_FIELDS = {
  key: 240, title: 160, object: 160, workspace: 160, workspaceId: 160,
  sessionId: 160, taskId: 160, detail: 512, suggestion: 256, suppressed: 160,
  failureReason: 256, closeReason: 160, hostInstance: 160, clickStage: 32
};
const TIME_FIELDS = ["queuedAt", "enqueuedAt", "shownAt", "closedAt", "failedAt", "clickedAt", "mutedAt"];
const PATCH_FIELDS = new Set(["deliveryState", "shown", "clicked", "muted", ...TIME_FIELDS,
  "suppressed", "failureReason", "closeReason", "hostInstance", "clickStage"]);
const TRANSITIONS = {
  created: new Set(["created", "queued", "shown", "suppressed", "failed", "disposed"]),
  queued: new Set(["queued", "shown", "suppressed", "failed", "disposed"]),
  shown: new Set(["shown", "disposed"]),
  suppressed: new Set(["suppressed"]),
  failed: new Set(["failed"]),
  disposed: new Set(["disposed"])
};
function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function timestamp(value) { return typeof value === "number" && Number.isSafeInteger(value) && value >= 0; }
function boundedText(value, max) {
  return typeof value === "string" ? Array.from(value).slice(0, max).join("") : "";
}

/** Invalid identity is rejected. Legacy shown flags have no display-receipt authority. */
export function normalizeRecord(input) {
  if (!isRecord(input) || typeof input.id !== "string" || !input.id.trim() || input.id.length > 160 || !KINDS.has(input.kind)) return null;
  const version = input.schemaVersion ?? 1;
  if (version !== 1 && version !== HISTORY_SCHEMA_VERSION) return null;
  if (input.ts !== undefined && !timestamp(input.ts)) return null;
  if (input.deliveryState !== undefined && !DELIVERY_STATES.includes(input.deliveryState)) return null;
  const state = input.deliveryState || (version === 1 ? "queued" : "created");
  const out = { schemaVersion: version, ts: input.ts ?? Date.now(), id: input.id, kind: input.kind };
  out.severity = input.kind.endsWith("failed") ? "error" : input.kind === "task.confirmationRequired" ? "warn" : "success";
  for (const [key, max] of Object.entries(TEXT_FIELDS)) out[key] = boundedText(input[key], max);
  out.deliveryState = state;
  for (const key of TIME_FIELDS) if (timestamp(input[key])) out[key] = input[key];
  if (version === 1) {
    // Read legacy states without claiming a synthetic timestamp was reported by Native.
    out.shown = state === "shown" || (state === "disposed" && timestamp(out.shownAt));
    if (!out.shown) delete out.shownAt;
    out.closed = state === "disposed" && timestamp(out.closedAt) && out.closeReason !== "cancelled";
  } else {
    out.paintVerified = input.paintVerified === true && !!out.hostInstance && out.shownAt > 0;
    out.shown = out.paintVerified;
    if (!out.shown) delete out.shownAt;
    out.closed = input.closed === true && !!out.hostInstance && out.closedAt > 0;
    if (!out.closed) delete out.closedAt;
    if (state === "shown" && !out.shown || state === "queued" && !timestamp(out.enqueuedAt)) return null;
  }
  out.clicked = out.shown && input.clicked === true;
  out.muted = input.muted === true;
  if (state !== "suppressed") out.suppressed = "";
  if (version === 1 && state === "queued" && out.queuedAt === undefined) out.queuedAt = out.ts;
  if (!out.clicked || !["app-woken", "navigation-submitted"].includes(out.clickStage)) out.clickStage = "";
  if (Buffer.byteLength(JSON.stringify(out), "utf8") > HISTORY_MAX_RECORD_BYTES) return null;
  return out;
}

export class History {
  constructor(file, limit = 200, {legacyFile} = {}) {
    this.file = resolve(file);
    this.legacyFile = legacyFile && resolve(legacyFile);
    this.limit = typeof limit === "number" && Number.isFinite(limit) ? Math.max(20, Math.min(2000, Math.trunc(limit))) : 200;
  }

  /** Read at most a bounded tail, discard an incomplete leading record, and report a truncated final tail. */
  read(n = this.limit) { return this.readStatus(n).records; }

  readStatus(n = this.limit) {
    const current = this.readSnapshot(this.file,n);
    return current.status === 'absent' && this.legacyFile && this.legacyFile !== this.file
      ? this.readSnapshot(this.legacyFile,n) : current;
  }

  readSnapshot(file, n) {
    const count = typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(this.limit, Math.trunc(n))) : this.limit;
    if (count === 0) return {status:"ok",records:[],degraded:false,issues:[]};
    let fd;
    try {
      fd = openSync(file, "r");
      const info = fstatSync(fd);
      if (!info.isFile()) return {status:"error",records:[],code:"history-not-file"};
      const size = info.size;
      const length = Math.min(size, HISTORY_MAX_BYTES);
      const start = size - length;
      const buffer = Buffer.alloc(length);
      let used = 0;
      while (used < length) {
        const got = readSync(fd, buffer, used, length - used, start + used);
        if (!got) break;
        used += got;
      }
      let text = buffer.subarray(0, used).toString("utf8");
      if (start > 0) {
        const newline = text.indexOf("\n");
        text = newline < 0 ? "" : text.slice(newline + 1);
      }
      // Atomic writers always terminate records. Keep complete lines readable, but
      // report any non-newline final bytes so a rewrite must preserve them first.
      const end = text.lastIndexOf("\n");
      if (end < 0) return {status:"ok",records:[],degraded:true,issues:[{code:'history-no-complete-record'}]};
      const tail = text.slice(end + 1);
      const lines = text.slice(0, end).split("\n");
      const out = [];
      const ids = new Set();
      const issues = tail.length > 0 ? [{line: lines.length, code:'history-truncated-tail'}] : [];
      for (let i = lines.length - 1; i >= 0 && out.length < count; i--) {
        if (!lines[i].trim()) continue;
        if (Buffer.byteLength(lines[i], "utf8") > HISTORY_MAX_RECORD_BYTES) { issues.push({line:i,code:'record-too-large'}); continue; }
        try {
          const record = normalizeRecord(JSON.parse(lines[i]));
          if (record && !ids.has(record.id)) { out.push(record); ids.add(record.id); }
          else if (!record) issues.push({line:i,code:'record-invalid'});
        } catch { issues.push({line:i,code:'record-json-invalid'}); }
      }
      return {status:"ok",records:out.reverse(),degraded:issues.length>0,issues:issues.slice(0,64)};
    } catch (error) {
      return error.code === "ENOENT" && fd === undefined ? {status:"absent",records:[],degraded:false,issues:[]}
        : {status:"error",records:[],degraded:true,issues:[{code:error.code || 'read-failed'}],code:error.code || "read-failed"};
    } finally {
      if (fd !== undefined) try { closeSync(fd); } catch {}
    }
  }

  lookup(id) {
    const {status,records,code} = this.readStatus();
    if (status === "error") return {status,code};
    const record = records.find(row => row.id === id);
    return record ? {status:"ok",record} : {status:"absent"};
  }

  /**
   * A later atomic rewrite keeps only parsed records. Before the first rewrite that
   * would drop unparseable bytes, keep a byte-identical quarantine copy so bad lines
   * stay recoverable instead of disappearing silently.
   */
  preserveDegradedSource() {
    let bytes;
    try { bytes = readFileSync(this.file); }
    catch (error) { return error.code === "ENOENT"; }
    const name = this.file + ".corrupt-" + createHash("sha256").update(bytes).digest("hex").slice(0, 16) + ".jsonl";
    try {
      if (existsSync(name) && readFileSync(name).equals(bytes)) return true;
    } catch { /* inspect below; never overwrite an existing evidence file */ }
    try {
      if (existsSync(name)) {
        const conflict = name.replace(/\.jsonl$/, `.conflict-${randomUUID()}.jsonl`);
        copyFileSync(this.file, conflict);
        return readFileSync(conflict).equals(bytes);
      }
      copyFileSync(this.file, name);
      return readFileSync(name).equals(bytes);
    } catch { return false; }
  }

  /** Cooperating writers use an exclusive lock. Fail closed; never steal a live/stale lock. */
  mutate(change) {
    const lock = this.file + ".lock";
    const tmp = this.file + ".tmp-" + process.pid + "-" + randomUUID();
    let lockFd;
    let tmpFd;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      lockFd = openSync(lock, "wx");
      const snapshot = this.readStatus();
      if (snapshot.status === "error") return false;
      // Refuse to rewrite over unparseable history unless its bytes are already preserved.
      if (snapshot.degraded && !this.preserveDegradedSource()) return false;
      const records = change(snapshot.records);
      if (!Array.isArray(records)) return false;
      const lines = records.slice(-this.limit).map((record) => JSON.stringify(record) + "\n");
      let bytes = 0;
      const kept = [];
      for (let i = lines.length - 1; i >= 0; i--) {
        const size = Buffer.byteLength(lines[i], "utf8");
        if (bytes + size > HISTORY_MAX_BYTES) break;
        bytes += size;
        kept.push(lines[i]);
      }
      tmpFd = openSync(tmp, "wx");
      writeFileSync(tmpFd, kept.reverse().join(""), "utf8");
      fsyncSync(tmpFd);
      closeSync(tmpFd);
      tmpFd = undefined;
      // Never fall back to in-place overwrite: preserve the old snapshot on failure.
      renameSync(tmp, this.file);
      return true;
    } catch {
      return false;
    } finally {
      if (tmpFd !== undefined) { try { closeSync(tmpFd); } catch {} }
      // Both paths are known absolute siblings of the constructor's resolved file.
      try { rmSync(tmp, { force: true }); } catch {}
      if (lockFd !== undefined) {
        try { closeSync(lockFd); } catch {}
        try { rmSync(lock, { force: true }); } catch {}
      }
    }
  }

  append(input) {
    try {
      const record = normalizeRecord(input);
      if (!record) return false;
      // Appending an ID twice cannot overwrite an existing lifecycle with queued data.
      return this.mutate((records) => records.some((item) => item.id === record.id) ? null : [...records, record]);
    } catch { return false; }
  }
  trimIfNeeded() { return this.mutate((records) => records); }
  clear() { return this.mutate(() => []); }

  /** Patch only lifecycle fields; an id/kind/content change rejects the entire patch. */
  markById(id, patch) {
    if (typeof id !== "string" || !isRecord(patch) || Object.keys(patch).some((key) => !PATCH_FIELDS.has(key))) return false;
    return this.mutate((records) => {
      const index = records.findIndex((record) => record.id === id);
      if (index < 0) return null;
      const before = records[index];
      const state = patch.deliveryState ?? before.deliveryState;
      if (!TRANSITIONS[before.deliveryState].has(state)) return null;
      if (before.schemaVersion === 2 && (Object.hasOwn(patch,"shown") || Object.hasOwn(patch,"shownAt") || Object.hasOwn(patch,"closedAt"))) return null;
      if (before.hostInstance && patch.hostInstance !== undefined && patch.hostInstance !== before.hostInstance) return null;
      // Transport-era shown:true is not a receipt. Require the explicit state transition.
      if (patch.shown === true && !before.shown && state !== "shown") return null;
      if (patch.shownAt !== undefined && !before.shown && state !== "shown") return null;
      for (const key of TIME_FIELDS) if (patch[key] !== undefined && !timestamp(patch[key])) return null;
      for (const key of ["shown", "clicked", "muted"]) if (patch[key] !== undefined && typeof patch[key] !== "boolean") return null;
      const candidate = { ...before, ...patch, deliveryState: state };
      if (before.schemaVersion === 1 && state === "shown" && before.shownAt === undefined) candidate.shownAt = timestamp(patch.shownAt) ? patch.shownAt : Date.now();
      if (before.schemaVersion === 1 && state === "disposed" && candidate.closedAt === undefined) candidate.closedAt = Date.now();
      if (state === "failed" && candidate.failedAt === undefined) candidate.failedAt = Date.now();
      // Retained receipt timestamps are immutable once observed.
      if (before.shownAt !== undefined) candidate.shownAt = before.shownAt;
      const next = normalizeRecord(candidate);
      if (!next) return null;
      records[index] = next;
      return records;
    });
  }

  /** Call only after matching trusted Native evidence. Never synthesize paint from queue acceptance. */
  recordPaint(id,{shownAt,hostInstance} = {}) {
    if (!timestamp(shownAt) || shownAt <= 0 || !hostInstance) return false;
    return this.observe(id,hostInstance,row => {
      if (row.deliveryState === 'suppressed') return null;
      if (row.paintVerified) return row;
      return {...row,schemaVersion:2,paintVerified:true,shownAt,
        deliveryState:['created','queued','shown'].includes(row.deliveryState) ? 'shown' : row.deliveryState};
    });
  }

  recordClose(id,{closedAt,closeReason = '',hostInstance} = {}) {
    if (!timestamp(closedAt) || closedAt <= 0 || !hostInstance) return false;
    return this.observe(id,hostInstance,row => {
      if (row.closed && row.schemaVersion === 2) return row;
      // A legacy shownAt may be a synthesized fallback; preserve its old representation
      // unless a validated Native paint separately promotes it to the new schema.
      return {...row,closed:true,closedAt,closeReason,
        deliveryState:['created','queued','shown'].includes(row.deliveryState) ? 'disposed' : row.deliveryState};
    });
  }

  observe(id,instance,change) {
    if (typeof id !== 'string' || typeof instance !== 'string') return false;
    return this.mutate(records => {
      const index = records.findIndex(row => row.id === id && row.hostInstance === instance);
      if (index < 0) return null;
      const next = normalizeRecord(change(records[index]));
      if (!next) return null;
      records[index] = next;
      return records;
    });
  }

}
