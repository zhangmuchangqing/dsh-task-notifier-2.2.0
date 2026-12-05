/**
 * 三音语义音效：用纯 JS 合成 WAV，零素材、零依赖。
 *
 * | 事件   | 音型                | 单音   | 峰值 |
 * |--------|---------------------|--------|------|
 * | 完成   | C5 523.25 → E5 659.25 | 90ms  | 0.25 |
 * | 失败   | G4 392.00 → C4 261.63 | 110ms | 0.30 |
 * | 待确认 | 880Hz ×2（间隔 60ms） | 70ms  | 0.22 |
 *
 * 上行大三度 = 完成感；下行纯四度 = 下沉警示；两者盲听可辨。
 */
import { mkdirSync, writeFileSync, openSync, closeSync, fstatSync, readSync, renameSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";

export const SAMPLE_RATE = 44100;

/** 音型定义：每一段是 { freq, ms, peak }，段间无缝拼接。 */
export const SOUND_SIGNATURES = {
  success: [
    { freq: 523.25, ms: 90, peak: 0.25 },
    { freq: 659.25, ms: 90, peak: 0.25 }
  ],
  error: [
    { freq: 392.0, ms: 110, peak: 0.3 },
    { freq: 261.63, ms: 110, peak: 0.3 }
  ],
  warn: [
    { freq: 880.0, ms: 70, peak: 0.22 },
    { freq: 0, ms: 60, peak: 0 },
    { freq: 880.0, ms: 70, peak: 0.22 }
  ]
};
for (const segments of Object.values(SOUND_SIGNATURES)) {
  segments.forEach(Object.freeze);
  Object.freeze(segments);
}
Object.freeze(SOUND_SIGNATURES);

// Damped wood-bar modes: pitched body plus a short, inharmonic tap (no noise or reverb).
export const WOOD_SIGNATURES = {
  // Fixed mastering levels (not playback gain); Windows owns output volume.
  // Crisp completion chime: two short notes with a clean fifth, no lingering body.
  success: [{freq:523.25,ms:85,peak:.21,voice:'crisp'},{freq:783.99,ms:105,peak:.18,voice:'crisp'}],
  error: [{freq:392,ms:115,peak:.26},{freq:0,ms:30,peak:0},{freq:293.66,ms:70,peak:.225}],
  warn: [{freq:440,ms:55,peak:.225},{freq:0,ms:80,peak:0},{freq:554.37,ms:145,peak:.195,voice:'question'}]
};
function writeWavHeader(buffer, dataBytes) {
  const byteRate = SAMPLE_RATE * 2;
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);          // fmt chunk size
  buffer.writeUInt16LE(1, 20);           // PCM
  buffer.writeUInt16LE(1, 22);           // mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(2, 32);           // block align
  buffer.writeUInt16LE(16, 34);          // bits
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataBytes, 40);
}

