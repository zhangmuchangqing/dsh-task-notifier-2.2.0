import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {History} from '../src/history.js';
import {NotificationEngine} from '../src/engine.js';

function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'notifier-history-v2-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  return {root,h:new History(join(root,'history-v2.jsonl'),200,{legacyFile:join(root,'history-v1.jsonl')})};
}
const create=(id='x',fields={})=>({id,kind:'chat.completed',schemaVersion:2,ts:100,deliveryState:'created',...fields});

test('queue admission, paint and close are independently witnessed and late paint never revives failed state',t=>{
  const {h}=fixture(t);
  assert.ok(h.append(create()));
  assert.equal(h.markById('x',{deliveryState:'queued'}),false);
  assert.ok(h.markById('x',{hostInstance:'current',deliveryState:'queued',enqueuedAt:101}));
  assert.equal(h.markById('x',{deliveryState:'shown',shownAt:103}),false);
  assert.ok(h.markById('x',{deliveryState:'failed',failedAt:102}));
  assert.equal(h.recordPaint('x',{shownAt:103,hostInstance:'old'}),false);
  assert.ok(h.recordPaint('x',{shownAt:103,hostInstance:'current'}));
  assert.ok(h.recordPaint('x',{shownAt:500,hostInstance:'current'}));
  assert.ok(h.recordClose('x',{closedAt:105,closeReason:'shutdown',hostInstance:'current'}));
  const [row]=h.read();
  assert.equal(row.deliveryState,'failed');
  assert.equal(row.shownAt,103);
  assert.equal(row.closedAt,105);
  assert.equal(row.shown,true);
  assert.equal(row.closed,true);
});

test('read old rows without inventing paint time; first v2 write keeps legacy source bytes and explicit clear does not revive it',t=>{
  const {root,h}=fixture(t);
  const file=join(root,'history-v1.jsonl');
  const text=JSON.stringify({id:'legacy',kind:'chat.completed',schemaVersion:1,ts:100,deliveryState:'shown'})+'\n';
  writeFileSync(file,text);
  assert.equal(h.read()[0].schemaVersion,1);
  assert.equal(h.read()[0].shownAt,undefined);
  assert.ok(h.append(create()));
  assert.deepEqual(h.read().map(row=>row.id),['legacy','x']);
  assert.ok(h.clear());
  assert.deepEqual(h.read(),[]);
  assert.equal(readFileSync(file,'utf8'),text);
});

test('a damaged line keeps every valid record visible and is reported as degraded',t=>{
  const {root,h}=fixture(t);
  const good=create('keep-me');
  writeFileSync(h.file,JSON.stringify(good)+'\n'+'{broken json\n'+JSON.stringify({id:'bad-shape',kind:'chat.completed',schemaVersion:2,deliveryState:'created',ts:'x'})+'\n');
  const status=h.readStatus();
  assert.equal(status.status,'ok');
  assert.equal(status.degraded,true);
  assert.deepEqual(status.records.map(row=>row.id),['keep-me']);
  assert.ok(status.issues.some(issue=>issue.code==='record-json-invalid'));
  assert.ok(status.issues.some(issue=>issue.code==='record-invalid'));
});

test('rewriting degraded history preserves the original bytes in a quarantine copy',t=>{
  const {root,h}=fixture(t);
  const original=JSON.stringify(create('keep-me'))+'\n'+'{broken json\n';
  writeFileSync(h.file,original);
  assert.ok(h.append(create('new-one')));
  const quarantined=readdirSync(root).filter(name=>name.includes('.corrupt-'));
  assert.equal(quarantined.length,1);
  assert.equal(readFileSync(join(root,quarantined[0]),'utf8'),original);
  assert.deepEqual(h.read().map(row=>row.id),['keep-me','new-one']);
  // A second rewrite reuses the same evidence copy instead of dropping or duplicating it.
  assert.ok(h.append(create('third')));
  assert.equal(readdirSync(root).filter(name=>name.includes('.corrupt-')).length,1);
});

test('a mismatched existing quarantine is preserved and current bytes use a conflict copy',t=>{
  const {root,h}=fixture(t);
  const original=JSON.stringify(create('keep-me'))+'\n'+'{broken json\n';
  writeFileSync(h.file,original);
  const name=h.file+'.corrupt-'+createHash('sha256').update(original).digest('hex').slice(0,16)+'.jsonl';
  writeFileSync(name,'partial-old-copy');
  assert.ok(h.append(create('new-one')));
  assert.equal(readFileSync(name,'utf8'),'partial-old-copy');
  const conflicts=readdirSync(root).filter(file=>file.includes('.corrupt-')&&file.includes('.conflict-'));
  assert.equal(conflicts.length,1);
  assert.equal(readFileSync(join(root,conflicts[0]),'utf8'),original);
  assert.deepEqual(h.read().map(row=>row.id),['keep-me','new-one']);
});

test('I/O read failure is not an empty snapshot and cannot overwrite a directory path',t=>{
  const {h}=fixture(t);
  mkdirSync(h.file);
  assert.equal(h.lookup('x').status,'error');
  assert.equal(h.append(create()),false);
});

test('engine binds history before transport, persists queued only on onEnqueued, and reconciles late Native facts',async t=>{
  const {h}=fixture(t);
  const now=Date.now(),state={instance:'host',windowKnown:true};
  let msg, hooks, reject;
  let queuePolled;
  const entered=new Promise(resolve=>{queuePolled=resolve;});
  const events=[];
  const host={configure(){},ready:async()=>state,show(m,options){msg=m;hooks=options;queuePolled();return new Promise((_res,rej)=>{reject=rej;});},
    control(){return true;},drainEvents(){return events.slice();},ackEvent(e){events.splice(events.indexOf(e),1);return true;}};
  const e=new NotificationEngine({ getConfig:()=>({}),history:h,host });
  const delivery=e.deliver('chat.completed',{sessionId:'s'});
  await entered;
  assert.equal(h.read()[0].deliveryState,'created');
  hooks.onEnqueued({id:msg.id,instance:'host',at:now});
  assert.equal(h.read()[0].deliveryState,'queued');
  assert.equal(h.read()[0].shown,false);
  reject(Error('missing acknowledgement'));
  assert.equal((await delivery).status,'failed');
  events.push({id:msg.id,instance:'host',type:'closed',ts:now+3},{id:msg.id,instance:'host',type:'shown',ts:now+2});
  await e.drain();
  assert.equal(h.read()[0].deliveryState,'failed');
  assert.equal(h.read()[0].shown,true);
  assert.equal(h.read()[0].closed,true);
  assert.equal(events.length,0);
});
