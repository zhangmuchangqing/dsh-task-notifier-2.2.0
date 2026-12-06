/** Compatibility CLI facade: success means an actual paint receipt, not process spawn. */
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { HostLink,HOST_EXE,DATA_DIR } from './hostlink.js';
import { loadConfig } from './config.js';
import { ensureSoundFiles } from './sound.js';
export const PLATFORM=process.platform;
let link;
// The shipped CLI must obey the same managed-owner boundary as the plugin Runtime:
// a raw spawn cannot prove the Helper process range exited. DSH_NOTIFIER_ALLOW_RAW_SPAWN=1
// is the single explicit, documented escape hatch.
const cliRequiresManaged = PLATFORM==='win32' && process.env.DSH_NOTIFIER_ALLOW_RAW_SPAWN!=='1';
function getLink(){return link||(link=new HostLink({root:join(DATA_DIR,'cli-'+process.pid),requireManagedProcess:cliRequiresManaged}));}
export function buildCommand(){return PLATFORM==='win32'?{platform:PLATFORM,cmd:HOST_EXE,args:[],description:'Native notification host'}:null;}
export async function notify(opts={}){
 const host=getLink(),cfg=loadConfig({trigger:{mode:'always'},sound:{enabled:opts.sound===true},appearance:{theme:'dark',followTheme:false}});host.configure(cfg);
 if(process.env.DSH_NOTIFIER_DRY_RUN==='1')return {code:0,dryRun:true,shown:false};
 const id=randomUUID(),severity=['success','error','warn','info'].includes(opts.severity)?opts.severity:'info';
 const ms=Number.isFinite(opts.timeoutMs)?Math.max(3000,Math.min(120000,opts.timeoutMs)):8000;
 const sounds=opts.sound===true?ensureSoundFiles(join(host.root,'cache','sound')):{};
 const receipt=await host.show({id,key:id,title:String(opts.title||'DSH'),detail:String(opts.message||''),meta:'手动测试',severity,durationMs:ms,soundFile:sounds[severity]||'',triggerMode:'always',isTest:1,respectQuiet:0,quietWhenFocused:0});
 return {code:receipt.shown?0:1,...receipt};
}
export const notifySync=notify;
export const notificationState=()=>link?.readState()||null;
export const disposeNotifications=async()=>{if(link)await link.dispose();};
