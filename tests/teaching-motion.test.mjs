import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const core=fs.readFileSync(new URL('../src/teaching/core.js',import.meta.url),'utf8');
const ui=fs.readFileSync(new URL('../src/teaching/ui.js',import.meta.url),'utf8');
test('a changed reduced-motion preference settles an existing camera at its target and never restarts animation',()=>{
  const state={stops:0,syncs:[]},physical={mode:'rf',phase:45},destination=[1.2,.3,260,5];
  const ctx=vm.createContext({teachingPresentation:{orbit:[0,.1,330,0],physical},
    teachingCameraTransition:{from:[0,.1,330,0],to:destination,start:0,duration:550},
    referenceStop(){state.stops++;},referenceSyncInputs(p){state.syncs.push(p);}});
  vm.runInContext(core.slice(core.indexOf('function teachingCameraPose('),core.indexOf('function teachingProjectPoint(')),ctx);
  vm.runInContext(ui.slice(ui.indexOf('function teachingMotionPreferenceChanged('),ui.indexOf('function initTeachingUI(')),ctx);
  vm.runInContext('teachingAdvanceCamera(100)',ctx);assert.notDeepEqual(ctx.teachingPresentation.orbit,destination);
  vm.runInContext('teachingMotionPreferenceChanged({matches:false})',ctx);assert.notEqual(ctx.teachingCameraTransition,null);assert.equal(state.stops,0);
  vm.runInContext('teachingMotionPreferenceChanged({matches:true})',ctx);
  assert.equal(ctx.teachingCameraTransition,null);assert.deepEqual(ctx.teachingPresentation.orbit,destination);assert.notEqual(ctx.teachingPresentation.orbit,destination);
  assert.equal(state.stops,1);assert.ok(state.syncs.every(p=>p===physical));assert.deepEqual(physical,{mode:'rf',phase:45});
  vm.runInContext('teachingMotionPreferenceChanged({matches:false});teachingAdvanceCamera(200)',ctx);
  assert.equal(ctx.teachingCameraTransition,null);assert.deepEqual(ctx.teachingPresentation.orbit,destination);assert.equal(state.stops,1);
  ctx.teachingPresentation=null;vm.runInContext('teachingMotionPreferenceChanged({matches:true})',ctx);assert.equal(state.stops,2);
});