/** 合成一段音效的完整 WAV 字节。 */
export function synthesize(segments, timbre = 'classic') {
  if (!Array.isArray(segments) || segments.length === 0 || segments.length > 64) throw new TypeError("invalid sound segments");
  let totalSamples = 0;
  for (const seg of segments) {
    if (!seg || !Number.isFinite(seg.freq) || seg.freq < 0 || seg.freq >= SAMPLE_RATE / 2
      || !Number.isFinite(seg.ms) || seg.ms <= 0 || seg.ms > 10000
      || !Number.isFinite(seg.peak) || seg.peak < 0 || seg.peak > 1) throw new TypeError("invalid sound segment");
    totalSamples += Math.round((seg.ms / 1000) * SAMPLE_RATE);
  }
  if (totalSamples > SAMPLE_RATE * 30) throw new RangeError("sound exceeds 30 seconds");

  const dataBytes = totalSamples * 2;
  const buffer = Buffer.alloc(44 + dataBytes);
  writeWavHeader(buffer, dataBytes);

  let offset = 44;
  for (const seg of segments) {
    const count = Math.round((seg.ms / 1000) * SAMPLE_RATE);
    const fadeIn = Math.min(Math.round(0.005 * SAMPLE_RATE), Math.floor(count / 4));
    const fadeOut = Math.min(Math.round(0.025 * SAMPLE_RATE), Math.floor(count / 3));
    for (let i = 0; i < count; i++) {
      let value = 0;
      if (seg.freq > 0 && seg.peak > 0) {
        // Every segment starts and ends at exact zero, including very short notes.
        const env = count < 3 ? 0 : Math.min(1,
          i / Math.max(1, fadeIn), (count - 1 - i) / Math.max(1, fadeOut));
        const phase = 2 * Math.PI * seg.freq * i / SAMPLE_RATE;
        if (timbre === 'wood') {
          const t = i / SAMPLE_RATE;
          if (seg.voice === 'crisp') {
            const attack = Math.min(1, t / .0025);
            const release = .5 - .5 * Math.cos(Math.PI * Math.min(1, (count-1-i) / (.030*SAMPLE_RATE)));
            const body = .94*Math.sin(phase) + .06*Math.sin(2*phase);
            value = seg.peak * body * attack * release * Math.exp(-t/.045);
          } else if (seg.voice === 'harmony') {
            // G and D sounding together, not successive knocks. Smooth attack and release.
            const rise = .5 - .5 * Math.cos(Math.PI * Math.min(1, t / .020));
            const release = .5 - .5 * Math.cos(Math.PI * Math.min(1, (count-1-i) / (.145*SAMPLE_RATE)));
            value = seg.peak * (.65*Math.sin(phase) + .35*Math.sin(1.5*phase)) * rise * release * Math.exp(-t/.145);
          } else if (seg.voice) {
            const felt = seg.voice === 'felt';
            const attack = Math.min(1, t / (felt ? .014 : .006));
            const body = .92 * Math.sin(phase) + .08 * Math.sin((felt ? 2 : 3) * phase) * Math.exp(-t/.024);
            // Felt only: taper the last 120 ms with a raised cosine (zero slope
            // at both joins), rather than dropping to silence in the last 10 ms.
            const tail = felt
              ? .5 - .5 * Math.cos(Math.PI * Math.min(1, (count - 1 - i) / (.120 * SAMPLE_RATE)))
              : Math.min(1, (count - 1 - i) / 440);
            value = seg.peak * body * attack * Math.exp(-t/(felt ? .136 : .061)) * tail;
          } else {
          const modes = .82 * Math.sin(phase) * Math.exp(-t / (.00042 * seg.ms))
            + .14 * Math.sin(2.71 * phase) * Math.exp(-t / .012)
            + .04 * Math.sin(4.16 * phase) * Math.exp(-t / .006);
          value = seg.peak * modes * Math.min(1, i / 80, (count - 1 - i) / 220);
          }
        } else value = Math.sin(phase) * seg.peak * env;
      }
      const sample = Math.max(-1, Math.min(1, value));
      buffer.writeInt16LE(Math.round(sample * 32767), offset);
      offset += 2;
    }
  }
  return buffer;
}

/** Compare only the expected number of bytes from one regular-file handle.
 * A growing or replaced cache never causes an unbounded read. Cache contents
 * are reusable only when identical to this version's synthesized PCM bytes.
 */
function matchesGenerated(file, expected) {
  let fd;
  try {
    fd = openSync(file, 'r');
    const before = fstatSync(fd);
    if (!before.isFile() || before.size !== expected.length) return false;
    const bytes = Buffer.alloc(expected.length);
    let used = 0;
    while (used < bytes.length) {
      const count = readSync(fd, bytes, used, bytes.length - used, used);
      if (!count) return false;
      used += count;
    }
    return fstatSync(fd).size === expected.length && bytes.equals(expected);
  } catch { return false; }
  finally { if (fd !== undefined) closeSync(fd); }
}

/**
 * 确保音效文件存在，返回 { success, error, warn } 三个绝对路径。
 * 生成失败时对应值为空字符串，调用方静默跳过声音。
 */
export function ensureSoundFiles(cacheDir, timbre = 'classic') {
  const signatures = timbre === 'wood' ? WOOD_SIGNATURES : SOUND_SIGNATURES;
  const out = { success: "", error: "", warn: "" };
  try {
    mkdirSync(cacheDir, { recursive: true });
  } catch {
    return out;
  }

  for (const name of Object.keys(SOUND_SIGNATURES)) {
    const file = resolve(join(cacheDir, name + ".wav"));
    const tmp = file + ".tmp-" + randomUUID();
    try {
      const expected = synthesize(signatures[name], timbre);
      const valid = matchesGenerated(file, expected);
      if (!valid) {
        writeFileSync(tmp, expected, { flag: "wx" });
        renameSync(tmp, file);
      }
      out[name] = file;
    } catch {
      out[name] = "";
    } finally {
      // tmp is a resolved, unique sibling of this exact generated cache file.
      try { rmSync(tmp, { force: true }); } catch {}
    }
  }
  return out;
}


/** Compatibility export for v2.0 Runtime callers.
 * Third-party Leap audio is not bundled or discovered. An empty result keeps
 * the caller's independently generated classic/wood success bank unchanged.
 * Deliberately performs no filesystem operation, even for an old cacheDir.
 */
export function ensureLeapSuccessSound(cacheDir) {
  return '';
}

export function soundKeyFor(severity) {
  if (severity === "error") return "error";
  if (severity === "warn") return "warn";
  if (severity === "success") return "success";
  return "";
}
