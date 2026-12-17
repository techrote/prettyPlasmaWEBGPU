// Real UI-created maximum lessons/drafts, thumbnail cache exclusion, completed
// downloads and file-input round trips. Controlled callbacks; no GPU claim.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';
if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP teaching capacity browser smoke: set CHROME_BIN');process.exit(0);
}
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const downloads=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-capacity-'));
const browser=await launchBrowser({file,initScript:"window.__testNow=0;Object.defineProperty(performance,'now',{value:()=>__testNow});window.requestAnimationFrame=()=>1;window.cancelAnimationFrame=()=>{};"}),run=browser.evaluate;
const evidence={scope:'Actual Canvas UI, 64 maximum-content saved lessons and working drafts, 64 live thumbnails, native-key downloads and file-input reimports; no GPU/performance claim',
  browser:browser.version.product,htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex')};
try{
  await browser.until(()=>run("document.readyState==='complete'&&typeof teachingSessionSnapshot==='function'"));
  await browser.call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  evidence.gallery=await run(`(()=>{
    teachingSetMode('teaching');teachingApply(teachingGallery.steps.length-1);
    while(teachingGallery.steps.length>1)document.getElementById('teachingDelete').click();
    window.__capacityEdit=(id,text)=>{const e=document.getElementById(id);if(text.length>e.maxLength)throw Error('Fixture exceeded UI text limit');e.value=text;e.dispatchEvent(new Event('input',{bubbles:true}));};
    __capacityEdit('teachingGalleryTitle','漢'.repeat(96));document.getElementById('teachingRename').click();
    __capacityEdit('teachingEditTitle','漢'.repeat(96));__capacityEdit('teachingEditDescription','漢'.repeat(1200));__capacityEdit('teachingEditNotes','漢'.repeat(1200));
    for(const layer of ['base','chuck','top','showerhead','coil','wafer']){document.getElementById('teachingAnnotationLayer').value=layer;__capacityEdit('teachingAnnotationText','漢'.repeat(100));document.getElementById('teachingAnnotationAdd').click();}
    document.getElementById('teachingSave').click();
    while(teachingGallery.steps.length<TEACHING_LIMIT)document.getElementById('teachingDuplicate').click();
    const before=teachingGalleryText(teachingGallery);
    for(let i=0;i<teachingGallery.steps.length;i++){
      const select=document.getElementById('teachingSelect');select.value=String(i);select.dispatchEvent(new Event('change',{bubbles:true}));
      window.__testNow+=1000;renderLoop(__testNow);document.getElementById('teachingLiveThumb').click();renderLoop(__testNow);
    }
    const after=teachingGalleryText(teachingGallery);window.__capacitySaved=structuredClone(teachingGallery);
    const create=URL.createObjectURL;window.__capacityBlobs=[];URL.createObjectURL=function(blob){__capacityBlobs.push(blob);return create.call(this,blob);};
    document.getElementById('teachingEditor').open=true;document.getElementById('teachingRecovery').open=true;
    return {lessons:teachingGallery.steps.length,title:teachingGallery.title.length,description:teachingGallery.steps[0].description.length,notes:teachingGallery.steps[0].notes.length,annotations:teachingGallery.steps[0].annotations.length,
      bytes:new TextEncoder().encode(after).length,limit:TEACHING_FILE_LIMITS.gallery.bytes,thumbnailCount:teachingLiveThumbs.size,thumbnailCharacters:[...teachingLiveThumbs.values()].reduce((n,thumb)=>n+thumb.src.length,0),unchangedByThumbnails:before===after,thumbnailDataAbsent:!after.includes('data:image/')};
  })()`);
  assert.equal(evidence.gallery.lessons,64);assert.equal(evidence.gallery.description,1200);assert.equal(evidence.gallery.notes,1200);assert.equal(evidence.gallery.annotations,6);
  assert.equal(evidence.gallery.thumbnailCount,64);assert.ok(evidence.gallery.thumbnailCharacters>100000);
  assert.ok(evidence.gallery.unchangedByThumbnails&&evidence.gallery.thumbnailDataAbsent);assert.ok(evidence.gallery.bytes>524288&&evidence.gallery.bytes<evidence.gallery.limit);
  async function download(button,pattern){
    await run('document.getElementById('+JSON.stringify(button)+').focus();true');
    await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
    await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    const name=await browser.until(()=>fs.readdirSync(downloads).find(name=>pattern.test(name)&&!fs.existsSync(path.join(downloads,name)+'.crdownload')));
    const text=fs.readFileSync(path.join(downloads,name),'utf8'),blob=await run('(async()=>({text:await __capacityBlobs.at(-1).text(),type:__capacityBlobs.at(-1).type}))()');
    assert.equal(text,blob.text);assert.equal(blob.type,'application/json');return {name,bytes:Buffer.byteLength(text),sha256:createHash('sha256').update(text).digest('hex')};
  }
  evidence.galleryDownload=await download('teachingExport',/^plasma-teaching-gallery\.json$/);
  assert.equal(evidence.galleryDownload.bytes,evidence.gallery.bytes);
  evidence.session=await run(`(()=>{
    for(let i=0;i<teachingGallery.steps.length;i++){
      const select=document.getElementById('teachingSelect');select.value=String(i);select.dispatchEvent(new Event('change',{bubbles:true}));
      __capacityEdit('teachingEditDescription','語'.repeat(1200));__capacityEdit('teachingEditNotes','語'.repeat(1200));
    }
    __capacityEdit('teachingEditTitle','');window.__testNow+=1000;renderLoop(__testNow);
    window.__capacitySession=teachingSessionSnapshot();const text=teachingSessionText(__capacitySession);
    return {drafts:__capacitySession.drafts.length,selected:__capacitySession.selected,bytes:new TextEncoder().encode(text).length,limit:TEACHING_FILE_LIMITS.session.bytes,thumbnailCount:teachingLiveThumbs.size,thumbnailDataAbsent:!text.includes('data:image/'),emptyWorkingTitle:__capacitySession.drafts.find(step=>step.id===__capacitySession.selected).title===''};
  })()`);
  assert.equal(evidence.session.drafts,64);assert.equal(evidence.session.thumbnailCount,64);assert.ok(evidence.session.thumbnailDataAbsent&&evidence.session.emptyWorkingTitle);
  assert.ok(evidence.session.bytes>1048576&&evidence.session.bytes<evidence.session.limit);
  evidence.sessionDownload=await download('teachingSessionExport',/^plasma-teaching-session-\d+\.json$/);
  assert.equal(evidence.sessionDownload.bytes,evidence.session.bytes);
  // Use the exact exported Blobs in actual File/DataTransfer change events.
  await run(`(()=>{
    const input=document.getElementById('teachingFile'),transfer=new DataTransfer();transfer.items.add(new File([__capacityBlobs[0]],'self-gallery.json',{type:'application/json'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await browser.until(()=>run("teachingDrafts.size===0&&teachingLiveThumbs.size===0&&document.getElementById('notification').textContent.includes('Gallery imported')"));
  assert.equal(await run('JSON.stringify(teachingGallery)===JSON.stringify(__capacitySaved)'),true);
  await run(`(()=>{
    const input=document.getElementById('teachingSessionFile'),transfer=new DataTransfer();transfer.items.add(new File([__capacityBlobs[1]],'self-session.json',{type:'application/json'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await browser.until(()=>run("document.getElementById('teachingRecoveryStatus').textContent.startsWith('Session backup imported')"));
  evidence.roundTrip=await run("({savedGallery:JSON.stringify(teachingGallery)===JSON.stringify(__capacitySaved),session:JSON.stringify(teachingSessionSnapshot())===JSON.stringify(__capacitySession),drafts:teachingDrafts.size,emptyTitle:document.getElementById('teachingEditTitle').value==='',thumbnails:teachingLiveThumbs.size})");
  assert.ok(evidence.roundTrip.savedGallery&&evidence.roundTrip.session&&evidence.roundTrip.emptyTitle);assert.equal(evidence.roundTrip.drafts,64);assert.equal(evidence.roundTrip.thumbnails,0);
  evidence.recovery=await run(`(()=>{
    const input=document.getElementById('teachingRecoveryEnabled');input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));teachingRecoveryFlush();
    const saved=localStorage.getItem(TEACHING_RECOVERY_KEY),portable=teachingSessionText(teachingSessionSnapshot());
    __capacityEdit('teachingEditTitle','Still recoverable');const before=teachingSessionText(teachingSessionSnapshot()),write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){if(key===TEACHING_RECOVERY_KEY)throw new DOMException('Capacity witness quota exhausted','QuotaExceededError');return write.call(this,key,value);};
    try{teachingRecoveryFlush();}finally{Storage.prototype.setItem=write;}
    const result={savedBeforeFailure:saved===portable,retainedStoredCopy:localStorage.getItem(TEACHING_RECOVERY_KEY)===saved,currentDraftsIntact:teachingSessionText(teachingSessionSnapshot())===before,status:document.getElementById('teachingRecoveryStatus').textContent};
    input.checked=false;input.dispatchEvent(new Event('change',{bubbles:true}));return result;
  })()`);
  assert.ok(evidence.recovery.savedBeforeFailure&&evidence.recovery.retainedStoredCopy&&evidence.recovery.currentDraftsIntact);assert.match(evidence.recovery.status,/quota exhausted/);
  evidence.errors=browser.errors;assert.deepEqual(evidence.errors,[]);
  fs.writeFileSync('plasma-teaching-capacity-browser.json',JSON.stringify(evidence,null,2)+'\n');
  console.log('PASS 64 UI-created maximum-content lessons/drafts, 64 thumbnail exclusions, real gallery/session downloads and reimports, incomplete title and quota-preserved recovery');
}finally{await browser.close();fs.rmSync(downloads,{recursive:true,force:true});}
