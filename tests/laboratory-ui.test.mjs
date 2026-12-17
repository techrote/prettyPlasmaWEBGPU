import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const app=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('const sim = {'));
test('panel positions retain the complete bounded body across shrink, drag extremes and invalid coordinates',()=>{
  const ctx=vm.createContext({});vm.runInContext(app.slice(app.indexOf('function boundedWindowPosition('),app.indexOf('function positionWindow(')),ctx);
  for(const [width,height,panel,panelHeight] of [[1920,1080,360,410],[1280,720,350,420],[480,800,360,600],[320,240,302,180],[160,120,320,180]])for(const [x,y] of [[-1000,-400],[9999,9999],[12,47],[NaN,Infinity]]){
    ctx.args=[x,y,panel,width,height,39,panelHeight];const [left,top]=vm.runInContext('boundedWindowPosition(...args)',ctx);
    assert.ok(Number.isFinite(left)&&Number.isFinite(top));assert.ok(left>=4&&top>=47);
    assert.ok(left<=Math.max(4,width-panel-4)&&top<=Math.max(47,height-panelHeight-4));
  }
  assert.deepEqual(Array.from(vm.runInContext('boundedWindowPosition(12,47,360,1280,900,39)',ctx)),[12,47]);
  assert.deepEqual(Array.from(vm.runInContext('boundedWindowPosition(440,160,360,1280,900,39,410)',ctx)),[440,160],'fitting desktop positions remain unchanged');
  assert.deepEqual(Array.from(vm.runInContext('boundedWindowPosition(12,520,302,320,640,167,457)',ctx)),[12,179],'narrow process body stays above the viewport edge');
});
test('focused panel controls reveal within their own scroll bounds without moving unrelated focus',()=>{
  const document={activeElement:null},ctx=vm.createContext({document});
  vm.runInContext(app.slice(app.indexOf('function revealWindowFocus('),app.indexOf('function raiseWindow(')),ctx);
  let layout={left:400,top:500,width:20,height:20},visible=true,inside=true;
  const body={clientLeft:1,clientTop:1,clientWidth:200,clientHeight:100,scrollWidth:600,scrollHeight:700,scrollLeft:0,scrollTop:0,
    contains:element=>inside&&element===focused,getBoundingClientRect:()=>({left:10,top:20})};
  const focused={getClientRects:()=>visible?[1]:[],getBoundingClientRect(){
    const left=11+layout.left-body.scrollLeft,top=21+layout.top-body.scrollTop;return {left,top,right:left+layout.width,bottom:top+layout.height};
  }};
  document.activeElement=focused;ctx.win={querySelector:()=>body};
  const reveal=()=>vm.runInContext('revealWindowFocus(win)',ctx);
  const assertVisible=()=>{
    const r=focused.getBoundingClientRect();assert.ok(r.left>=13&&r.right<=209&&r.top>=23&&r.bottom<=119,JSON.stringify(r));
    assert.ok(body.scrollLeft>=0&&body.scrollLeft<=400&&body.scrollTop>=0&&body.scrollTop<=600);assert.equal(document.activeElement,focused);
  };
  reveal();assertVisible();const once=[body.scrollLeft,body.scrollTop];reveal();assert.deepEqual([body.scrollLeft,body.scrollTop],once,'visible focus must not drift');
  layout={left:30,top:40,width:20,height:20};reveal();assertVisible();
  body.clientHeight=45;reveal();const r=focused.getBoundingClientRect();assert.ok(r.top>=23&&r.bottom<=64,'shrinking only the body must reveal focus');
  body.clientHeight=100;body.scrollTop=400;layout={left:30,top:410,width:20,height:20};
  vm.runInContext('revealScrollFocus(win.querySelector(),40)',ctx);
  const inset=focused.getBoundingClientRect();assert.ok(inset.top>=63&&inset.bottom<=119,'sticky-header space is excluded from the visible body');
  layout={left:body.scrollLeft-20,top:body.scrollTop-20,width:300,height:200};const oversized=[body.scrollLeft,body.scrollTop];reveal();assert.deepEqual([body.scrollLeft,body.scrollTop],oversized,'an oversized target spanning the visible area must remain stable');
  layout={left:500,top:600,width:20,height:20};
  for(const state of ['outside','hidden','collapsed']){
    inside=state!=='outside';visible=state!=='hidden';body.clientHeight=state==='collapsed'?0:45;
    const before=[body.scrollLeft,body.scrollTop];reveal();assert.deepEqual([body.scrollLeft,body.scrollTop],before,state+' focus must not change scrolling');
  }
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
