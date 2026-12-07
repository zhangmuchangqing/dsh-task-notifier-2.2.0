import * as fs from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { resolve, join } from 'node:path';

const SCHEMA = 1;
const MAX_RECORD_BYTES = 4096;
const MAX_RECORDS = 10000;
const ACTIONS = new Set(['open','mute']);
const STATES = new Set(['prepared','claimed','started','result-ready','applied','unknown','refused']);
const safeString = (v,n=160) => typeof v === 'string' && v.length <= n ? v : '';
const validTime = v => Number.isSafeInteger(v) && v > 0;
const validToken = v => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

export class ActionJournalError extends Error {
  constructor(code,message,details={}) { super(message); this.name='ActionJournalError'; this.code=code; this.details=details; }
}
const hashKey = key => createHash('sha256').update(key).digest('hex');
function validateRecord(value,key){
  return !!value && typeof value==='object' && !Array.isArray(value) && value.schemaVersion===SCHEMA
    && value.key===key && /^[0-9a-f]{64}$/.test(value.key) && ACTIONS.has(value.action) && STATES.has(value.state)
    && safeString(value.attemptId,32) && /^[0-9a-f]{32}$/.test(value.attemptId)
    && safeString(value.instance,128) && safeString(value.generation,128)
    && validTime(value.deadline) && validTime(value.createdAt) && validTime(value.updatedAt)
    && (value.revision===undefined || (Number.isSafeInteger(value.revision)&&value.revision>0))
    && (value.claimOwner===undefined || safeString(value.claimOwner,128))
    && (value.claimToken===undefined || validToken(value.claimToken))
    && ((value.claimOwner===undefined)===(value.claimToken===undefined))
    && (value.claimAt===undefined || validTime(value.claimAt))
    && (value.startedAt===undefined || validTime(value.startedAt))
    && (value.resultAt===undefined || validTime(value.resultAt))
    && (value.appliedAt===undefined || validTime(value.appliedAt))
    && (value.unknownAt===undefined || validTime(value.unknownAt))
    && (value.error===undefined || safeString(value.error,160))
    && (value.outcome===undefined || (!!value.outcome && typeof value.outcome==='object' && !Array.isArray(value.outcome)));
}
function readOne(file,key,io){
  let fd;
  try{
    fd=io.openSync(file,'r');const st=io.fstatSync(fd);
    if(!st.isFile()||st.size>MAX_RECORD_BYTES)return {status:'error',code:'record-invalid'};
    const b=Buffer.alloc(st.size);let used=0;while(used<b.length){const n=io.readSync(fd,b,used,b.length-used,used);if(!n)break;used+=n;}
    const r=JSON.parse(b.subarray(0,used).toString('utf8'));return validateRecord(r,key)?{status:'ok',record:r}:{status:'error',code:'record-invalid'};
  }catch(e){return e.code==='ENOENT'?{status:'absent'}:{status:'error',code:e.code||'record-invalid'};}
  finally{if(fd!==undefined)try{io.closeSync(fd);}catch{}}
}
const copyRecord = record => record ? {...record,...(record.outcome?{outcome:{...record.outcome}}:{})} : null;

