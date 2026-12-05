import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
const results=resolve('test-results'); mkdirSync(results,{recursive:true});
const label=process.argv[2]==='optimized'?'native-optimized':'native-baseline';
const root=mkdtempSync(join(results,label+'-'));
for(const n of ['queue','ctrl','events'])mkdirSync(join(root,n));
writeFileSync(join(root,'config.kv'),'width=380\ntheme=dark\nsound=0\nidleMinutes=10\n');
const child=spawn(resolve(label==='native-optimized'?'bin/dsh-notifier-host.exe':'bin/dsh-notifier-diagnostic.exe'),[root],{stdio:'inherit',windowsHide:true});
let exited=false; child.on('exit',()=>{exited=true;});
const observations=[]; const start=performance.now();
function state(){try{return readFileSync(join(root,'state.kv'),'utf8');}catch{return '';}}
async function waitUntil(fn,ms){const end=performance.now()+ms;do{if(fn())return true;if(exited)throw Error('Host exited');await delay(100);}while(performance.now()<end);return false;}
try {
 const ready=await waitUntil(()=>state().includes('pumpCount='),30000);
 observations.push({stage:'ready',elapsedMs:Math.round(performance.now()-start),ready,state:state()});
 const post=performance.now();
 const tmp=join(root,'queue','one.kv');
 writeFileSync(tmp,'id=diagnostic-one\nkey=diagnostic-one\nseverity=info\ntitle=DSH diagnostic\ndetail=Queue latency test (automatic close)\nmeta=isolated test\ndurationMs=3000\n');
 const shown=await waitUntil(()=>state().includes('cards=1'),30000);
 observations.push({stage:'posted',elapsedMs:Math.round(performance.now()-post),shown,queued:existsSync(tmp),state:state()});
 await delay(1500);
 observations.push({stage:'heartbeat',state:state()});
} finally {
 writeFileSync(join(root,'ctrl','exit.kv'),'type=exit\n');
 await Promise.race([once(child,'exit'),delay(20000)]);
 if(!exited){child.kill();await once(child,'exit');}
 const report=join(results,label+'.json'); writeFileSync(report,JSON.stringify({root,observations},null,2));
 console.log('Report:',report);
}
