// Genuine offline Chromium/Canvas workflow witness. GPU hardware is not exercised.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const chrome=[process.env.CHROME_BIN,process.env.CHROMIUM_BIN,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean)
  .find(bin=>spawnSync(bin,['--version'],{encoding:'utf8',timeout:5000}).status===0);
if(!chrome){if(process.env.REQUIRE_BROWSER==='1')throw Error('No browser executable');console.log('SKIP workflow browser smoke: no Chromium');process.exit(0);}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-workflow-'));
const child=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+dir,
  '--window-size=1280,900','--no-first-run','--no-default-browser-check','--disable-background-networking','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=15000){const end=Date.now()+ms;while(Date.now()<end){const result=await fn();if(result)return result;await sleep(50);}throw Error('Workflow browser witness timed out');}
let ws,id=0;const pending=new Map(),errors=[];
const evidence={scope:'Actual offline Chromium Canvas UI, file imports, local browser storage and reload; not WebGPU or hardware performance',htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),browser:spawnSync(chrome,['--version'],{encoding:'utf8'}).stdout.trim()};
try{
  const active=await until(()=>{try{return fs.readFileSync(path.join(dir,'DevToolsActivePort'),'utf8');}catch{return null;}});
  const targets=await (await fetch('http://127.0.0.1:'+active.split('\n')[0]+'/json/list')).json();
  ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  ws.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    if(message.id){const item=pending.get(message.id);if(item){pending.delete(message.id);clearTimeout(item.timer);message.error?item.reject(Error(JSON.stringify(message.error))):item.resolve(message.result);}}
    if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description??message.params.exceptionDetails.text);
  });
  function call(method,params={}){return new Promise((resolve,reject)=>{const n=++id,timer=setTimeout(()=>{pending.delete(n);reject(Error('CDP timeout '+method));},20000);pending.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}));});}
  async function run(expression){const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);return result.result.value;}
  await call('Runtime.enable');await call('Page.enable');
  await call('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true});"});
  await call('Page.navigate',{url:pathToFileURL(file).href});
  const ready=()=>run("document.readyState==='complete'&&typeof teachingRecoveryWrite==='function'&&document.getElementById('status').textContent.includes('Canvas mode')");
  await until(ready);
  // Laboratory controls remain reachable and report the values actually applied.
  evidence.laboratory=await run(`(()=>{
    const panel=document.getElementById('rfPanel'),body=panel.querySelector('.window-body');panel.style.left='-1000px';panel.style.top='-400px';body.style.display='none';
    document.getElementById('layoutReset').click();const rect=panel.getBoundingClientRect();
    const reset=rect.left>=4&&rect.top>=document.getElementById('mainbar').offsetHeight&&body.style.display!=='none';
    document.getElementById('hidePanels').click();const hidden=windows.every(id=>document.getElementById(id).style.display==='none')&&[...document.querySelectorAll('#dock button')].every(b=>b.dataset.open==='false'&&b.getAttribute('aria-pressed')==='false');
    document.getElementById('hidePanels').click();const shown=windows.every(id=>document.getElementById(id).style.display!=='none')&&[...document.querySelectorAll('#dock button')].every(b=>b.dataset.open==='true'&&b.getAttribute('aria-pressed')==='true');
    const edit=(id,value)=>{const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'));return e.value;};
    const bounded=edit('icpPower','9999')==='3000'&&sim.icpPower===3000,blank=edit('icpPower','')==='3000'&&sim.icpPower===3000;
    const integer=edit('particleCount','1234.5')==='1235'&&sim.particleCount===1235;validateProject({schema:PROJECT_SCHEMA,sim});
    const defaults=document.getElementById('biasFreq').value===document.getElementById('biasFreqR').value&&document.getElementById('targetDepth').value===document.getElementById('targetDepthR').value;
    Object.assign(sim,structuredClone(initialSim));if(typeof resetProcessTiming==='function')resetProcessTiming();syncUIFromSim();syncVisualUI();
    setWindowVisible('rfPanel',true);return {reset,hidden,shown,bounded,blank,integer,defaults};
  })()`);
  assert.ok(Object.values(evidence.laboratory).every(Boolean),JSON.stringify(evidence.laboratory));
  evidence.resizedPanel=await run("(()=>{const w=document.getElementById('turbPanel');w.style.height='500px';const full=w.offsetHeight,button=w.querySelector('[data-minimize]');button.click();const folded=w.offsetHeight,announced=button.getAttribute('aria-expanded')==='false';button.click();return {full,folded,restored:w.offsetHeight,announced};})()");
  assert.equal(evidence.resizedPanel.full,500);assert.ok(evidence.resizedPanel.folded<=32&&evidence.resizedPanel.announced);assert.equal(evidence.resizedPanel.restored,500);
  await call('Accessibility.enable');const dom=await call('DOM.getDocument');
  evidence.accessibleNames={};
  for(const selector of ['#icpPower','#turbDensity','#rfPanel [data-minimize]','#showDensity','#preset-rf','#preset-gas','#preset-wafer','#preset-turb']){
    const node=await call('DOM.querySelector',{nodeId:dom.root.nodeId,selector});
    const tree=await call('Accessibility.getPartialAXTree',{nodeId:node.nodeId,fetchRelatives:false});
    const name=tree.nodes.find(n=>!n.ignored)?.name?.value||'';assert.ok(name.trim(),selector+' has no accessible name');evidence.accessibleNames[selector]=name;
  }
  const bar=await run("(()=>{const r=document.querySelector('#rfPanel .titlebar').getBoundingClientRect();return {x:r.left+70,y:r.top+14};})()");
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:bar.x,y:bar.y,button:'left',clickCount:1});
  await run('new Promise(requestAnimationFrame)');
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0,button:'left',buttons:1});
  await run('new Promise(requestAnimationFrame)');
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:0,y:0,button:'left',clickCount:1});
  const clamped=await run("(()=>{const r=document.getElementById('rfPanel').getBoundingClientRect();return {x:r.left,y:r.top,min:document.getElementById('mainbar').offsetHeight+8};})()");
  assert.equal(clamped.x,4);assert.equal(clamped.y,clamped.min);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  assert.equal(await run("document.getElementById('rfPanel').offsetLeft"),clamped.x+8);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Home',code:'Home',windowsVirtualKeyCode:36});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Home',code:'Home',windowsVirtualKeyCode:36});
  const touchStart=await run("(()=>{const r=document.querySelector('#rfPanel .titlebar').getBoundingClientRect();return {x:r.left+70,y:r.top+14,left:document.getElementById('rfPanel').offsetLeft,top:document.getElementById('rfPanel').offsetTop};})()");
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touchStart.x,y:touchStart.y,id:1}]});
  await run('new Promise(requestAnimationFrame)');
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touchStart.x+50,y:touchStart.y+40,id:1}]});
  await run('new Promise(requestAnimationFrame)');
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const touchEnd=await run("(()=>{const r=document.getElementById('rfPanel').getBoundingClientRect();return {x:r.left,y:r.top};})()");
  assert.equal(touchEnd.x,touchStart.left+50);assert.equal(touchEnd.y,touchStart.top+40);
  evidence.panelInput={clampedPointer:true,keyboardMove:true,homeReset:touchStart.left===12,touchMove:true};
  assert.equal(evidence.panelInput.homeReset,true);
  evidence.presetSemantics=await run(`(()=>{
    const reserved=['physics','process','perf'].map(group=>{const e=document.getElementById('preset-'+group),button=document.querySelector('[data-panel-load="'+group+'"]'),before=JSON.stringify(sim);button.click();return e.disabled&&button.disabled&&JSON.stringify(sim)===before;});
    const gas=document.getElementById('preset-gas'),rows=[];
    for(const [name,mode] of [['SiO2 etch','sio2'],['Si3N4 etch','sin'],['PR strip','pr_strip'],['Chamber clean','clean']]){
      Object.assign(sim,structuredClone(initialSim));gas.value=name;document.querySelector('[data-panel-load="gas"]').click();document.getElementById('toggleRF').click();document.getElementById('startProcess').click();
      rows.push({name,mode:sim.recipeMode,blocked:!sim.running,labelled:gas.selectedOptions[0].textContent.includes('VISUAL ONLY'),expected:mode});
    }
    const prompt=window.prompt;window.prompt=()=> 'Saved clean demonstration';try{document.querySelector('[data-panel-save="gas"]').click();}finally{window.prompt=prompt;}
    sim.recipeMode='custom';document.querySelector('[data-panel-load="gas"]').click();const savedClass=sim.recipeMode==='clean'&&gas.selectedOptions[0].textContent.includes('VISUAL ONLY');
    const flow=document.getElementById('flowSF6');flow.value='100';flow.dispatchEvent(new Event('change'));const manual=sim.recipeMode==='custom';
    Object.assign(sim,structuredClone(initialSim));if(typeof resetProcessTiming==='function')resetProcessTiming();syncUIFromSim();syncVisualUI();rememberLook();return {reserved,rows,savedClass,manual};
  })()`);
  assert.ok(evidence.presetSemantics.reserved.every(Boolean)&&evidence.presetSemantics.savedClass&&evidence.presetSemantics.manual);
  assert.ok(evidence.presetSemantics.rows.every(r=>r.mode===r.expected&&r.blocked&&r.labelled),JSON.stringify(evidence.presetSemantics));
  const processBefore=await run("JSON.stringify({rfOn:sim.rfOn,running:sim.running,icpPower:sim.icpPower,flows:sim.flows,orbit:sim.orbit,dimension:sim.dimension})");
  await run("teachingSetMode('teaching');true");
  evidence.search=await run(`(()=>{
    const title=document.getElementById('teachingEditTitle'),search=document.getElementById('teachingSearch'),count=()=>document.getElementById('teachingBrowseCount').textContent;
    title.value='Heliotron working draft';title.dispatchEvent(new Event('input',{bubbles:true}));search.value='heliotron';search.dispatchEvent(new Event('input'));
    const active=count()==='1/22';title.value='Toroidal workshop';title.dispatchEvent(new Event('input',{bubbles:true}));const refreshed=count()==='0/22';
    search.value='toroidal';search.dispatchEvent(new Event('input'));document.getElementById('teachingNext').click();
    const stashed=count()==='1/22'&&document.querySelector('.teaching-thumb[data-step-id="anatomy"] span').textContent.includes('Toroidal workshop');
    document.getElementById('teachingSearchClear').click();title.value='';title.dispatchEvent(new Event('input',{bubbles:true}));
    document.getElementById('teachingEditNotes').value='An unfinished title must survive backup and reload';document.getElementById('teachingEditNotes').dispatchEvent(new Event('input',{bubbles:true}));
    return {active,refreshed,stashed};
  })()`);
  assert.ok(Object.values(evidence.search).every(Boolean),JSON.stringify(evidence.search));
  const exported=await run(`(async()=>{let blob;const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
    URL.createObjectURL=b=>{blob=b;return create.call(URL,b);};HTMLAnchorElement.prototype.click=function(){};
    try{document.getElementById('teachingSessionExport').click();return JSON.parse(await blob.text());}finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}})()`);
  assert.equal(exported.schema,'prettyplasma.teaching-session/1');assert.equal(exported.drafts.length,2);assert.equal(exported.selected,'quartz');assert.equal(exported.drafts.find(x=>x.id==='quartz').title,'');
  assert.equal(exported.gallery.steps[0].title,'Chamber anatomy');
  await run("(()=>{const e=document.getElementById('teachingRecoveryEnabled');e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
  const raw=await until(()=>run("localStorage.getItem(TEACHING_RECOVERY_KEY)"));assert.deepEqual(JSON.parse(raw),exported);
  await call('Page.reload');await until(ready);await run("teachingSetMode('teaching');document.getElementById('teachingEditTitle').value='New unsaved session after reload';document.getElementById('teachingEditTitle').dispatchEvent(new Event('input',{bubbles:true}));true");
  await sleep(900);assert.equal(await run("localStorage.getItem(TEACHING_RECOVERY_KEY)"),raw,'startup or editing overwrote protected recovery');
  evidence.recovery=await run(`(()=>{
    document.getElementById('teachingRecoveryRestore').click();
    const restored=teachingGallery.steps[teachingIndex].id==='quartz'&&document.getElementById('teachingEditTitle').value===''&&teachingDrafts.get('anatomy').title==='Toroidal workshop';
    document.getElementById('teachingUndo').click();const undone=document.getElementById('teachingEditTitle').value==='New unsaved session after reload';
    document.getElementById('teachingRedo').click();const redone=document.getElementById('teachingEditTitle').value===''&&teachingDrafts.get('anatomy').title==='Toroidal workshop';
    const e=document.getElementById('teachingRecoveryEnabled');e.checked=false;e.dispatchEvent(new Event('change'));
    return {restored,undone,redone,automaticOff:!e.checked};
  })()`);
  assert.ok(Object.values(evidence.recovery).every(Boolean),JSON.stringify(evidence.recovery));
  async function importSession(data){return run(`(()=>{const e=document.getElementById('teachingSessionFile'),d=new DataTransfer();d.items.add(new File([${JSON.stringify(JSON.stringify(data))}],'session.json',{type:'application/json'}));e.files=d.files;e.dispatchEvent(new Event('change'));return true;})()`);}
  const invalid=structuredClone(exported);invalid.drafts[0].physical.phase=999;
  const beforeInvalid=await run("teachingSessionText(teachingSessionSnapshot())");await importSession(invalid);
  await until(()=>run("document.getElementById('teachingRecoveryStatus').textContent.includes('import rejected')"));
  assert.equal(await run("teachingSessionText(teachingSessionSnapshot())"),beforeInvalid);
  const replacement=structuredClone(exported);replacement.gallery.title='Imported workshop';replacement.selected='anatomy';
  await importSession(replacement);await until(()=>run("teachingGallery.title==='Imported workshop'&&teachingGallery.steps[teachingIndex].id==='anatomy'"));
  assert.equal(await run("document.getElementById('teachingEditTitle').value"),'Toroidal workshop');
  evidence.imports={invalidAtomic:true,fileRoundTrip:true};
  evidence.quota=await run(`(()=>{
    const previous=localStorage.getItem(TEACHING_RECOVERY_KEY),set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){if(k===TEACHING_RECOVERY_KEY)throw new DOMException('Storage quota exceeded','QuotaExceededError');return set.call(this,k,v);};
    try{const enabled=document.getElementById('teachingRecoveryEnabled');enabled.checked=true;enabled.dispatchEvent(new Event('change'));document.getElementById('teachingEditNotes').value='Not yet backed up';teachingRecoveryFlush();
      return {preserved:localStorage.getItem(TEACHING_RECOVERY_KEY)===previous,reported:document.getElementById('teachingRecoveryStatus').textContent.includes('Recovery not saved'),draftRetained:document.getElementById('teachingEditNotes').value==='Not yet backed up'};
    }finally{Storage.prototype.setItem=set;const enabled=document.getElementById('teachingRecoveryEnabled');enabled.checked=false;enabled.dispatchEvent(new Event('change'));}
  })()`);
  assert.ok(Object.values(evidence.quota).every(Boolean),JSON.stringify(evidence.quota));
  assert.equal(await run("JSON.stringify({rfOn:sim.rfOn,running:sim.running,icpPower:sim.icpPower,flows:sim.flows,orbit:sim.orbit,dimension:sim.dimension})"),processBefore,'teaching session changed process settings');
  // Slow asynchronous gallery imports must queue a fresh recovery after application.
  await run(`(()=>{
    const enabled=document.getElementById('teachingRecoveryEnabled');enabled.checked=true;enabled.dispatchEvent(new Event('change'));teachingRecoveryFlush();
    window.workflowGalleryText=JSON.stringify({...structuredClone(teachingGallery),title:'Delayed imported gallery'});
    window.workflowOriginalFileText=File.prototype.text;File.prototype.text=function(){if(this.name==='delayed-gallery.json')return new Promise(resolve=>window.workflowResolveGallery=resolve);return workflowOriginalFileText.call(this);};
    const transfer=new DataTransfer();transfer.items.add(new File(['{}'],'delayed-gallery.json',{type:'application/json'}));const input=document.getElementById('teachingFile');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;
  })()`);
  await sleep(900);
  await run("workflowResolveGallery(workflowGalleryText);File.prototype.text=workflowOriginalFileText;delete window.workflowResolveGallery;delete window.workflowOriginalFileText;delete window.workflowGalleryText;true");
  await until(()=>run("teachingGallery.title==='Delayed imported gallery'&&JSON.parse(localStorage.getItem(TEACHING_RECOVERY_KEY)).gallery.title==='Delayed imported gallery'"));
  evidence.delayedGalleryRecovery=true;
  // Toolbar and drag/drop changes bypass the editor's input/change/click roots.
  await run("document.getElementById('view2d').click();true");
  await until(()=>run("JSON.parse(localStorage.getItem(TEACHING_RECOVERY_KEY)).drafts.some(d=>d.id===teachingGallery.steps[teachingIndex].id&&d.dimension==='2d')"));
  await run("teachingNavigate(2);teachingRecoveryFlush();document.getElementById('cameraHome').click();true");
  await until(()=>run("JSON.parse(localStorage.getItem(TEACHING_RECOVERY_KEY)).drafts.some(d=>d.id===teachingGallery.steps[teachingIndex].id&&JSON.stringify(d.orbit)===JSON.stringify(teachingPose(viewPoses.chamber)))"));
  const orderBefore=await run("teachingGallery.steps.map(step=>step.id).join(',')");
  await run(`(()=>{
    const thumbs=document.getElementById('teachingStepList').children,data=new DataTransfer();
    thumbs[0].dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:data}));
    thumbs[1].dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));return true;
  })()`);
  const orderAfter=await run("teachingGallery.steps.map(step=>step.id).join(',')");assert.notEqual(orderAfter,orderBefore);
  await until(()=>run("JSON.parse(localStorage.getItem(TEACHING_RECOVERY_KEY)).gallery.steps.map(step=>step.id).join(',')==="+JSON.stringify(orderAfter)));
  evidence.semanticRecovery={toolbarDimension:true,cameraReset:true,dragReorder:true};
  await run("document.getElementById('teachingRecovery').open=true;teachingScrollTo(document.getElementById('teachingRecovery'),true);true");
  const shot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('plasma-workflow-recovery.png',Buffer.from(shot.data,'base64'));
  await call('Emulation.setDeviceMetricsOverride',{width:480,height:800,deviceScaleFactor:1,mobile:false});
  await run("teachingScrollTo(document.getElementById('teachingRecovery'),true);true");
  evidence.narrowLayout=await run("(()=>{const p=document.getElementById('teachingPanel'),r=document.getElementById('teachingRecovery');return {panelWidth:p.clientWidth,scrollWidth:p.scrollWidth,recoveryWidth:r.getBoundingClientRect().width,focus:document.activeElement.tagName};})()");
  assert.ok(evidence.narrowLayout.scrollWidth<=evidence.narrowLayout.panelWidth+1,JSON.stringify(evidence.narrowLayout));
  evidence.noProcessMutation=true;evidence.errors=errors;assert.equal(errors.length,0,errors.join('\n'));
  fs.writeFileSync('plasma-workflow-browser.json',JSON.stringify(evidence,null,2)+'\n');
  console.log('PASS bounded mouse/touch/keyboard panels, accessible names, numeric edits, draft-aware search, session backup/import, reload protection, semantic view/camera/reorder recovery, undo/redo, quota failure, process isolation and narrow layout');
}finally{ws?.close();child.kill('SIGTERM');await sleep(300);try{fs.rmSync(dir,{recursive:true,force:true});}catch{}}
