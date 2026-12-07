import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,readFileSync,readdirSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {ActionJournal} from '../src/action-journal.js';

function fixture(t){const root=resolve(mkdtempSync(join(tmpdir(),'notifier-action-journal-')));t.after(()=>rmSync(root,{recursive:true,force:true}));return root;}
const makeEvent=(instance='host-a',attemptId='a'.repeat(32),deadline=2000,id='card-a')=>({instance,attemptId,deadline,id});

test('journal persists state transitions without credentials or user text',t=>{
 const root=fixture(t),j=new ActionJournal(root,{clock:()=>1000});const r=j.reserve(makeEvent(),{generation:'generation-a',action:'mute'});assert.equal(r.created,true);assert.equal(j.markStarted(r.record.key),true);assert.equal(j.markResult(r.record.key,{ok:true,stage:'mute-committed',reason:''}),true);assert.equal(j.markApplied(r.record.key,1500,{ok:true,stage:'mute-committed',reason:''}),true);const files=readdirSync(root).filter(x=>x.endsWith('.json'));assert.equal(files.length,1);const raw=readFileSync(join(root,files[0]),'utf8');assert.doesNotMatch(raw,/password|token|prompt|session content/i);assert.equal(JSON.parse(raw).state,'applied');
});

test('reopening refuses duplicate execution; durable result-ready survives recovery and is answered from the record',t=>{
 const root=fixture(t),first=new ActionJournal(root,{clock:()=>1000}),r=first.reserve(makeEvent(),{generation:'g1',action:'open'}).record;first.markStarted(r.key);first.markResult(r.key,{ok:true,stage:'navigation-submitted'});const second=new ActionJournal(root,{clock:()=>1100});const replay=second.reserve(makeEvent(),{generation:'g2',action:'open'});assert.equal(replay.created,false);assert.equal(replay.record.state,'result-ready');assert.equal(second.recover().length,0);assert.equal(second.read(r.key).state,'result-ready');assert.equal(second.read(r.key).id,'card-a');assert.equal(second.read(r.key).outcome.status,'succeeded');
});

test('reopening fences a result-ready record that lacks a durable outcome',t=>{
 const root=fixture(t),first=new ActionJournal(root,{clock:()=>1000}),r=first.reserve(makeEvent(),{generation:'g1',action:'open'}).record;first.markStarted(r.key);
 // simulate a legacy/torn record that reached result-ready without a persisted outcome
 const file=join(root,r.key+'.json');const torn=JSON.parse(readFileSync(file,'utf8'));torn.state='result-ready';delete torn.outcome;writeFileSync(file,JSON.stringify(torn));
 const second=new ActionJournal(root,{clock:()=>1100});assert.equal(second.recover().length,1);assert.equal(second.read(r.key).state,'unknown');
});

test('unresolved side effect is never retried after generation change',t=>{
 const root=fixture(t),first=new ActionJournal(root,{clock:()=>1000}),r=first.reserve(makeEvent('host-a','b'.repeat(32)),{generation:'g1',action:'mute'}).record;first.markStarted(r.key);const recovered=new ActionJournal(root,{clock:()=>2000});recovered.recover();const retry=recovered.reserve(makeEvent('host-a','b'.repeat(32)),{generation:'g2',action:'mute'});assert.equal(retry.created,false);assert.equal(retry.record.state,'unknown');
});

test('a single corrupt or oversized record is isolated, preserved, and does not hide valid actions',t=>{
 const root=fixture(t),badKey='c'.repeat(64),badFile=join(root,badKey+'.json');
 writeFileSync(badFile,'{broken');
 const oversized=join(root,'d'.repeat(64)+'.json');writeFileSync(oversized,'x'.repeat(4097));
 const j=new ActionJournal(root,{clock:()=>1000});
 const good=j.reserve(makeEvent('h','8'.repeat(32)),{generation:'g',action:'open'});
 assert.equal(good.created,true);
 // Initialization completes despite damaged neighbours: unrelated durable actions stay usable.
 assert.equal(j.initialize().size,1);
 assert.equal(j.read(good.record.key).state,'prepared');
 assert.equal(readFileSync(badFile,'utf8'),'{broken');
 assert.equal(readFileSync(oversized,'utf8').length,4097);
 const reopened=new ActionJournal(root,{clock:()=>1000});
 assert.equal(reopened.read(good.record.key).state,'prepared');
 assert.equal(reopened.rejected.length,2);
 // Recovery only moves the valid unresolved record to unknown; rejected bytes are untouched.
 assert.equal(reopened.recover().length,1);
 assert.equal(reopened.read(good.record.key).state,'unknown');
 assert.equal(readFileSync(badFile,'utf8'),'{broken');
});

