import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=name=>fs.readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
const ui=read('reference/ui.js'),start=ui.indexOf('  // The pointer-based plots have equivalent keyboard sampling controls.'),end=ui.indexOf("  document.addEventListener('visibilitychange'",start);
const handlersSource=ui.slice(start,end),world=read('reference/world.js');
const sweepLine=world.split('\n').find(line=>line.startsWith('const FARADAY_SWEEP_VALUES='));
function harness(overrides={}){
  const handlers=new Map(),events=[];
  const context=vm.createContext({teachEl:id=>({getAttribute:()=>id,setAttribute(){},addEventListener(name,handler){assert.equal(name,'keydown');handlers.set(id,handler);}}),
    referenceSurveyProfile:p=>({step:p.profileAxis==='normal'?5:15}),physicalReferenceRender:()=>events.push('render'),referenceAnnounceSelection:()=>events.push('selection'),teachingQueueRecovery:()=>events.push('recovery')});
  vm.runInContext(read('teaching/core.js')+'\n'+read('reference/survey.js')+'\n'+sweepLine+'\n'+handlersSource,context);
  vm.runInContext('teachingPresentation={physical:physicalReferenceDefault("")}',context);
  const physical=vm.runInContext('teachingPresentation.physical',context);Object.assign(physical,{enabled:true,probeU:0,probeV:0,offset:0,profileAxis:'u',faradaySweep:'radius'},overrides);
  return {physical,events,context,press(id,options={}){let prevented=false,stopped=false;handlers.get(id)({key:'ArrowRight',...options,preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});return {prevented,stopped};}};
}
test('every keyboard sampling route schedules recovery after its actual selection changes',()=>{
  const routes=['physicalRefB','physicalRefE','physicalRefHeat','physicalRefScalar','physicalRefProfile','physicalRefAtlas','physicalRefFluxSweep','physicalRefEmfSweep'];
  for(const id of routes){
    const h=harness(),before=JSON.stringify(h.physical);assert.deepEqual(h.press(id),{prevented:true,stopped:true});
    assert.notEqual(JSON.stringify(h.physical),before,id);assert.deepEqual(h.events,['render','selection','recovery'],id);
  }
  for(const profileAxis of ['u','v','normal']){
    const h=harness({profileAxis}),before=JSON.stringify(h.physical);h.press('physicalRefProfile');assert.notEqual(JSON.stringify(h.physical),before);assert.equal(h.events.at(-1),'recovery');
  }
  for(const faradaySweep of ['radius','height','tilt']){
    const h=harness({faradaySweep}),before=JSON.stringify(h.physical);h.press('physicalRefFluxSweep');assert.notEqual(JSON.stringify(h.physical),before);assert.equal(h.events.at(-1),'recovery');
  }
});
test('unsupported or modified keys and unavailable sweep state do not schedule recovery',()=>{
  for(const options of [{key:'Tab'},{key:'Enter'},{altKey:true},{ctrlKey:true},{metaKey:true},{shiftKey:true}]){
    const h=harness(),before=JSON.stringify(h.physical);assert.deepEqual(h.press('physicalRefB',options),{prevented:false,stopped:false});assert.equal(JSON.stringify(h.physical),before);assert.deepEqual(h.events,[]);
  }
  const noSweep=harness({faradaySweep:'none'});noSweep.press('physicalRefFluxSweep');assert.deepEqual(noSweep.events,[]);
  const noPresentation=harness();vm.runInContext('teachingPresentation=null',noPresentation.context);noPresentation.press('physicalRefB');assert.deepEqual(noPresentation.events,[]);
});
