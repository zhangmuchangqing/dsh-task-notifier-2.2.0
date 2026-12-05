import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {HostLink,stringifyKv} from '../src/hostlink.js';

test('G5-B ACK preserves events changed after drain in every action binding field',t=>{
 const root=mkdtempSync(join(tmpdir(),'g5-event-binding-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const link=new HostLink({root,exe:join(root,'fixture.exe'),platform:'test'});
 mkdirSync(join(root,'events'));
 const original={id:'card',instance:'fixture-instance',type:'open-request',ts:'1000',attemptId:'a'.repeat(32),sessionId:'session-a',deadline:'2000',action:'open'};
 const name='1000-fixture.kv',file=join(root,'events',name);
 for(const [field,value] of [['attemptId','b'.repeat(32)],['sessionId','session-b'],['deadline','2001'],['action','mute'],['ok','1']]){
  writeFileSync(file,stringifyKv(original));
  const [event]=link.drainEvents();assert.ok(event);
  writeFileSync(file,stringifyKv({...original,[field]:value}));const changed=readFileSync(file,'utf8');
  assert.equal(link.ackEvent(event),false,field);assert.equal(readFileSync(file,'utf8'),changed);
 }
 writeFileSync(file,stringifyKv(original));const [event]=link.drainEvents();
 assert.equal(link.ackEvent(event),true);assert.equal(existsSync(file),false);
 assert.equal(link.ackEvent(event),true,'duplicate ACK is idempotent for absent owned filename');
});