test('journal persists explicit lifecycle timestamps without inventing completion',t=>{
 const root=fixture(t),j=new ActionJournal(root,{clock:()=>1000});
 const r=j.reserve(makeEvent('h','9'.repeat(32)),{generation:'g',action:'open'}).record;
 assert.equal(j.markStarted(r.key),true);
 const started=JSON.parse(readFileSync(join(root,r.key+'.json'),'utf8'));
 assert.equal(started.state,'started');assert.equal(started.startedAt,1000);assert.equal(started.resultAt,undefined);
 assert.equal(j.markResult(r.key,{ok:true,stage:'navigation-submitted'}),true);
 const ready=JSON.parse(readFileSync(join(root,r.key+'.json'),'utf8'));
 assert.equal(ready.state,'result-ready');assert.equal(ready.resultAt,1000);assert.equal(ready.appliedAt,undefined);
 assert.equal(j.markApplied(r.key,1500,{ok:true,stage:'navigation-submitted'}),true);
 const applied=JSON.parse(readFileSync(join(root,r.key+'.json'),'utf8'));
 assert.equal(applied.state,'applied');assert.equal(applied.appliedAt,1500);
});

test('capacity refuses new reservation instead of evicting unresolved state',t=>{
 const root=fixture(t),j=new ActionJournal(root,{clock:()=>1000,maxRecords:2});j.reserve(makeEvent('h','1'.repeat(32)),{generation:'g',action:'open'});j.reserve(makeEvent('h','2'.repeat(32)),{generation:'g',action:'mute'});assert.throws(()=>j.reserve(makeEvent('h','3'.repeat(32)),{generation:'g',action:'open'}),e=>e.code==='journal-capacity');assert.equal(readdirSync(root).filter(x=>x.endsWith('.json')).length,2);
});

test('retention removes only old terminal records and never unresolved actions',t=>{
 const root=fixture(t);let now=10_000_000;const j=new ActionJournal(root,{clock:()=>now});const oldDone=j.reserve(makeEvent('h','4'.repeat(32)),{generation:'g',action:'open'}).record;j.markStarted(oldDone.key);j.markResult(oldDone.key,{ok:true,stage:'navigation-submitted'});j.markApplied(oldDone.key,now-1000,{ok:true,stage:'navigation-submitted'});const pending=j.reserve(makeEvent('h','5'.repeat(32)),{generation:'g',action:'mute'}).record;j.markStarted(pending.key);const cutoff=now-500;assert.equal(j.prune({before:cutoff}),1);assert.equal(j.read(oldDone.key),null);assert.equal(j.read(pending.key).state,'started');
});

test('prune does not delete a terminal record updated by another journal instance',t=>{
 const root=fixture(t),clock=()=>10_000_000;const first=new ActionJournal(root,{clock});const record=first.reserve(makeEvent('h','7'.repeat(32)),{generation:'g',action:'open'}).record;first.markStarted(record.key);first.markResult(record.key,{ok:true,stage:'navigation-submitted'});first.markUnknown(record.key,'crash');
 const file=join(root,record.key+'.json'),raw=JSON.parse(readFileSync(file,'utf8'));raw.outcome={reason:'previous',appliedAt:1000};raw.updatedAt=1000;writeFileSync(file,JSON.stringify(raw)+'\n');
 const stale=new ActionJournal(root,{clock}),updater=new ActionJournal(root,{clock});stale.initialize();const current=updater.read(record.key);assert.equal(current.state,'unknown');assert.equal(updater.markApplied(record.key,clock(),{ok:true,stage:'navigation-submitted'}),true);
 assert.equal(stale.prune({before:clock()-100}),0);assert.ok(existsSync(file));assert.equal(stale.read(record.key).state,'applied');
});

test('different card/attempt pairs do not collide',t=>{
 const root=fixture(t),j=new ActionJournal(root,{clock:()=>1000});const a=j.reserve(makeEvent('h','6'.repeat(32),2000,'card-a'),{generation:'g',action:'open'}).record;const b=j.reserve(makeEvent('h','6'.repeat(32),2000,'card-b'),{generation:'g',action:'open'}).record;assert.notEqual(a.key,b.key);assert.equal(readdirSync(root).filter(x=>x.endsWith('.json')).length,2);
});

test('unknown records carry a terminal timestamp but are never auto-pruned',t=>{
 const root=fixture(t),j=new ActionJournal(root,{clock:()=>1000});
 const r=j.reserve(makeEvent('h','e'.repeat(32)),{generation:'g',action:'mute'}).record;
 j.markStarted(r.key);assert.equal(j.markUnknown(r.key,'crash'),true);
 const stored=JSON.parse(readFileSync(join(root,r.key+'.json'),'utf8'));
 assert.equal(stored.state,'unknown');assert.equal(stored.unknownAt,1000);assert.equal(stored.outcome.at,1000);
 // Even far past retention, an unknown fact must be preserved for reconciliation.
 assert.equal(j.prune({before:1e12}),0);assert.ok(existsSync(join(root,r.key+'.json')));
});
