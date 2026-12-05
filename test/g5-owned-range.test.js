import test from 'node:test';
import assert from 'node:assert/strict';
import {stopOwnedProcess} from '../src/hostlink.js';

test('G5-C direct child exit cannot replace explicit managed-range proof',async()=>{
 let waits=0;
 const child={settled:true,exitCode:0,signalCode:null,waitForExit:async()=>{waits++;return false;}};
 assert.equal(await stopOwnedProcess(child,20),false);
 assert.equal(waits,1);
});

test('G5-C managed range stays active until explicit true, even after direct exit',async()=>{
 let terminated=0;
 const child={managedRange:true,rangeExited:false,settled:true,exitCode:0,terminate(){terminated++;},waitForExit:async()=>false};
 assert.equal(await stopOwnedProcess(child,20),false);
 assert.equal(terminated,1);
 child.waitForExit=async()=>true;
 assert.equal(await stopOwnedProcess(child,20),true);
});

test('G5-C rejected or nonboolean range wait never confirms exit',async()=>{
 for(const waitForExit of [async()=>undefined,async()=>({exited:true}),async()=>{throw Error('provider failure');}]){
  assert.equal(await stopOwnedProcess({settled:true,exitCode:0,waitForExit},20),false);
 }
});
