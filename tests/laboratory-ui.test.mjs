import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const app=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('const sim = {'));
test('panel positions retain a reachable title bar across shrink, drag extremes and invalid coordinates',()=>{
  const ctx=vm.createContext({});vm.runInContext(app.slice(app.indexOf('function boundedWindowPosition('),app.indexOf('function positionWindow(')),ctx);
  for(const [width,height,panel] of [[1920,1080,360],[1280,720,350],[480,800,360],[320,240,320],[160,120,320]])for(const [x,y] of [[-1000,-400],[9999,9999],[12,47],[NaN,Infinity]]){
    ctx.args=[x,y,panel,width,height,39,28];const [left,top]=vm.runInContext('boundedWindowPosition(...args)',ctx);
    assert.ok(Number.isFinite(left)&&Number.isFinite(top));assert.ok(left>=4&&top>=47);
    assert.ok(left<=Math.max(4,width-panel-4)&&top<=Math.max(47,height-56));
  }
  assert.deepEqual(Array.from(vm.runInContext('boundedWindowPosition(12,47,360,1280,900,39)',ctx)),[12,47]);
});
test('actual number commit and state handlers reject blank values, clamp bounds and keep allocation counts integral',()=>{
  const elements=new Map(),sim={icpPower:1200,particleCount:50000,trailLength:16,maskThickness:1.5,maskRemain:.5,flows:{ar:50},recipeMode:'si_deep'};
  const ctx=vm.createContext({sim,PROCESS_INPUT_IDS:new Set(),settleProcessInputs(){},clamp:(x,a,b)=>Math.max(a,Math.min(b,x)),document:{getElementById(id){if(!elements.has(id))elements.set(id,{value:''});return elements.get(id);}}});
  vm.runInContext(app.slice(app.indexOf('const NUMERIC_UI_ALIASES='),app.indexOf("document.querySelectorAll('input[type=number]:not([readonly])').forEach"))+
    app.slice(app.indexOf('function updateSimFromUI('),app.indexOf('// Select handlers')),ctx);
  function commit(id,value,min,max){const e={id,value:String(value),valueAsNumber:value,min:String(min),max:String(max)};ctx.input=e;vm.runInContext('commitNumberControl(input)',ctx);return e;}
  assert.equal(commit('icpPower',9999,0,3000).value,'3000');assert.equal(sim.icpPower,3000);assert.equal(elements.get('icpPowerR').value,'3000');
  assert.equal(commit('icpPower',NaN,0,3000).value,'3000');assert.equal(sim.icpPower,3000);
  assert.equal(commit('particleCount',1234.5,1000,500000).value,'1235');assert.equal(sim.particleCount,1235);
  assert.equal(commit('trailLength',.5,1,64).value,'1');assert.equal(sim.trailLength,1);
  assert.equal(commit('maskThick',2,.1,10).value,'2');assert.equal(sim.maskRemain,1,'prior mask wear must survive a numeric edit');
  assert.equal(commit('flowAr',999,0,300).value,'300');assert.equal(sim.flows.ar,300);assert.equal(sim.recipeMode,'custom');
  ctx.input={id:'icpPower',value:'0',valueAsNumber:0,min:'0',max:'3000',disabled:true};vm.runInContext('commitNumberControl(input)',ctx);assert.equal(sim.icpPower,3000);
});
