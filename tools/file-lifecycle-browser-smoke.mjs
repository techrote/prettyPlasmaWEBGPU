// Real filesystem downloads and repeated file selections on the standalone
// Canvas page. Pickers are intercepted by CDP: native OS Cancel is NOT tested.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';

if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP file lifecycle browser smoke: set CHROME_BIN');process.exit(0);
}
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-file-lifecycle-')),downloads=path.join(temp,'downloads');fs.mkdirSync(downloads);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const browser=await launchBrowser({file,initScript:'window.requestAnimationFrame=()=>1;window.cancelAnimationFrame=()=>{};'}),run=browser.evaluate;
const evidence={scope:'Native Enter activation, CDP-intercepted file pickers with actual filesystem-path selection, completed filesystem downloads and real Blob URL ownership; no native OS Cancel or GPU claim',
  browser:browser.version.product,htmlSha256:hash(fs.readFileSync(file)),imports:[],downloads:[],nativePickerCancellation:'Not qualified: headless picker interception does not reproduce an OS dialog or Escape cancellation.'};
const persist=()=>writeDiagnosticJSON('plasma-file-lifecycle-browser.json',evidence);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const completed=()=>fs.readdirSync(downloads).filter(name=>!name.endsWith('.crdownload'));
async function enter(){
  await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
  await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
}
async function focus(id){
  await run('(()=>{const e=document.getElementById('+JSON.stringify(id)+');e.scrollIntoView({block:"center",behavior:"instant"});e.focus({preventScroll:true});if(document.activeElement!==e||e.disabled)throw Error("Unavailable file control");})()');
}
try{
  await browser.until(()=>run("document.readyState==='complete'&&typeof teachingSessionSnapshot==='function'"));
  await browser.call('Page.setInterceptFileChooserDialog',{enabled:true});
  // Naming by GUID prevents repeated fixed gallery filenames from overwriting
  // one another under the protocol's explicit download-directory behavior.
  await browser.call('Browser.setDownloadBehavior',{behavior:'allowAndName',downloadPath:downloads});
  const payloads=await run(`(()=>{
    window.__fileWitness={changes:[],activations:[],urls:[],links:[]};
    const change=e=>{if(e.target.type==='file')__fileWitness.changes.push({id:e.target.id,trusted:e.isTrusted,names:[...e.target.files].map(file=>file.name)});};
    document.addEventListener('change',change,true);
    const create=document.createElement;document.createElement=function(name,...args){
      const element=create.call(this,name,...args);if(name==='input'){window.__latestFileCandidate=element;element.addEventListener('change',change);}return element;
    };
    document.addEventListener('click',e=>{if(e.target.tagName==='BUTTON')__fileWitness.activations.push({id:e.target.id,trusted:e.isTrusted,userActive:navigator.userActivation.isActive});},true);
    const createURL=URL.createObjectURL,revokeURL=URL.revokeObjectURL,click=HTMLAnchorElement.prototype.click;
    URL.createObjectURL=function(blob){
      const url=createURL.call(this,blob),row={url,type:blob.type,size:blob.size,createdAt:performance.now(),revokes:0};
      row.digest=blob.arrayBuffer().then(bytes=>crypto.subtle.digest('SHA-256',bytes)).then(bytes=>[...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join(''));
      __fileWitness.urls.push(row);return url;
    };
    URL.revokeObjectURL=function(url){const row=__fileWitness.urls.find(row=>row.url===url);if(row){row.revokes++;row.revokedAt=performance.now();}return revokeURL.call(this,url);};
    HTMLAnchorElement.prototype.click=function(){__fileWitness.links.push({name:this.download,url:this.href.startsWith('blob:')?this.href:null,dataPNG:this.href.startsWith('data:image/png;')});return click.call(this);};
    const gallery=seedTeachingGallery();gallery.title='Repeated file source';gallery.steps=[gallery.steps[0]];
    const draft=structuredClone(gallery.steps[0]);draft.title='';draft.notes='Preserved portable draft';
    return {project:JSON.stringify({schema:PROJECT_SCHEMA,sim:{...sim,icpPower:1850}}),gallery:teachingGalleryText(gallery),
      session:teachingSessionText({schema:TEACHING_SESSION_SCHEMA,gallery,drafts:[draft],selected:draft.id})};
  })()`);
  fs.writeFileSync(path.join(temp,'invalid.json'),'{');
  for(const [kind,button,input] of [['project','importProject','window.__latestFileCandidate'],['gallery','teachingImport','document.getElementById("teachingFile")'],['session','teachingSessionImport','document.getElementById("teachingSessionFile")']]){
    const source=path.join(temp,kind+'.json');fs.writeFileSync(source,payloads[kind]);
    if(kind!=='project')await run("teachingSetMode('teaching');document.getElementById('teachingEditor').open=true;document.getElementById('teachingRecovery').open=true;true");
    for(const [index,invalid] of [false,false,false,true,true,false].entries()){
      if(!invalid)await run(kind==='project'?"sim.icpPower=500;document.getElementById('notification').textContent='';true":kind==='gallery'?"teachingGallery.title='Before repeat';document.getElementById('notification').textContent='';true":"document.getElementById('teachingEditNotes').value='Before repeat';document.getElementById('teachingRecoveryStatus').textContent='';true");
      const statusId=invalid&&kind==='gallery'?'teachingStatus':kind==='session'?'teachingRecoveryStatus':'notification';
      if(invalid)await run('document.getElementById('+JSON.stringify(statusId)+').textContent="";true');
      const before=invalid?await run(kind==='project'?'JSON.stringify(sim)':'JSON.stringify(teachingSessionSnapshot())'):null;
      await focus(button);await enter();
      const target=kind==='project'?'window.__selectedFileInput':input;
      const object=await browser.call('Runtime.evaluate',{expression:kind==='project'?'window.__selectedFileInput=window.__latestFileCandidate':input});
      await browser.call('DOM.setFileInputFiles',{files:[invalid?path.join(temp,'invalid.json'):source],objectId:object.result.objectId});
      await browser.until(()=>run(invalid?'document.getElementById('+JSON.stringify(statusId)+').textContent.includes('+JSON.stringify(kind==='project'?'IMPORT FAILED':'import rejected')+')':kind==='project'?'sim.icpPower===1850':kind==='gallery'?"teachingGallery.title==='Repeated file source'":"document.getElementById('teachingEditNotes').value==='Preserved portable draft'"));
      const row={kind,selection:index+1,invalid,...await run('({focus:document.activeElement.id,inputValue:('+target+').value,fileCount:('+target+').files.length,message:document.getElementById('+JSON.stringify(statusId)+').textContent})')};
      if(invalid){row.statePreserved=await run(kind==='project'?'JSON.stringify(sim)':'JSON.stringify(teachingSessionSnapshot())')===before;assert.ok(row.statePreserved);}
      assert.equal(row.focus,button);
      if(kind!=='project'){assert.equal(row.inputValue,'');assert.equal(row.fileCount,0);}
      evidence.imports.push(row);
    }
  }
  assert.equal(evidence.imports.length,18);
  evidence.fileSelections=await run('__fileWitness.changes');assert.equal(evidence.fileSelections.length,18);assert.ok(evidence.fileSelections.every(row=>row.trusted&&row.names.length===1));

  const expectedGallery=await run('teachingGalleryText(teachingGallery)');
  async function burst(paced){
    const before=new Set(completed()),activationStart=await run('__fileWitness.activations.length'),urlStart=await run('__fileWitness.urls.length');
    await focus('teachingExport');const stateBefore=await run('JSON.stringify({sim,presentation:teachingPresentation,session:teachingSessionSnapshot()})');
    for(let i=0;i<14;i++){if(paced)await delay(200);await enter();}
    await delay(1300);
    const files=completed().filter(name=>!before.has(name)),clicks=await run('__fileWitness.activations.slice('+activationStart+').filter(row=>row.id==="teachingExport")');
    const row={paced,requested:14,completed:files.length,allFilesExact:files.every(name=>fs.readFileSync(path.join(downloads,name),'utf8')===expectedGallery),
      blobsCreated:await run('__fileWitness.urls.length')-urlStart,allClicksTrusted:clicks.length===14&&clicks.every(row=>row.trusted&&row.userActive),message:await run('document.getElementById("teachingStatus").textContent'),
      stateUnchanged:await run('JSON.stringify({sim,presentation:teachingPresentation,session:teachingSessionSnapshot()})')===stateBefore};
    assert.equal(row.blobsCreated,14);assert.ok(row.allFilesExact&&row.allClicksTrusted&&row.stateUnchanged);assert.match(row.message,/download requested/);
    if(paced)assert.equal(row.completed,14,'Paced native downloads must complete');else assert.ok(row.completed>0&&row.completed<=14);
    return row;
  }
  evidence.rapid=await burst(false);evidence.paced=await burst(true);
  // A rapid browser limit is recorded, not made a universal expectation about
  // every Chromium version. Each export only claims a request in either case.
  async function download(button,statusId){
    await delay(200);const before=new Set(completed()),linkStart=await run('__fileWitness.links.length');
    await focus(button);const stateBefore=await run('JSON.stringify({sim,presentation:teachingPresentation,session:teachingSessionSnapshot()})');await enter();
    const name=await browser.until(()=>completed().find(name=>!before.has(name))),bytes=fs.readFileSync(path.join(downloads,name));
    const link=await run('__fileWitness.links['+linkStart+']');assert.ok(link,'Export must request one anchor download');
    const row={button,suggestedName:link.name,bytes:bytes.length,sha256:hash(bytes),message:await run('document.getElementById('+JSON.stringify(statusId)+').textContent'),
      stateUnchanged:await run('JSON.stringify({sim,presentation:teachingPresentation,session:teachingSessionSnapshot()})')===stateBefore};
    assert.ok(row.stateUnchanged);assert.match(row.message,/download requested/i);
    if(link.url){
      const expected=await run('(async()=>{const row=__fileWitness.urls.find(row=>row.url==='+JSON.stringify(link.url)+');return {sha256:await row.digest,type:row.type,size:row.size};})()');
      assert.equal(row.sha256,expected.sha256);assert.equal(row.bytes,expected.size);row.type=expected.type;
    }else{
      assert.ok(link.dataPNG);assert.deepEqual(bytes.subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));
      row.dimensions=[bytes.readUInt32BE(16),bytes.readUInt32BE(20)];assert.deepEqual(row.dimensions,await run('[fallbackCanvas.width,fallbackCanvas.height]'));row.type='image/png';
    }
    evidence.downloads.push(row);return bytes;
  }
  await run("teachingSetMode('laboratory');true");
  const project=JSON.parse(await download('exportProject','notification'));assert.equal(project.sim.icpPower,1850);assert.equal(project.sim.running,false);
  await run("teachingSetMode('teaching');true");
  const session=JSON.parse(await download('teachingSessionExport','teachingRecoveryStatus'));assert.equal(session.drafts[0].title,'');assert.equal(session.drafts[0].notes,'Preserved portable draft');
  await run("teachingSetMode('laboratory');setWindowVisible('processPanel',true);document.getElementById('processHistoryDetails').open=true;true");
  await focus('recordProcessHistory');await enter();await enter();
  const history=await download('exportProcessHistory','notification');assert.equal(history.toString('utf8'),await run('processHistory.csv()'));
  await run('drawChamber();true');await download('capture','notification');
  await run("teachingSetMode('teaching');Object.assign(teachingPresentation.physical,{enabled:true,neutral:true,electron:true,ion:true,production:true,slab:true,potential:true,sheath:true,impact:true,energy:true,energyUseProbe:false});physicalReferenceRender();true");
  for(const name of ['Population','Slab','Sheath','Energy']){
    const csv=await download('physicalRef'+name+'Export','physicalRef'+name+'ExportStatus');assert.ok(csv.toString('utf8').startsWith('reference_model,'));
  }
  await delay(1300);
  evidence.urls=await run('(async()=>Promise.all(__fileWitness.urls.map(async row=>({url:row.url,type:row.type,size:row.size,sha256:await row.digest,revokes:row.revokes,lifetimeMs:row.revokedAt-row.createdAt}))))()');
  assert.ok(evidence.urls.length>=35);assert.ok(evidence.urls.every(row=>row.revokes===1&&row.lifetimeMs>=900),'Every created object URL must be revoked once after its request');
  evidence.errors=browser.errors;assert.deepEqual(evidence.errors,[]);evidence.status='passed';persist();
  console.log('PASS 18 repeated filesystem selections, rapid/paced native download observations, eight completed exact exports and exactly-once URL revocation; native OS Cancel unqualified');
}catch(error){evidence.status='failed';evidence.error=error.stack;evidence.errors=browser.errors;persist();throw error;}
finally{await browser.close();fs.rmSync(temp,{recursive:true,force:true});}
