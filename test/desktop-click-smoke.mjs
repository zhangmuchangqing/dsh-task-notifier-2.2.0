import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,existsSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {HostLink,RUNTIME_DIR,parseKv} from '../src/hostlink.js';
import {managedLauncher} from '../src/managed-process.js';
import {rawManagedLauncher} from './managed-spawn-fixture.mjs';
import {normalize} from '../src/config.js';
const current=parseKv(readFileSync(join(RUNTIME_DIR,'state.kv'),'utf8'));
assert.equal(current.windowKnown,'1');
const root=mkdtempSync(resolve('test-results/desktop-click-'));
const h=new HostLink({root,exe:resolve(process.env.DSH_TEST_HOST_EXE||'bin/dsh-notifier-host.exe'),spawnProcess:managedLauncher({spawn:rawManagedLauncher()})});
const report={};
try {
 h.configure(normalize({sound:{enabled:false}}));
 const s=await h.ready();
 const id='desktop-click-smoke';
 const r=await h.show({id,key:id,title:'打开验证',detail:'短时自动测试',severity:'success',durationMs:20000,isTest:1,triggerMode:'always'},{expectedInstance:s.instance});
 assert.ok(r.shown);h.ackReceipt(r);
 report.before=parseKv(readFileSync(join(root,'state.kv'),'utf8'));
 console.log('Before click:',JSON.stringify(report.before));
 const proc=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',resolve('../_probe/notifier-click-smoke.ps1'),'-Notifier',String(s.pid),'-Target',current.dshHwnd],{stdio:'inherit',timeout:12000});
 if(proc.error)throw proc.error;assert.equal(proc.status,0);
 for(let i=0;i<30;i++){
  const action=h.drainEvents().find(x=>x.id===id&&/^(opened|open-failed)$/.test(x.type));
  if(action){report.action=action;console.log('Native click receipt:',action.type);break;}
  if(i===29)throw Error('No click receipt');await delay(30);
 }
 report.after=parseKv(readFileSync(join(root,'state.kv'),'utf8'));
 if(existsSync(join(root,'host-error.log')))report.errors=readFileSync(join(root,'host-error.log'),'utf8');
 console.log('After click:',JSON.stringify(report.after));if(report.errors)console.log(report.errors);
 assert.equal(report.action.type,'opened');
} finally {
 writeFileSync('test-results/desktop-click-latest.json',JSON.stringify(report,null,2));
 await h.dispose();rmSync(root,{recursive:true,force:true});
}
