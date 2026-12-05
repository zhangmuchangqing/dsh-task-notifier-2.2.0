import { existsSync, lstatSync, opendirSync, realpathSync, renameSync, unlinkSync, appendFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const TEMP = /\.tmp-[0-9a-f-]{32,36}$/i;
const DIRS = ['', 'queue', 'ctrl', 'receipts', 'events', 'rejected', 'cache/sound', 'cache/sound/wood'];
const HOUR = 60 * 60 * 1000;

/** Remove only stale write remnants, never live *.kv, state, WAV, history, or a Helper. */
export function createTempMaintenance(root, {clock = Date.now, report = () => {}, maxItems = 128, minAge = 24 * HOUR} = {}) {
  const absolute = resolve(root);
  let next = 0;
  function tick() {
    const directory = join(absolute,DIRS[next]);
    next = (next + 1) % DIRS.length;
    let reader;
    try {
      if (!existsSync(directory)) return;
      if (realpathSync.native(directory).toLowerCase() !== directory.toLowerCase()) return;
      reader = opendirSync(directory);
      for(let i=0;i<maxItems;i++) {
        const entry = reader.readSync();
        if (!entry) break;
        if (!entry.isFile() || !TEMP.test(entry.name) || basename(entry.name) !== entry.name) continue;
        const file = join(directory,entry.name);
        try {
          const info = lstatSync(file);
          if (info.isFile() && !info.isSymbolicLink() && clock() - info.mtimeMs >= minAge) unlinkSync(file);
        } catch (error) { if (error.code !== 'ENOENT') report('ipc-temp-cleanup-failed',{code:error.code || 'io-error'}); }
      }
    } catch (error) { report('ipc-temp-scan-failed',{code:error.code || 'io-error'}); }
    finally { try { reader?.closeSync(); } catch {} }
  }
  return {tick};
}

/** Redacted, bounded single-writer JS log. Failure remains visible in memory, never recursive. */
export function createRuntimeLog(file, isEnabled, {maxBytes = 256*1024, clock = Date.now} = {}) {
  let fault = '';
  const allowed = new Set(['id','kind','state','action','reason','code','mode','latencyMs','protocol','instance']);
  function log(action, fields = {}) {
    if (!isEnabled()) return;
    try {
      const known = {};
      for(const [key,value] of Object.entries(fields)) {
        if (!allowed.has(key)) continue;
        if (typeof value === 'number' && Number.isFinite(value)) known[key] = value;
        else if (typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,160}$/.test(value)) known[key] = value;
      }
      const body = JSON.stringify({at:clock(),event:String(action).slice(0,80),...known})+'\n';
      mkdirSync(dirname(file),{recursive:true});
      if (existsSync(file)) {
        const info = lstatSync(file);
        if (!info.isFile() || info.isSymbolicLink()) throw Error('unsafe-log-file');
        if (info.size+Buffer.byteLength(body)>maxBytes) renameSync(file,file+'.previous');
      }
      appendFileSync(file,body,'utf8');
      fault = '';
    } catch (error) { fault = error.code || 'log-unavailable'; }
  }
  return {log,diagnostic:()=>fault};
}
