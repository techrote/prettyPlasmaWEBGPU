// The same real-keyboard workflow runs through native Chromium CDP and the
// optional Firefox driver. This does not claim spoken screen-reader testing.
import assert from 'node:assert/strict';
export async function teachingKeyboardFixture({run,press,until}){
  const evidence={};
  await run(`(()=>{
    const mode=document.getElementById('presentationMode');mode.value='teaching';mode.dispatchEvent(new Event('change',{bubbles:true}));
    window.__keyboardLab=JSON.stringify({rfOn:sim.rfOn,running:sim.running,processTime:sim.processTime,etchDepth:sim.etchDepth,maskRemain:sim.maskRemain,icpPower:sim.icpPower,biasPower:sim.biasPower,pressure:sim.pressure,flows:sim.flows});
    window.__keyboardSaved=JSON.stringify(teachingGallery);window.__keyboardFirst=teachingGallery.steps[0].id;window.__keyboardSecond=teachingGallery.steps[1].id;
    window.__keyboardEdit=(id,value)=>{const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));};
    __keyboardEdit('teachingEditTitle','Unfinished keyboard draft');
    document.querySelector('#teachingStepList [data-step-index="1"]').focus();
  })()`);
  await press('Enter');
  evidence.cardEnter=await run("({selected:teachingIndex,focus:document.activeElement.dataset.stepId,expected:__keyboardSecond,draft:teachingDrafts.get(__keyboardFirst)?.title})");
  assert.equal(evidence.cardEnter.selected,1);assert.equal(evidence.cardEnter.focus,evidence.cardEnter.expected);assert.equal(evidence.cardEnter.draft,'Unfinished keyboard draft');
  await run("__keyboardEdit('teachingEditTitle','');true");await press('PageDown');
  evidence.pageNavigation=await run("({selected:teachingIndex,focus:document.activeElement.dataset.stepId,expected:teachingGallery.steps[2].id,emptyDraft:teachingDrafts.get(__keyboardSecond)?.title===''})");
  assert.equal(evidence.pageNavigation.selected,2);assert.equal(evidence.pageNavigation.focus,evidence.pageNavigation.expected);assert.equal(evidence.pageNavigation.emptyDraft,true);

  // Complete a real Canvas thumbnail after focus moves to another card.
  evidence.thumbnailRefresh=await run(`(()=>{
    document.getElementById('teachingLiveThumb').click();const old=document.querySelector('#teachingStepList [data-step-index="5"]');old.focus();const id=old.dataset.stepId;
    renderLoop(performance.now());
    return {replaced:!old.isConnected,focus:document.activeElement.dataset.stepId,expected:id,captured:teachingLiveThumbs.has(teachingGallery.steps[teachingIndex].id)};
  })()`);
  assert.ok(evidence.thumbnailRefresh.replaced&&evidence.thumbnailRefresh.captured);assert.equal(evidence.thumbnailRefresh.focus,evidence.thumbnailRefresh.expected);
  evidence.thumbnailFailures=await run(`(()=>{
    const rows=[],state=JSON.stringify(teachingSessionSnapshot()),cached=JSON.stringify([...teachingLiveThumbs]);
    for(const reason of ['expired request','blank frame']){
      document.getElementById('teachingLiveThumb').click();const request=teachingPendingThumb;if(!request)throw Error('Thumbnail request not accepted');
      document.getElementById('teachingPresentToggle').click();document.getElementById('notification').classList.add('hidden');
      if(reason==='expired request')request.deadline=performance.now()-1;
      const blank=document.createElement('canvas');blank.width=180;blank.height=120;teachingFinishThumbnail(blank,'2D capture',request);
      const status=document.getElementById('teachingStatus'),alert=document.getElementById('notification');
      rows.push({reason,message:status.textContent,editorHidden:status.getClientRects().length===0,visible:alert.getClientRects().length>0,
        alertMatches:alert.textContent===status.textContent,pendingCleared:teachingPendingThumb===null,cacheUnchanged:JSON.stringify([...teachingLiveThumbs])===cached,stateUnchanged:JSON.stringify(teachingSessionSnapshot())===state});
      document.getElementById('teachingPresentExit').click();
    }
    return rows;
  })()`);
  for(const row of evidence.thumbnailFailures){
    for(const [key,value] of Object.entries(row))if(typeof value==='boolean')assert.equal(value,true,row.reason+': '+key);
    assert.match(row.message,row.reason==='expired request'?/timed out/:/Empty or unavailable render/);
  }
  await run("document.querySelector('[data-teaching-jump=teachingEditor]').focus();true");await press('Enter');
  assert.equal(await run("document.activeElement===document.querySelector('#teachingEditor>summary')&&document.activeElement.tabIndex===0"),true);
  await press('Tab');assert.equal(await run('document.activeElement.id'),'teachingGalleryTitle');await press('Shift+Tab');
  evidence.summaryTabOrder=await run("document.activeElement===document.querySelector('#teachingEditor>summary')&&document.activeElement.tabIndex===0");assert.equal(evidence.summaryTabOrder,true);
  await run("document.getElementById('teachingSearch').focus();__keyboardEdit('teachingSearch','no matching keyword 84721');true");
  evidence.search=await run("({count:document.getElementById('teachingBrowseCount').textContent,emptyVisible:!document.getElementById('teachingNoMatches').classList.contains('hidden'),live:document.getElementById('teachingBrowseCount').getAttribute('aria-live'),focus:document.activeElement.id})");
  assert.match(evidence.search.count,/^0\//);assert.equal(evidence.search.emptyVisible,true);assert.equal(evidence.search.live,'polite');assert.equal(evidence.search.focus,'teachingSearch');
  await run("document.getElementById('teachingSearchClear').focus();true");await press('Enter');assert.equal(await run('document.activeElement.id'),'teachingSearch');

  async function importSmallGallery(){
    await run(`(()=>{
      const gallery=structuredClone(teachingGallery);gallery.title='Temporary keyboard gallery';gallery.steps=gallery.steps.slice(0,2).map((step,i)=>({...step,id:'keyboard-'+i}));
      const input=document.getElementById('teachingFile'),transfer=new DataTransfer();transfer.items.add(new File([teachingGalleryText(gallery)],'keyboard-gallery.json',{type:'application/json'}));
      input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#teachingStepList [data-step-index="1"]').focus();
    })()`);
    await until(()=>run("teachingGallery.title==='Temporary keyboard gallery'"));
  }
  await importSmallGallery();
  evidence.importFocus=await run("({focus:document.activeElement.dataset.stepId,selected:teachingGallery.steps[teachingIndex].id})");assert.equal(evidence.importFocus.focus,evidence.importFocus.selected);
  await run("document.getElementById('teachingUndo').focus();true");await press('Enter');
  evidence.undo=await run("({gallery:JSON.stringify(teachingGallery)===__keyboardSaved,draft:teachingDrafts.get(__keyboardFirst)?.title,empty:teachingDrafts.get(__keyboardSecond)?.title==='',focus:document.activeElement.id,disabled:document.getElementById('teachingUndo').disabled})");
  assert.ok(evidence.undo.gallery&&evidence.undo.empty&&evidence.undo.disabled);assert.equal(evidence.undo.draft,'Unfinished keyboard draft');assert.equal(evidence.undo.focus,'teachingSelect');

  await run("teachingNavigate(teachingGallery.steps.length-2);window.__keyboardMoved=teachingGallery.steps[teachingIndex].id;document.getElementById('teachingDown').focus();true");await press('Enter');
  evidence.reorder=await run("({atEnd:teachingIndex===teachingGallery.steps.length-1,id:teachingGallery.steps[teachingIndex].id,expected:__keyboardMoved,focus:document.activeElement.id,disabled:document.getElementById('teachingDown').disabled})");
  assert.ok(evidence.reorder.atEnd&&evidence.reorder.disabled);assert.equal(evidence.reorder.id,evidence.reorder.expected);assert.equal(evidence.reorder.focus,'teachingSelect');
  await run("document.getElementById('teachingUndo').focus();true");await press('Enter');
  assert.equal(await run('JSON.stringify(teachingGallery)===__keyboardSaved'),true);
  await importSmallGallery();
  await run("__keyboardEdit('teachingEditTitle','Deleted unfinished draft');window.__keyboardDeleted=teachingGallery.steps[teachingIndex].id;document.getElementById('teachingDelete').focus();true");await press('Enter');
  evidence.deletion=await run("({remaining:teachingGallery.steps.length,focus:document.activeElement.id,disabled:document.getElementById('teachingDelete').disabled})");
  assert.equal(evidence.deletion.remaining,1);assert.equal(evidence.deletion.focus,'teachingSelect');assert.equal(evidence.deletion.disabled,true);
  await run("document.getElementById('teachingUndo').focus();true");await press('Enter');
  evidence.deletedDraftRestored=await run("teachingGallery.steps.length===2&&teachingGallery.steps[teachingIndex].id===__keyboardDeleted&&document.getElementById('teachingEditTitle').value==='Deleted unfinished draft'");assert.equal(evidence.deletedDraftRestored,true);

  const recoveryAvailable=await run("!document.getElementById('teachingRecoveryEnabled').disabled");
  if(recoveryAvailable){
    await run("document.getElementById('teachingRecovery').open=true;document.getElementById('teachingRecoveryEnabled').focus();true");await press('Space');
    await run("teachingRecoveryFlush();window.__keyboardBeforeForget=JSON.stringify(teachingSessionSnapshot());document.getElementById('teachingRecoveryDelete').focus();true");await press('Enter');
    evidence.recovery=await run("({focus:document.activeElement.id,off:!document.getElementById('teachingRecoveryEnabled').checked,forgotten:localStorage.getItem(TEACHING_RECOVERY_KEY)===null,draftsIntact:JSON.stringify(teachingSessionSnapshot())===__keyboardBeforeForget})");
    assert.equal(evidence.recovery.focus,'teachingRecoveryEnabled');assert.ok(evidence.recovery.off&&evidence.recovery.forgotten&&evidence.recovery.draftsIntact);
  }else evidence.recovery={unavailable:true,message:await run("document.getElementById('teachingRecoveryStatus').textContent")};
  await run("teachingNavigate(0);__keyboardEdit('teachingEditTitle','');document.getElementById('teachingPresentToggle').focus();true");await press('Enter');
  await run("document.getElementById('teachingPresentNext').focus();true");await press('Enter');
  evidence.lecture=await run("({selected:teachingIndex,focus:document.activeElement.id,live:document.getElementById('teachingPresentTitle').getAttribute('aria-live'),atomic:document.getElementById('teachingPresentTitle').getAttribute('aria-atomic'),title:document.getElementById('teachingPresentTitle').textContent})");
  assert.equal(evidence.lecture.selected,1);assert.equal(evidence.lecture.focus,'teachingPresentTitle');assert.equal(evidence.lecture.live,'polite');assert.equal(evidence.lecture.atomic,'true');
  await run("window.__keyboardBeforeRejected=JSON.stringify(teachingSessionSnapshot());document.getElementById('notification').classList.add('hidden');true");await press('Control+Shift+s');
  evidence.lectureSaveAll=await run("({message:document.getElementById('notification').textContent,visible:!!document.getElementById('notification').getClientRects().length,unchanged:JSON.stringify(teachingSessionSnapshot())===__keyboardBeforeRejected})");
  assert.ok(evidence.lectureSaveAll.visible&&evidence.lectureSaveAll.unchanged);assert.match(evidence.lectureSaveAll.message,/Lesson 1 needs a title/);
  await run("document.getElementById('teachingPresentPrev').focus();true");await press('Enter');
  await run("window.__keyboardBeforeRejected=JSON.stringify(teachingSessionSnapshot());document.getElementById('notification').classList.add('hidden');document.getElementById('teachingPresentSave').focus();true");await press('Enter');
  evidence.lectureSave=await run("({message:document.getElementById('notification').textContent,visible:!!document.getElementById('notification').getClientRects().length,editorStatus:document.getElementById('teachingStatus').textContent,unchanged:JSON.stringify(teachingSessionSnapshot())===__keyboardBeforeRejected})");
  assert.ok(evidence.lectureSave.visible&&evidence.lectureSave.unchanged);assert.match(evidence.lectureSave.message,/Enter a lesson title/);assert.equal(evidence.lectureSave.message,evidence.lectureSave.editorStatus);
  // Earlier notifications must not dismiss a newer error. Wait close to the
  // previous message's deadline, then trigger another real-keyboard rejection.
  await run("new Promise(resolve=>setTimeout(resolve,2750))");await press('Enter');
  await run("new Promise(resolve=>setTimeout(resolve,400))");
  evidence.notificationLifetime=await run("({visible:!!document.getElementById('notification').getClientRects().length,message:document.getElementById('notification').textContent,unchanged:JSON.stringify(teachingSessionSnapshot())===__keyboardBeforeRejected})");
  assert.ok(evidence.notificationLifetime.visible&&evidence.notificationLifetime.unchanged);assert.match(evidence.notificationLifetime.message,/Enter a lesson title/);
  evidence.labUnchanged=await run("JSON.stringify({rfOn:sim.rfOn,running:sim.running,processTime:sim.processTime,etchDepth:sim.etchDepth,maskRemain:sim.maskRemain,icpPower:sim.icpPower,biasPower:sim.biasPower,pressure:sim.pressure,flows:sim.flows})===__keyboardLab");assert.equal(evidence.labUnchanged,true);
  return evidence;
}