export class ActionJournal {
  constructor(root,{clock=Date.now,report=()=>{},maxRecords=MAX_RECORDS,io={}}={}){
    this.root=resolve(root);this.clock=clock;this.report=report;
    this.maxRecords=Math.min(MAX_RECORDS,Math.max(1,maxRecords));this.io={...fs,...io};
    this.initialized=false;this.records=new Map();this.rejected=[];this.recordCount=0;
  }
  initialize(){
    if(this.initialized)return this.records;
    this.io.mkdirSync(this.root,{recursive:true});let names;
    try{names=this.io.readdirSync(this.root).filter(n=>/^[0-9a-f]{64}\.json$/.test(n)).slice(0,this.maxRecords+1);}
    catch(e){throw new ActionJournalError('journal-read-failed','Action journal cannot be enumerated',{code:e.code});}
    const rejected=[];
    for(const n of names){
      const key=n.slice(0,64),r=readOne(join(this.root,n),key,this.io);
      if(r.status!=='ok'){
        rejected.push({file:n,code:r.code||'record-invalid'});
        continue;
      }
      this.records.set(key,r.record);
    }
    this.rejected=rejected.slice(0,64);this.recordCount=names.length;
    if(rejected.length)this.report('action-journal-record-rejected',{count:rejected.length,records:this.rejected});
    if(names.length>this.maxRecords)throw new ActionJournalError('journal-capacity','Action journal exceeds its record budget',{validRecords:this.records.size,rejected:rejected.length});
    this.initialized=true;return this.records;
  }
  keyFor({instance,attemptId,id}){
    if(!safeString(instance,128)||!/^[0-9a-f]{32}$/.test(attemptId||'')||!safeString(id,128))
      throw new ActionJournalError('journal-identity-invalid','Action journal identity is invalid');
    return hashKey(`${instance}:${id}:${attemptId}`);
  }
  fresh(key){
    this.initialize();const result=readOne(join(this.root,key+'.json'),key,this.io);
    if(result.status==='error')throw new ActionJournalError('journal-corrupt','Existing action journal record is invalid',{code:result.code});
    if(result.status==='absent'){this.records.delete(key);return null;}
    this.records.set(key,result.record);return copyRecord(result.record);
  }
  /** Reads disk each time; the in-memory map is an index, never an execution authority. */
  read(key){return this.fresh(key);}
  reserve(event,{generation,action}={}){
    this.initialize();const key=this.keyFor(event);
    if(!ACTIONS.has(action)||!validTime(Number(event.deadline)))
      throw new ActionJournalError('journal-record-invalid','Action journal record fields are invalid');
    this.prune();
    if(this.records.size>=this.maxRecords)throw new ActionJournalError('journal-capacity','Action journal has no space without removing unresolved actions');
    const now=this.clock(),record={schemaVersion:SCHEMA,key,instance:event.instance,id:event.id,attemptId:event.attemptId,
      action,generation:safeString(generation,128)||'unknown',deadline:Number(event.deadline),state:'prepared',revision:1,createdAt:now,updatedAt:now};
    const file=join(this.root,key+'.json'),lock=file+'.lock';let fd;
    try{
      fd=this.io.openSync(lock,'wx');
      const current=readOne(file,key,this.io);
      if(current.status==='ok'){this.records.set(key,current.record);return {created:false,record:copyRecord(current.record)};}
      if(current.status==='error')throw new ActionJournalError('journal-corrupt','Existing action journal record is invalid',{code:current.code});
      this.atomic(file,record);this.records.set(key,record);this.recordCount++;return {created:true,record:copyRecord(record)};
    }catch(e){
      if(e instanceof ActionJournalError)throw e;
      if(e.code==='EEXIST'){
        const current=readOne(file,key,this.io);
        if(current.status==='ok'){this.records.set(key,current.record);return {created:false,record:copyRecord(current.record)};}
      }
      throw new ActionJournalError('journal-write-failed','Action journal reservation could not be persisted',{code:e.code||'io-error'});
    }finally{if(fd!==undefined){try{this.io.closeSync(fd);}catch{}try{this.io.rmSync(lock,{force:true});}catch{}}}
  }
  /** Atomically grants the only execution claim for a prepared identity. */
  claim(key,{owner,action,deadline}={}){
    if(!safeString(owner,128))return {ok:false,record:this.fresh(key),reason:'owner-invalid'};
    const token=randomUUID(),now=this.clock();
    const result=this.updateLocked(key,current=>{
      if(current.state!=='prepared'||current.claimToken||current.action!==action||current.deadline!==Number(deadline)||current.deadline<=now)return null;
      return {...current,state:'claimed',claimOwner:owner,claimToken:token,claimAt:now};
    });
    return result.ok?{ok:true,record:copyRecord(result.record),token}:{ok:false,record:copyRecord(result.record),reason:result.reason||'claim-unavailable'};
  }
  updateLocked(key,transform){
    this.initialize();const file=join(this.root,key+'.json'),lock=file+'.lock';let fd;
    try{
      fd=this.io.openSync(lock,'wx');
      const latest=readOne(file,key,this.io);
      if(latest.status==='error')throw new ActionJournalError('journal-corrupt','Existing action journal record is invalid',{code:latest.code});
      if(latest.status!=='ok'){this.records.delete(key);return {ok:false,record:null,reason:'record-absent'};}
      const current=latest.record;this.records.set(key,current);
      const fields=transform(copyRecord(current));
      if(!fields)return {ok:false,record:copyRecord(current),reason:'state-or-owner-mismatch'};
      const updated={...current,...fields,revision:(current.revision||0)+1,updatedAt:this.clock()};
      if(!validateRecord(updated,key))throw new ActionJournalError('journal-record-invalid','Updated action journal record is invalid');
      this.atomic(file,updated);this.records.set(key,updated);return {ok:true,record:updated};
    }catch(e){
      if(e.code==='EEXIST')return {ok:false,record:this.fresh(key),reason:'journal-lock-busy'};
      this.report('action-journal-write-failed',{code:e.code||'io-error'});
      return {ok:false,record:null,reason:e.code||'journal-write-failed',error:e};
    }finally{if(fd!==undefined){try{this.io.closeSync(fd);}catch{}try{this.io.rmSync(lock,{force:true});}catch{}}}
  }
  markStarted(key,claimToken){
    const now=this.clock();
    return this.updateLocked(key,current=>{
      if(claimToken===undefined){
        // Compatibility path for old callers: a one-way state transition, never an idempotent grant.
        if(current.state!=='prepared'||current.claimToken)return null;
      }else if(current.state!=='claimed'||current.claimToken!==claimToken||current.deadline<=now)return null;
      return {state:'started',startedAt:now};
    }).ok;
  }
  markResult(key,outcome,claimToken){
    const at=this.clock();
    return this.updateLocked(key,current=>{
      // A claim is valid only while its action deadline is still open. Once the
      // lease expires, the result may describe a real external effect but cannot
      // become a durable success; recovery must fence it as unknown.
      if(current.state!=='started'||(claimToken!==undefined&&current.deadline<=at)||!this.owns(current,claimToken))return null;
      return {state:'result-ready',resultAt:at,outcome:{...this.publicOutcome(outcome),at}};
    }).ok;
  }
  markApplied(key,at,outcome,claimToken){
    if(!validTime(at))return false;
    return this.updateLocked(key,current=>{
      const now=this.clock();
      const legacyUnknown=current.state==='unknown'&&!current.claimToken;
      if((current.state!=='result-ready'&&!legacyUnknown)||(!legacyUnknown&&claimToken!==undefined&&current.deadline<=now)||(!legacyUnknown&&claimToken!==undefined&&at>=current.deadline)||!this.owns(current,claimToken))return null;
      return {state:'applied',appliedAt:at,outcome:{...this.publicOutcome(outcome),at:now,appliedAt:at}};
    }).ok;
  }
  owns(record,token){
    if(record.claimToken)return validToken(token)&&record.claimToken===token;
    return token===undefined;
  }
  /**
   * Returns a started claim to prepared after a provably side-effect-free failure.
   * Callers may only release when the business writer classified the failure as
   * retryable-before-handoff, so re-execution cannot repeat a committed effect.
   * Only the current claim owner may release, and only while the deadline is open.
   */
  release(key,claimToken){
    return this.updateLocked(key,current=>{
      if(current.state!=='started'||current.deadline<=this.clock()||!this.owns(current,claimToken))return null;
      return {state:'prepared',claimOwner:undefined,claimToken:undefined,claimAt:undefined,startedAt:undefined};
    }).ok;
  }
  /**
   * Terminal refusal with no committed effect (a native ok=0 ack for a released
   * claim whose retries were exhausted, or an admission refusal). Idempotent for
   * an identical terminal outcome so duplicate acks do not wedge the event drain.
   */
  markRefused(key,outcome){
    return this.updateLocked(key,current=>{
      if(current.state==='refused'){
        const next=this.publicOutcome(outcome),prev=current.outcome||{};
        return prev.status===next.status&&prev.reason===next.reason?{}:null;
      }
      if(current.state!=='prepared')return null;
      return {state:'refused',outcome:{...this.publicOutcome(outcome),at:this.clock()}};
    }).ok;
  }
  markUnknown(key,reason,claimToken){
    const current=this.fresh(key);
    if(!current||!['prepared','claimed','started','result-ready'].includes(current.state)||!this.owns(current,claimToken))return false;
    const error=safeString(reason,160)||'process-exit-unknown';
    return this.updateLocked(key,latest=>{
      if(!['prepared','claimed','started','result-ready'].includes(latest.state)||!this.owns(latest,claimToken))return null;
      return {state:'unknown',error,unknownAt:this.clock(),outcome:{reason:error,at:this.clock()}};
    }).ok;
  }
  recover(){
    this.initialize();const unknown=[];
    for(const key of [...this.records.keys()]){
      const current=this.fresh(key);
      if(!current||!['prepared','claimed','started','result-ready'].includes(current.state))continue;
      if(current.state==='result-ready'&&current.outcome&&current.outcome.status!=='unknown')continue;
      const token=current.claimToken;
      if(this.markUnknown(key,'previous-generation-recovery',token)){unknown.push(this.fresh(key));continue;}
      const latest=this.fresh(key);
      if(latest&&['prepared','claimed','started','result-ready'].includes(latest.state)){
        throw new ActionJournalError('journal-recovery-failed','Unresolved action could not be durably fenced during recovery',{key,state:latest.state});
      }
      if(latest?.state==='unknown'&&latest.error==='previous-generation-recovery')unknown.push(latest);
    }
    return unknown;
  }
  publicOutcome(o){
    if(!o||typeof o!=='object')return {status:'unknown'};
    const status=o.ok===true?'succeeded':o.ok===false?'failed':'unknown';
    const stage=['navigation-submitted','mute-committed',''].includes(o.stage)?o.stage:'';
    const reason=/^[a-z][a-z0-9-]{0,79}$/.test(o.reason||'')?o.reason:'';
    return {status,stage,reason};
  }
  /** Bound disk use: never discard an unresolved or concurrently updated record. */
  prune({before=this.clock()-30*24*60*60*1000}={}){
    this.initialize();let removed=0;
    for(const [key,cached] of [...this.records]){
      // 'unknown' is an unresolved safety fact. It is never auto-deleted; only an
      // explicit resolution (applied) makes it eligible again.
      if(!['applied','refused'].includes(cached.state))continue;
      const file=join(this.root,key+'.json'),lock=file+'.lock';let fd;
      try{
        fd=this.io.openSync(lock,'wx');const latest=readOne(file,key,this.io);
        if(latest.status!=='ok')continue;
        const current=latest.record;
        if(current.revision!==cached.revision||current.updatedAt!==cached.updatedAt||current.state!==cached.state){this.records.set(key,current);continue;}
        const terminalAt=Number(current.outcome?.appliedAt||current.outcome?.at||0);
        if(!['applied','refused'].includes(current.state)||terminalAt<=0||terminalAt>=before)continue;
        this.io.rmSync(file);this.records.delete(key);removed++;
      }catch(e){if(e.code!=='EEXIST')this.report('action-journal-prune-failed',{code:e.code||'io-error'});}
      finally{if(fd!==undefined){try{this.io.closeSync(fd);}catch{}try{this.io.rmSync(lock,{force:true});}catch{}}}
    }
    this.recordCount=Math.max(0,this.recordCount-removed);return removed;
  }
  status(){this.initialize();let unresolved=0,unknown=0;for(const r of this.records.values()){if(['prepared','claimed','started','result-ready'].includes(r.state))unresolved++;if(r.state==='unknown')unknown++;}return {records:this.records.size,unresolved,unknown};}
  close(){return {closed:true};}
  atomic(file,value){
    const tmp=file+'.tmp-'+randomUUID();let fd;
    try{
      fd=this.io.openSync(tmp,'wx');this.io.writeFileSync(fd,JSON.stringify(value)+'\n','utf8');
      this.io.fsyncSync(fd);this.io.closeSync(fd);fd=undefined;this.io.renameSync(tmp,file);
    }finally{if(fd!==undefined)try{this.io.closeSync(fd);}catch{}try{this.io.rmSync(tmp,{force:true});}catch{}}
  }
}
