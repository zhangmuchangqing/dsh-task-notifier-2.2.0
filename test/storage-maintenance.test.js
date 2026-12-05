import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,existsSync,readFileSync,utimesSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRuntimeLog,createTempMaintenance} from '../src/storage-maintenance.js';

function fixture(t){const root=mkdtempSync(join(tmpdir(),'notifier-storage-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return root;}

test('stale write remnant cleanup keeps current temporary files and published queue/history, is repeatable',t=>{
  const root=fixture(t), q=join(root,'queue');mkdirSync(q);
  const old=join(q,'one.kv.tmp-'+'a'.repeat(32)), fresh=join(q,'two.kv.tmp-'+'b'.repeat(32)), active=join(q,'active.kv'), history=join(root,'notifications.jsonl');
  for(const f of [old,fresh,active,history])writeFileSync(f,'fixture');
  utimesSync(old,new Date(5000),new Date(5000));
  const m=createTempMaintenance(root);
  for(let i=0;i<20;i++)m.tick();
  assert.equal(existsSync(old),false);
  assert.ok([fresh,active,history].every(existsSync));
});

test('runtime diagnostics rotate, reject private text and honor off',t=>{
  const root=fixture(t), file=join(root,'logs','events.log');let on=true;
  const logger=createRuntimeLog(file,()=>on,{maxBytes:512,clock:()=>12});
  for(let i=0;i<90;i++)logger.log('test',{id:'card-1',message:'synthetic secret',error:'stack trace',code:'EIO',reason:'arbitrary human text'});
  const sizes=[file,file+'.previous'].map(f=>readFileSync(f));
  assert.ok(sizes.every(b=>b.length<=512));
  assert.doesNotMatch(sizes.map(String).join(''),/secret|stack|human text/);
  on=false;logger.log('disabled',{});
  assert.deepEqual(readFileSync(file),sizes[0]);
});
