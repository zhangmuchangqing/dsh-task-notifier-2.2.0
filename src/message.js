/** Notification text is presentation data, never an instruction or completion proof. */
export const KIND_META = Object.freeze({
  "chat.completed": Object.freeze({ severity: "success", label: "回复已结束", icon: "✓", eventKey: "chatCompleted", failed: false }),
  "chat.failed": Object.freeze({ severity: "error", label: "运行失败", icon: "!", eventKey: "chatFailed", failed: true }),
  "task.confirmationRequired": Object.freeze({ severity: "warn", label: "需要你的确认", icon: "?", eventKey: "confirmationRequired", failed: false })
});

const INTERNAL_CODES = /^(?:failed|succeeded|completed|cancelled|aborted|blocked|interrupted|max-tokens)$/i;
const SUGGESTIONS = [
  [/workspace (?:not found|does not exist)|工作区不存在/i, "检查任务绑定的工作区是否存在"],
  [/model[^\n]{0,60}(?:not found|not available|unsupported)|unknown model/i, "检查所选模型名称及服务商支持情况"],
  [/unauthor|forbidden|\b401\b|\b403\b|invalid[^\n]{0,40}(?:key|token)|api key/i, "检查模型凭据或账号授权"],
  [/rate limit|\b429\b|too many requests/i, "触发限流，稍后重试"],
  [/timeout|timed out|ETIMEDOUT/i, "网络或服务超时，可稍后重试"],
  [/ECONNREFUSED|ENOTFOUND|fetch failed|network|socket hang up/i, "网络不可用，检查连接后重试"],
  [/max[- ]?tokens|truncat|context[^\n]{0,40}(?:length|window)/i, "输出被截断，可拆分任务或提高上限"],
  [/no such file|\bENOENT\b|(?:file|directory|path)[^\n]{0,60}(?:not found|does not exist)/i, "检查目标文件或路径是否存在"],
  [/permission denied|EACCES|EPERM/i, "检查该操作所需权限；沙箱限制不能视作目录权限故障"]
];

/** Read only documented textual failure fields, never stringify arbitrary objects. */
export function extractError(value) {
  if (typeof value === "string") return value;
  if (value === null || typeof value !== "object") return "";
  const nested = value.error;
  if (nested && typeof nested === "object" && typeof nested.message === "string") return nested.message;
  if (typeof nested === "string") return nested;
  if (typeof value.message === "string") return value.message;
  if (typeof value.detail === "string") return value.detail;
  return "";
}

export function suggestionFor(error) {
  const text = extractError(error);
  for (const [pattern, hint] of SUGGESTIONS) if (pattern.test(text)) return hint;
  return "";
}

/** Legacy helper: hide a standalone internal status only, not words in an error. */
export function stripInternalCodes(text) {
  if (typeof text !== "string") return "";
  const trimmed = text.trim();
  return INTERNAL_CODES.test(trimmed) ? "" : trimmed;
}

/** Bound by Unicode code points; discard control/bidi formatting, not error words. */
export function oneLine(value, max = 120) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const text = String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "")
    .replace(/\s+/g, " ").trim();
  const cap = Number.isFinite(max) ? Math.max(1, Math.trunc(max)) : 120;
  const points = Array.from(text);
  return points.length > cap ? points.slice(0, cap - 1).join("") + "…" : text;
}

export function formatTime(date = new Date()) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) date = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  const hhmm = pad(date.getHours()) + ":" + pad(date.getMinutes());
  return sameDay ? hhmm : pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + " " + hhmm;
}

export function workspaceName(cwd) {
  if (typeof cwd !== "string" || !cwd) return "";
  const parts = cwd.split(/[\\/]+/).filter(Boolean);
  return oneLine(parts.at(-1) || "", 80);
}

/** Callers supply an actual title-service value, not invented Session.title metadata. */
export function resolveObjectName(options = {}) {
  const { title, firstUserMessage, cwd, sessionId, fallback } = options || {};
  if (typeof title === "string" && title.trim()) return oneLine(title, 40);
  // A plain string here is already-selected human text; event callers must check source.kind.
  if (typeof firstUserMessage === "string" && firstUserMessage.trim()) return oneLine(firstUserMessage, 40);
  const workspace = workspaceName(cwd);
  if (workspace) return workspace;
  if (typeof sessionId === "string" && sessionId.trim()) {
    const short = sessionId.replace(/^session-/i, "");
    return "会话 " + Array.from(oneLine(short || sessionId, 160)).slice(0, 8).join("");
  }
  if (typeof fallback === "string" && fallback.trim()) return oneLine(fallback, 40);
  return workspaceName(cwd) || "DSH";
}

/** No native side effects. Creation is not successful queue admission. */
export function composeNotification(input = {}) {
  const meta = KIND_META[input.kind];
  if (!meta) throw new Error("unknown kind: " + String(input.kind));
  const objectName = oneLine(input.objectName || resolveObjectName(input), 40);
  const error = extractError(input.error)
    || (meta.failed && input.reason && typeof input.reason === "object" ? extractError(input.reason) : "");
  let reason = error ? oneLine(error, 120) : oneLine(stripInternalCodes(input.reason), 120);
  // Internal result labels belong in the title; meaningful summary/error text survives.
  if (!error && (reason === meta.label || /^(?:回复已结束|任务完成|任务失败|运行失败|对话完成|对话失败)$/.test(reason))) reason = "";
  const suggestion = input.showSuggestion !== false && meta.failed ? suggestionFor(error) : "";
  const lines = [objectName];
  if (reason && reason !== objectName) lines.push(reason);
  if (suggestion && suggestion !== reason) lines.push("建议：" + suggestion);
  const at = typeof input.at === "number" && Number.isFinite(input.at) && input.at >= 0 ? input.at : Date.now();
  const workspace = oneLine(input.workspace, 80);
  const durationMs = typeof input.durationMs === "number" && Number.isFinite(input.durationMs) && input.durationMs >= 0 ? Math.trunc(input.durationMs) : 0;
  const message = {
    id: oneLine(input.id, 160), key: oneLine(input.key, 240), severity: meta.severity,
    title: meta.icon + " " + meta.label, detail: lines.filter(Boolean).join("\n"),
    meta: [workspace, formatTime(new Date(at))].filter(Boolean).join(" · "), durationMs,
    soundFile: typeof input.soundFile === "string" ? input.soundFile : "",
    sessionId: oneLine(input.sessionId, 160), taskId: oneLine(input.taskId, 160)
  };
  const record = {
    ts: at, id: message.id, key: message.key, kind: input.kind, severity: meta.severity,
    title: meta.label, object: objectName, workspace, workspaceId: oneLine(input.workspaceId, 160),
    sessionId: message.sessionId, taskId: message.taskId, detail: reason, suggestion,
    schemaVersion: 2, deliveryState: "created", shown: false, clicked: false, muted: false, suppressed: ""
  };
  return { message, record, soundKey: meta.severity };
}
