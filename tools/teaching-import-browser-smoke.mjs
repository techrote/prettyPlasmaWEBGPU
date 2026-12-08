// Actual file inputs with deliberately reordered File.text promises. This
// qualifies latest-selection and failure behavior across both teaching formats.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';
if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP teaching import browser smoke: set CHROME_BIN');process.exit(0);
}
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const browser=await launchBrowser({file,initScript:'window.requestAnimationFrame=()=>1;window.cancelAnimationFrame=()=>{};'}),run=browser.evaluate;
const evidence={scope:'Real Canvas page and File/DataTransfer input events; selected reads deliberately delayed or rejected to expose completion order; no GPU/performance claim',
  browser:browser.version.product,htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex')};
try{
  await browser.until(()=>run("document.readyState==='complete'&&typeof teachingParseGallery==='function'"));
  evidence.imports=await run(`(async()=>{
    teachingSetMode('teaching');const simBefore=JSON.stringify(sim),rows=[],pending=new Map(),handlers=new Map(),originalText=File.prototype.text,originalHandlers=new Map();let sequence=0,delayedReadsObserved=0;
    const inputs={gallery:document.getElementById('teachingFile'),session:document.getElementById('teachingSessionFile')};
    for(const [kind,input] of Object.entries(inputs)){
      const original=input.onchange;originalHandlers.set(input,original);
      input.onchange=event=>{const name=event.target.files?.[0]?.name,task=original(event);if(name)handlers.set(name,task);return task;};
    }
    File.prototype.text=function(){const request=pending.get(this.name);if(request){request.reads++;return request.promise;}return originalText.call(this);};
    const gallery=title=>{const value=seedTeachingGallery();value.title=title;value.steps=[value.steps[0]];return value;};
    const payload=(kind,title)=>{
      const saved=gallery(title);if(kind==='gallery')return teachingGalleryText(saved);
      const draft=structuredClone(saved.steps[0]);draft.title='';draft.notes='Working draft in '+title;
      return teachingSessionText({schema:TEACHING_SESSION_SCHEMA,gallery:saved,drafts:[draft],selected:draft.id});
    };
    const select=(kind,text,delayed=false)=>{
      const name='selection-'+(++sequence)+'-'+kind+'.json',input=inputs[kind];
      if(delayed){const request={text,reads:0};request.promise=new Promise((resolve,reject)=>{request.resolve=()=>resolve(text);request.reject=()=>reject(Error('Delayed disk failure '+name));});pending.set(name,request);}
      const transfer=new DataTransfer();transfer.items.add(new File([text],name,{type:'application/json'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
      if(delayed){if(pending.get(name).reads!==1)throw Error('Selected file did not reach the controlled read boundary');delayedReadsObserved++;}
      return {name,kind,cleared:input.value==='',done:()=>handlers.get(name),finish:async reject=>{const request=pending.get(name);reject?request.reject():request.resolve();await handlers.get(name);pending.delete(name);}};
    };
    const state=()=>JSON.stringify(teachingSessionSnapshot()),statuses=()=>JSON.stringify([document.getElementById('teachingStatus').textContent,document.getElementById('teachingRecoveryStatus').textContent]);
    try{
      // Both same-type and cross-type newest selections must own success/errors.
      for(const oldKind of ['gallery','session'])for(const newKind of ['gallery','session'])for(const failOld of [false,true]){
        const label=oldKind+'→'+newKind+(failOld?' late error':' late success'),old=select(oldKind,payload(oldKind,'Older '+label),true),latest=select(newKind,payload(newKind,'Latest '+label));
        await latest.done();const expected=state(),messages=statuses();await old.finish(failOld);
        rows.push({case:label,latestApplied:teachingGallery.title==='Latest '+label,olderIgnored:state()===expected,oldStatusIgnored:statuses()===messages,fileInputsCleared:old.cleared&&latest.cleared,drafts:teachingDrafts.size,expectedDrafts:newKind==='session'?1:0});
      }
      // A newer invalid selection still supersedes a previously pending read.
      for(const oldKind of ['gallery','session'])for(const newKind of ['gallery','session'])for(const failure of ['invalid JSON','oversized']){
        const baseline=select('session',payload('session','Preserved before '+oldKind+' '+newKind+' '+failure));await baseline.done();
        const expected=state(),old=select(oldKind,payload(oldKind,'Must not replace rejected '+failure),true);
        const text=failure==='invalid JSON'?'{':' '.repeat(TEACHING_FILE_LIMITS[newKind].bytes+1),latest=select(newKind,text);await latest.done();
        const message=document.getElementById(newKind==='gallery'?'teachingStatus':'teachingRecoveryStatus').textContent,messages=statuses();await old.finish(false);
        rows.push({case:oldKind+'→'+newKind+' newer '+failure,rejected:/import rejected:/.test(message),limitMessage:failure!=='oversized'||message.endsWith(TEACHING_FILE_LIMITS[newKind].message),statePreserved:state()===expected,oldStatusIgnored:statuses()===messages,fileInputsCleared:old.cleared&&latest.cleared});
      }
      for(const kind of ['gallery','session']){
        const baseline=select('session',payload('session','Preserved mode change '+kind));await baseline.done();const expected=state();
        const old=select(kind,payload(kind,'Must not apply after leaving Teaching'),true);teachingSetMode('laboratory');teachingSetMode('teaching');await old.finish(false);
        rows.push({case:kind+' interrupted by mode change',statePreserved:state()===expected,mode:presentationMode});
      }
      for(const kind of ['gallery','session']){
        const recovered=JSON.parse(payload('session','Explicitly recovered '+kind));
        localStorage.setItem(TEACHING_RECOVERY_KEY,teachingSessionText(recovered));teachingRecoveryRead();
        const old=select(kind,payload(kind,'Must not replace recovery'),true);document.getElementById('teachingRecoveryRestore').click();const expected=state(),messages=statuses();await old.finish(false);
        rows.push({case:kind+' interrupted by recovery restore',recoveryApplied:teachingGallery.title==='Explicitly recovered '+kind,statePreserved:state()===expected,oldStatusIgnored:statuses()===messages});
      }
      // Cancelling a picker selects no replacement file and does not invalidate
      // the already chosen file. This matches the laboratory import contract.
      for(const kind of ['gallery','session']){
        const old=select(kind,payload(kind,'Chosen before empty picker '+kind),true),generation=teachingImportGeneration;
        const input=inputs[kind];input.files=new DataTransfer().files;input.dispatchEvent(new Event('change',{bubbles:true}));const stillCurrent=teachingImportGeneration===generation;await old.finish(false);
        rows.push({case:kind+' empty selection',stillCurrent,chosenFileApplied:teachingGallery.title==='Chosen before empty picker '+kind});
      }
      return {rows,simUnchanged:JSON.stringify(sim)===simBefore,pending:pending.size,delayedReadsObserved};
    }finally{File.prototype.text=originalText;for(const [input,handler] of originalHandlers)input.onchange=handler;}
  })()`);
  evidence.errors=browser.errors;
  // Preserve complete bad responses before reporting any regression.
  fs.writeFileSync('plasma-teaching-import-browser.json',JSON.stringify(evidence,null,2)+'\n');
  assert.equal(evidence.imports.rows.length,22);assert.equal(evidence.imports.pending,0);assert.equal(evidence.imports.simUnchanged,true);
  assert.equal(evidence.imports.delayedReadsObserved,22);
  for(const row of evidence.imports.rows){
    for(const [key,value] of Object.entries(row))if(typeof value==='boolean')assert.equal(value,true,row.case+': '+key);
    if('expectedDrafts' in row)assert.equal(row.drafts,row.expectedDrafts,row.case);
    if('mode' in row)assert.equal(row.mode,'teaching',row.case);
  }
  assert.deepEqual(evidence.errors,[]);
  console.log('PASS 22 delayed gallery/session selection, stale success/error, invalid/oversized replacement, mode/recovery cancellation and empty-picker cases without process mutation');
}finally{await browser.close();}
