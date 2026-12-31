/** DSH integration: durable events, live configuration, owner API and owned cleanup. */
import { createRuntimeLog, createTempMaintenance } from './storage-maintenance.js';
import { join } from 'node:path';
import { loadConfig } from './config.js';
import { createConfigStore } from './config-store.js';
import { createWindowsProcessPathInspector } from './helper-supervisor.js';
import { History } from './history.js';
import { managedLauncher } from './managed-process.js';
import { HostLink,DATA_DIR,RUNTIME_DIR } from './hostlink.js';
import { createWindowsAclVerifier } from './acl-verifier.js';
import { ensureSoundFiles } from './sound.js';
import { NotificationEngine } from './engine.js';
import { EventRouter } from './events.js';
import { NavigationBroker,registerNavigationBridge } from './navigation.js';
import { registerSettingsBridge } from './settings-bridge.js';
import { oneLine } from './message.js';
import { randomUUID } from 'node:crypto';
import { ActionJournal } from './action-journal.js';
function service(ctx,name){try{return ctx.get(name);}catch{return undefined;}}
export function createRuntime(ctx,readConfig,{dataDir=DATA_DIR,host:providedHost,history:providedHistory}={}){
 const lifetime=new AbortController();let stopped=false,started=false,disposal;
 // Runtime generation: fences replay of action requests recorded before this process started.
 const epoch={generation:randomUUID(),startedAt:Date.now(),helperInstance:null};const off=[];let ticking=false;let lastConfig='';let prewarming=false, prewarmDelay=500, prewarmAt=0;
 const getConfig=()=>loadConfig(readConfig());
 const runtimeLog=createRuntimeLog(join(dataDir,'logs','events.log'),()=>getConfig().advanced.logLevel!=='off');
 const {log}=runtimeLog;
 const navigation=new NavigationBroker({knownSession:id=>!!service(ctx,'sessions')?.get(id)});
 const processOwner=service(ctx,'subprocess');
 // A raw spawn has no managed range: a Helper that outlives the Runtime cannot be
 // proven dead, and direct-child exit says nothing about descendants. Fail closed
 // unless the deployment explicitly accepts the unmanaged boundary.
 const requireManagedProcess = process.platform === 'win32' && process.env.DSH_NOTIFIER_ALLOW_RAW_SPAWN !== '1';
 const host=providedHost||new HostLink({root:RUNTIME_DIR,navigationSupported:()=>navigation.available,
  log, aclVerifier: providedHost ? undefined : createWindowsAclVerifier(),
  profileContext: service(ctx,'profileContext'),
  requireManagedProcess,
  ...(processOwner?{spawnProcess:managedLauncher(processOwner), processPathInspector:createWindowsProcessPathInspector(processOwner)}:{})});
 const currentHostState=()=>host.readVerifiedState ? host.readVerifiedState() : host.readState();
 const maintenance=createTempMaintenance(host.root,{report:log});
 let maintenanceAt=0;
 const history=providedHistory||new History(join(dataDir,'notifications-v2.jsonl'),getConfig().advanced.historyLimit,{legacyFile:join(dataDir,'notifications.jsonl')});
 const sounds=ensureSoundFiles(join(host.root,'cache','sound'));
 sounds.wood=ensureSoundFiles(join(host.root,'cache','sound','wood'),'wood');
 const actionJournal=new ActionJournal(join(dataDir,'actions-v1'),{report:log});
 // NotificationEngine is the single recovery authority; duplicate recovery here would hide failures.
 const configStore=createConfigStore({getEntry:()=>ctx.fiber?.entry,getEditor:()=>service(ctx,'configEditor'),readConfig});
 const engine=new NotificationEngine({getConfig,history,host,sounds,log,epoch,actionJournal,
  onOpenRequested:(row,attempt)=>navigation.request(row,attempt),
  persistMute:async(sessionId,attempt)=>{
   const result=await configStore.mute(sessionId,{...attempt,signal:attempt.signal,deadline:attempt.deadline});
   if(result.ok)return {ok:true};
   const reason=result.error?.code || 'operation-refused';
   return {ok:false,reason,retryable:reason==='retryable'};
  }});
 const router=new EventRouter({engine,getTitle:session=>service(ctx,'sessionTitle')?.get(session),log,
  isSessionCurrent:session=>service(ctx,'sessions')?.get(session.id)===session});
 function catchLog(p,action){void Promise.resolve(p).catch(error=>log(action,{message:oneLine(error?.message,160)}));}
 function addOff(fn){if(typeof fn==='function')off.push(fn);}
 function start(){
  if(started||stopped)return;started=true;
  addOff(ctx.on('session/event',(session,event)=>{
   if(stopped)return;
   catchLog(router.accept(session,event),'session-observer-error');
  }));
  addOff(ctx.on('session/disposed',session=>{if(!stopped)router.disposeSession(session);}));
  if(typeof ctx.inject==='function'){
   ctx.inject(['connection'],child=>{
    const releaseApi=registerSettingsBridge(child,callbacks);
    const releaseNavigation=registerNavigationBridge(child,navigation);
    child.effect(()=>async()=>{await releaseApi();await releaseNavigation();});
   });
  }
  const pulse=setInterval(()=>{if(!ticking){ticking=true;void tick().catch(error=>log('runtime-tick-error',{message:oneLine(error.message,160)})).finally(()=>{ticking=false;});}},500);
  pulse.unref?.();off.push(()=>clearInterval(pulse));catchLog(tick(),'runtime-start-error');
 }
 async function tick(){
  if(stopped)return;
  const cfg=getConfig();const signature=JSON.stringify([cfg,navigation.available]);
  if(signature!==lastConfig){host.configure(cfg);lastConfig=signature;log('config-applied',{mode:cfg.trigger.mode});}
  await engine.drain();
  if(!stopped&&Date.now()>=maintenanceAt){maintenanceAt=Date.now()+60000;maintenance.tick();try{actionJournal.prune({before:Date.now()-30*24*60*60*1000});}catch(error){log('action-journal-maintenance-failed',{code:error.code||'journal-error'});}}
  if(stopped)return;
  if(cfg.enabled&&cfg.advanced.residentHost&&!prewarming&&!currentHostState()&&Date.now()>=prewarmAt){
   prewarming=true;
   void host.ready(lifetime.signal).then(()=>{prewarmDelay=500;prewarmAt=0;},error=>{
    prewarmAt=Date.now()+prewarmDelay;prewarmDelay=Math.min(prewarmDelay*2,30000);
    if(!stopped)log('host-prewarm-error',{code:oneLine(error?.code||'host-unavailable',80)});
   }).finally(()=>{prewarming=false;});
  }
  // Read-time migration keeps V1 usable without a load-time write/recompose.
 }
 function resultOf(result){return {id:result.id,deliveryState:result.status,shown:result.shown===true||result.status==='shown',played:result.status==='played',reason:result.reason||''};}
 const callbacks={
  getConfig:configStore.snapshot,
  saveConfig:configStore.save,
  getStatus:()=>{const cfg=getConfig(),state=currentHostState();return {enabled:cfg.enabled,hostReady:!!state,platform:process.platform,
   focusState:state?.windowKnown?(state.foreground?'focused':'background'):'unknown',trayState:'unknown',
   soundAvailable:process.platform==='win32'&&cfg.sound.enabled&&cfg.sound.scheme!=='none',
   diagnostics:{logFault:runtimeLog.diagnostic(),helper:host.status?.(),
    lifecycle:host.lifecycleState?.()||'unknown',generation:epoch.generation,
    unknownActions:engine.unknownActions?.length||0},
   message:state?.windowKnown?'':'窗口状态尚不确定；不会猜测托盘状态。'};},
  getHistory:()=>history.read(),
  clearHistory:()=>({cleared:history.clear()}),
  testNotification:async({kind,soundOnly,signal})=>{
   if(soundOnly){if(typeof engine.testSound!=='function')return {ok:false,error:{code:'unavailable'}};return {ok:true,value:resultOf(await engine.testSound(kind,{signal}))};}
   const r=await engine.deliver(kind,{objectName:'通知提醒测试',workspace:'测试',error:kind.endsWith('failed')?'这是测试错误，不代表实际会话失败。':''},{force:true,signal});
   return {ok:true,value:resultOf(r)};
  },
  replayNotification:async({id,signal})=>{
   const old=history.read().find(r=>r.id===id);if(!old)return {ok:false,error:{code:'unavailable'}};
   const r=await engine.deliver(old.kind,{objectName:'重发测试 · '+old.object,workspace:old.workspace,sessionId:old.sessionId,taskId:old.taskId,error:old.detail},{force:true,signal});
   return {ok:true,value:resultOf(r)};
  }
 };
 function dispose(){
  if(disposal)return disposal;
  stopped=true;
  disposal=Promise.resolve().then(async()=>{
   lifetime.abort();router.dispose();navigation.dispose();
   epoch.helperInstance=null;
   for(const fn of off.splice(0)){try{await fn();}catch(error){log('observer-release-failed',{message:oneLine(error?.message,160)});}}
   await engine.dispose();
    actionJournal.close?.();
  });
  return disposal;
 }
 return {start,dispose,engine,router,host,history,navigation,callbacks};
}
