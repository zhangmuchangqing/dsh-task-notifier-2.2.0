#!/usr/bin/env node
/** Manual desktop test. Holds its owned native process until close/timeout; never fire-and-forget claims. */
import { setTimeout as delay } from 'node:timers/promises';
import { notify,notificationState,disposeNotifications } from '../src/notifier.js';
const opts={title:'DSH 通知测试',message:'这是一条手动测试通知。',severity:'success',timeoutMs:8000,sound:false};
try{
 const args=process.argv.slice(2);
 for(let i=0;i<args.length;i++){
  const a=args[i];
  if(a==='--title')opts.title=args[++i];
  else if(a==='--message'||a==='-m')opts.message=args[++i];
  else if(a==='--severity')opts.severity=args[++i];
  else if(a==='--timeout')opts.timeoutMs=Number(args[++i]);
  else if(a==='--sound')opts.sound=true;
  else if(a==='--wait'){/* retained for compatibility; native lifetime always awaited */}
  else if(a==='--help'||a==='-h'){console.log('node bin/notify.js --title "测试" --message "内容" [--sound] [--timeout 8000] [--severity success|error|warn|info]');process.exit(0);}
  else throw Error('Unknown option: '+a);
 }
 if(typeof opts.title!=='string'||typeof opts.message!=='string'||!Number.isFinite(opts.timeoutMs)||opts.timeoutMs<3000||opts.timeoutMs>120000)throw Error('Invalid title/message/duration');
 const result=await notify(opts);
 if(result.dryRun)console.log('Dry run only; no desktop display requested.');
 else{
  if(!result.shown)throw Error(result.reason||'No native paint receipt');
  console.log('Native painted notification:',result.id);
  const until=Date.now()+opts.timeoutMs+10000;
  while(Date.now()<until){if(notificationState()?.cards===0)break;await delay(100);}
 }
}catch(e){console.error(e.message);process.exitCode=1;}
finally{await disposeNotifications();}
