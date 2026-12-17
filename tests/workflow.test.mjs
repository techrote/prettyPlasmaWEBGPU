// Actual event handlers and state validators, with controllable asynchronous file IO.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const app=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('const sim = {'));
const imports=app.slice(app.indexOf('// Export/Import'),app.indexOf('// PNG capture:'));
const History=new Function(fs.readFileSync(new URL('../models/process-history.js',import.meta.url),'utf8')+';return PlasmaHistory;')();
function importHarness(){
  const buttons=new Map(),readers=[],messages=[];
  let file,clears=0,resets=0;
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
  const ctx=vm.createContext({document,sim,FileReader:Reader,Date,Blob,URL,setTimeout,processHistory:History.create(),
    showNotification:(...m)=>messages.push(m),validateProject:data=>{
      if(!Number.isFinite(data?.sim?.icpPower))throw Error('Invalid setting');
      return {...data.sim,running:false};
    },gpu:{chamber:{clearImpacts(){clears++;}}},settleProcessInputs(){},resetProcessTiming(){resets++;},syncUIFromSim(){},syncVisualUI(){},refreshEffects(){},setDimension(){}});
  vm.runInContext(imports,ctx);
  return {sim,readers,messages,get clears(){return clears;},get resets(){return resets;},select(f={size:2}){file=f;buttons.get('importProject')();return readers.at(-1);}};
}
test('latest project selection wins even when an aborted read completion was already queued',()=>{
  const h=importHarness(),old=h.select(),latest=h.select();
  latest.load({sim:{icpPower:2000}});old.load({sim:{icpPower:1000}});
  assert.equal(h.sim.icpPower,2000);assert.equal(h.clears,1);assert.equal(h.resets,1);assert.equal(old.aborted,true);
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

function sessionHarness(){
  const ctx=vm.createContext({structuredClone,TextEncoder});vm.runInContext(scene,ctx);
  const run=expression=>JSON.parse(vm.runInContext('JSON.stringify('+expression+')',ctx));
  const data=run("(()=>{const gallery=seedTeachingGallery(),draft=structuredClone(gallery.steps[0]);draft.title='';draft.notes='Unfinished teacher notes';draft.physical.gauss=true;return {schema:TEACHING_SESSION_SCHEMA,gallery,drafts:[draft],selected:gallery.steps[0].id};})()");
  return {ctx,run,data,validate:value=>{ctx.data=value;return run('validateTeachingSession(data)');}};
}
test('session backups preserve unfinished drafts, selected lesson and saved gallery as detached data',()=>{
  const h=sessionHarness(),before=structuredClone(h.data),copy=h.validate(h.data);
  assert.deepEqual(copy,before);copy.drafts[0].physical.gauss=false;
  assert.deepEqual(h.data,before);
  h.ctx.data=h.data;
  assert.deepEqual(h.run('teachingParseSession(teachingSessionText(data))'),before);
  assert.ok(!Object.hasOwn(copy,'sim')&&!Object.hasOwn(copy,'history')&&!Object.hasOwn(copy,'thumbnail'));
});
test('session parser rejects foreign selection, duplicate/malformed drafts and invalid rendering settings atomically',()=>{
  const h=sessionHarness(),before=structuredClone(h.data);
  const changes=[
    x=>x.schema='prettyplasma.teaching-session/999',x=>x.selected='foreign',x=>x.sim={},
    x=>x.drafts.push(structuredClone(x.drafts[0])),x=>x.drafts[0].id='foreign',
    x=>x.drafts[0].physical.phase=999,x=>x.drafts[0].orbit[2]=0,x=>x.drafts[0].layers.coil='yes',
    x=>x.drafts[0].title='x'.repeat(97),x=>x.drafts[0].unexpected=true,x=>x.drafts={},
    x=>x.gallery.steps[0].title='',x=>x.drafts[0].annotations.push({layer:'coil',text:'duplicate'})
  ];
  for(const change of changes){const data=structuredClone(before);change(data);assert.throws(()=>h.validate(data));}
  assert.deepEqual(h.data,before);
  h.ctx.text=' '.repeat(h.run('TEACHING_FILE_LIMITS.session.bytes')+1);assert.throws(()=>h.run('teachingParseSession(text)'),/4 MiB/);
  h.ctx.text='漢'.repeat(Math.ceil(h.run('TEACHING_FILE_LIMITS.session.bytes')/3));assert.throws(()=>h.run('teachingParseSession(text)'),/4 MiB/);
});
test('session migration uses the embedded gallery version for saved steps and draft settings',()=>{
  const h=sessionHarness(),legacy=structuredClone(h.data);legacy.gallery.schema='prettyplasma.gallery/10';
  const omitted=h.run('PHYSICAL_V11_FIELDS');
  for(const step of [...legacy.gallery.steps,...legacy.drafts])for(const key of omitted)delete step.physical[key];
  const next=h.validate(legacy);
  assert.equal(next.gallery.schema,'prettyplasma.gallery/11');assert.equal(next.drafts[0].title,'');assert.equal(next.drafts[0].physical.gauss,false);
});

const recovery=app.split('// plasma-teaching-recovery:start')[1].split('// plasma-teaching-recovery:end')[0];
function recoveryHarness(initial={}){
  const h=sessionHarness(),ctx=h.ctx,elements=new Map(),store=new Map(Object.entries(initial)),writes=[],timers=new Map(),windowListeners=new Map(),notifications=[];
  let nextTimer=0,failWrite=false,remembered=0;
  const el=id=>{if(!elements.has(id))elements.set(id,{id,checked:false,disabled:false,value:'',textContent:'',listeners:{},addEventListener(k,fn){this.listeners[k]=fn;},click(){this.onclick?.();}});return elements.get(id);};
  Object.assign(ctx,{teachEl:el,teachingGallery:structuredClone(h.data.gallery),teachingDrafts:new Map(h.data.drafts.map(d=>[d.id,structuredClone(d)])),selected:h.data.selected,teachingImportGeneration:0,presentationMode:'teaching',teachingPresenting:false,showNotification:(message,type)=>notifications.push({message,type}),teachingLiveThumbs:new Map(),teachingThumbCache:new Map(),
    localStorage:{getItem:k=>store.get(k)??null,setItem(k,v){if(failWrite)throw Error('Storage quota exceeded');store.set(k,v);writes.push([k,v]);},removeItem:k=>store.delete(k)},
    setTimeout(fn){const id=++nextTimer;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),
    teachingSnapshot:()=>({gallery:structuredClone(ctx.teachingGallery),drafts:[...ctx.teachingDrafts],id:ctx.selected}),
    teachingRemember:()=>remembered++,teachingApply:i=>{ctx.selected=ctx.teachingGallery.steps[i].id;},teachingFocusAfterChange(){},
    document:{addEventListener(){}},window:{addEventListener(name,fn){windowListeners.set(name,fn);}},canvas3D:{addEventListener(){}}});
  vm.runInContext(recovery,ctx);vm.runInContext('initTeachingRecovery()',ctx);
  return {...h,el,store,writes,timers,notifications,get remembered(){return remembered;},failWrites(){failWrite=true;},event:(name,event)=>windowListeners.get(name)?.(event),call:expr=>vm.runInContext(expr,ctx)};
}
const recoveryKey='prettyplasma.teaching-recovery/1',recoveryPref='prettyplasma.teaching-recovery-enabled/1';
test('an enabled browser recovery never overwrites an existing session before explicit restore',()=>{
  const base=sessionHarness().data;base.gallery.title='Preserved prior workspace';
  const raw=JSON.stringify(base),h=recoveryHarness({[recoveryKey]:raw,[recoveryPref]:'1'});
  assert.equal(h.el('teachingRecoveryEnabled').checked,true);assert.equal(h.call('teachingRecoveryWrite()'),false);
  assert.equal(h.writes.length,0);assert.equal(h.store.get(recoveryKey),raw);
  h.el('teachingRecoveryRestore').click();assert.equal(h.ctx.teachingGallery.title,'Preserved prior workspace');
  assert.equal(h.ctx.teachingDrafts.get(base.selected).title,'');assert.equal(h.remembered,1);
  assert.equal(h.call('teachingRecoveryWrite()'),true);assert.equal(h.writes.length,0);
});
test('recovery coalesces input bursts and reports quota failures without discarding drafts',()=>{
  const h=recoveryHarness({[recoveryPref]:'1'});
  for(let i=0;i<100;i++)h.call('teachingQueueRecovery()');
  assert.equal(h.timers.size,1);for(const fn of h.timers.values())fn();h.timers.clear();
  assert.equal(h.writes.length,1);const saved=h.store.get(recoveryKey);
  assert.equal(h.call('teachingRecoveryWrite()'),true);assert.equal(h.writes.length,1);
  h.ctx.teachingDrafts.get(h.ctx.selected).notes='New notes after saved copy';h.failWrites();
  assert.equal(h.call('teachingRecoveryWrite()'),false);assert.equal(h.store.get(recoveryKey),saved);
  assert.equal(h.ctx.teachingDrafts.get(h.ctx.selected).notes,'New notes after saved copy');
  assert.match(h.el('teachingRecoveryStatus').textContent,/Recovery not saved.*quota/);
  assert.deepEqual(h.notifications,[],'editor recovery feedback uses its existing status');
  h.ctx.teachingPresenting=true;assert.equal(h.call('teachingRecoveryWrite()'),false);
  assert.deepEqual(h.notifications,[{message:h.el('teachingRecoveryStatus').textContent,type:'error'}]);
  assert.equal(h.store.get(recoveryKey),saved);assert.equal(h.ctx.teachingDrafts.get(h.ctx.selected).title,'');
});
test('external recovery changes are detected before writing and malformed recovery is rejected without applying it',()=>{
  const h=recoveryHarness({[recoveryPref]:'1'});h.call('teachingRecoveryWrite()');
  h.store.set(recoveryKey,'{broken');const before=JSON.stringify(h.ctx.teachingGallery);
  assert.equal(h.call('teachingRecoveryWrite()'),false);assert.equal(h.store.get(recoveryKey),'{broken');
  assert.match(h.el('teachingRecoveryStatus').textContent,/Another tab/);
  h.el('teachingRecoveryRestore').click();assert.equal(JSON.stringify(h.ctx.teachingGallery),before);assert.equal(h.remembered,0);
  assert.match(h.el('teachingRecoveryStatus').textContent,/Recovery rejected/);
  h.el('teachingRecoveryDelete').click();assert.equal(h.store.has(recoveryKey),false);assert.equal(h.store.has(recoveryPref),false);
  assert.equal(h.el('teachingRecoveryEnabled').checked,false);assert.equal(h.call('teachingRecoveryWrite()'),false);
  assert.equal(JSON.stringify(h.ctx.teachingGallery),before);
});
test('external recovery opt-out cancels queued writes and cannot be bypassed before its event arrives',()=>{
  for(const deliverEvent of [false,true]){
    const h=recoveryHarness({[recoveryPref]:'1'});h.call('teachingRecoveryWrite()');
    h.ctx.teachingDrafts.get(h.ctx.selected).notes='Keep this local draft';h.call('teachingQueueRecovery()');assert.equal(h.timers.size,1);
    h.store.delete(recoveryPref);h.store.delete(recoveryKey);
    if(deliverEvent)h.event('storage',{key:recoveryPref});
    else assert.equal(h.call('teachingRecoveryWrite()'),false);
    assert.equal(h.el('teachingRecoveryEnabled').checked,false);assert.equal(h.timers.size,0);
    assert.equal(h.call('teachingRecoveryWrite()'),false);assert.equal(h.store.has(recoveryKey),false);
    assert.equal(h.ctx.teachingDrafts.get(h.ctx.selected).notes,'Keep this local draft');
    assert.match(h.el('teachingRecoveryStatus').textContent,/turned off in another tab/);
  }
});
test('external copy deletion pauses this tab until its user explicitly enables recovery again',()=>{
  const h=recoveryHarness({[recoveryPref]:'1'});h.call('teachingRecoveryWrite()');h.store.delete(recoveryKey);
  h.event('storage',{key:recoveryKey});assert.equal(h.el('teachingRecoveryEnabled').checked,false);
  h.call('teachingQueueRecovery()');assert.equal(h.timers.size,0);assert.equal(h.store.has(recoveryKey),false);
  h.event('storage',{key:recoveryPref});assert.equal(h.el('teachingRecoveryEnabled').checked,false,'external enable is not local consent');
  const enabled=h.el('teachingRecoveryEnabled');enabled.checked=true;enabled.onchange();
  assert.equal(h.timers.size,1);assert.equal(h.call('teachingRecoveryWrite()'),true);assert.equal(h.store.has(recoveryKey),true);
});
