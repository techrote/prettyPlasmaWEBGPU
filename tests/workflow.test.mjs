// Actual event handlers and state validators, with controllable asynchronous file IO.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const app=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('const sim = {'));
const imports=app.slice(app.indexOf('// Export/Import'),app.indexOf('// PNG capture:'));
function importHarness(){
  const buttons=new Map(),readers=[],messages=[];
  let file,clears=0;
  const sim={icpPower:500,running:false};
  class Reader {
    static LOADING=1;
    constructor(){this.readyState=0;readers.push(this);}
    readAsText(f){this.file=f;this.readyState=1;if(f.throwRead)throw Error('Read unavailable');}
    abort(){this.aborted=true;this.readyState=2;this.onabort?.();}
    load(data){this.readyState=2;this.onload({target:{result:JSON.stringify(data)}});}
    fail(){this.readyState=2;this.error={message:'Disk read failed'};this.onerror?.();}
  }
  const document={getElementById(id){return {addEventListener(_event,fn){buttons.set(id,fn);}};},
    createElement(){return {click(){this.onchange?.({target:{files:file?[file]:[]}});}};}};
  const ctx=vm.createContext({document,sim,FileReader:Reader,Date,Blob,URL,setTimeout,
    showNotification:(...m)=>messages.push(m),validateProject:data=>{
      if(!Number.isFinite(data?.sim?.icpPower))throw Error('Invalid setting');
      return {...data.sim,running:false};
    },gpu:{chamber:{clearImpacts(){clears++;}}},syncUIFromSim(){},syncVisualUI(){},refreshEffects(){},setDimension(){}});
  vm.runInContext(imports,ctx);
  return {sim,readers,messages,get clears(){return clears;},select(f={size:2}){file=f;buttons.get('importProject')();return readers.at(-1);}};
}
test('latest project selection wins even when an aborted read completion was already queued',()=>{
  const h=importHarness(),old=h.select(),latest=h.select();
  latest.load({sim:{icpPower:2000}});old.load({sim:{icpPower:1000}});
  assert.equal(h.sim.icpPower,2000);assert.equal(h.clears,1);assert.equal(old.aborted,true);
  old.fail();assert.equal(h.messages.at(-1)[0],'PROJECT IMPORTED');
});
test('failed, oversized and cancelled project reads leave the active configuration intact',()=>{
  const h=importHarness();h.select().fail();
  assert.match(h.messages.at(-1)?.[0]||'',/IMPORT FAILED: Disk read failed/);
  const pending=h.select();h.select({size:1048577});pending.load({sim:{icpPower:3000}});
  assert.equal(pending.aborted,true);assert.equal(h.sim.icpPower,500);assert.equal(h.clears,0);
  assert.match(h.messages.at(-1)[0],/exceeds 1 MiB/);
  const count=h.messages.length;h.select(null);assert.equal(h.messages.length,count);
  h.select({size:2,throwRead:true});assert.match(h.messages.at(-1)[0],/Read unavailable/);
  h.select().abort();assert.equal(h.messages.at(-1)[0],'IMPORT CANCELLED');
  h.select().load({sim:{icpPower:'bad'}});assert.equal(h.sim.icpPower,500);
  assert.match(h.messages.at(-1)[0],/IMPORT FAILED: Invalid setting/);
});

const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
test('lesson search finds active and stashed draft text and labels results with the working title',()=>{
  const ctx=vm.createContext({structuredClone});vm.runInContext(scene,ctx);
  const gallery=JSON.parse(vm.runInContext('JSON.stringify(seedTeachingGallery())',ctx));
  const draft={...structuredClone(gallery.steps[0]),title:'Unpublished heliotron',notes:'Custom teacher demonstration'};
  function thumb(i){const title={textContent:''},tag={textContent:''};return {dataset:{stepIndex:String(i),captureKind:'2D preview'},classList:{toggle(){}},querySelector:s=>s==='span'?title:tag,setAttribute(k,v){this[k]=v;}};}
  const thumbs=gallery.steps.map((_,i)=>thumb(i));
  const elements={teachingStepList:{children:thumbs,classList:{toggle(){}}},teachingSearch:{value:'heliotron'},teachingDraftFilter:{checked:false},teachingCompactGallery:{checked:false},teachingBrowseCount:{},teachingNoMatches:{classList:{toggle(){}}}};
  Object.assign(ctx,{teachingGallery:gallery,teachingIndex:0,teachingDrafts:new Map(),teachEl:id=>elements[id],teachingReadDraft:()=>draft,teachingDraftIds:()=>new Set([draft.id])});
  vm.runInContext('teachingPresentation={};'+app.slice(app.indexOf('function teachingFilterThumbs('),app.indexOf('function teachingUXSync(')),ctx);
  vm.runInContext('teachingFilterThumbs()',ctx);
  assert.equal(elements.teachingBrowseCount.textContent,'1/22');assert.equal(thumbs[0].hidden,false);
  assert.match(thumbs[0].querySelector('span').textContent,/Unpublished heliotron/);assert.match(thumbs[0]['aria-label'],/draft/);
  ctx.teachingDrafts.set(draft.id,draft);ctx.teachingIndex=1;ctx.teachingReadDraft=()=>gallery.steps[1];
  elements.teachingSearch.value='Custom teacher';vm.runInContext('teachingFilterThumbs()',ctx);
  assert.equal(elements.teachingBrowseCount.textContent,'1/22');assert.equal(thumbs[0].hidden,false);
  elements.teachingSearch.value='missing';vm.runInContext('teachingFilterThumbs()',ctx);assert.equal(elements.teachingBrowseCount.textContent,'0/22');
});
