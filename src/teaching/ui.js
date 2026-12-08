// plasma-teaching-ui:start
let teachingGallery=seedTeachingGallery(),teachingIndex=0,teachingImportGeneration=0;
let presentationMode='laboratory';
const teachEl=id=>document.getElementById(id);
const teachingInputs=new Map();

const teachingThumbCache=new Map(),teachingLiveThumbs=new Map();
let teachingDragId=null,teachingPendingThumb=null,teachingGPUThumbInFlight=false,teachingFieldDrawn=false,teachingPresenting=false;
let teachingCallouts=[],teachingLastAnnotationFrame=-1;

const teachingDrafts=new Map(),teachingUndoStack=[],teachingRedoStack=[],TEACHING_HISTORY_LIMIT=12;
let teachingFocusInstrument=null,teachingUXLast='',teachingLabCollapsed=false,teachingLabDocked=false;
function teachingReadDraft(){
  if(!teachingPresentation)return null;
  const saved=teachingGallery.steps[teachingIndex];
  return {id:saved.id,title:teachEl('teachingEditTitle').value,description:teachEl('teachingEditDescription').value,notes:teachEl('teachingEditNotes').value,
    ...teachingCopyStep(teachingPresentation),orbit:teachingPose(teachingCameraTransition?.to??teachingPresentation.orbit)};
}
function teachingIsDirty(){
  return !!teachingPresentation&&teachingDraftKey(teachingReadDraft())!==teachingDraftKey(teachingGallery.steps[teachingIndex]);
}
function teachingStashDraft(){
  const draft=teachingReadDraft();if(!draft)return;
  if(teachingDraftKey(draft)===teachingDraftKey(teachingGallery.steps[teachingIndex]))teachingDrafts.delete(draft.id);
  else teachingDrafts.set(draft.id,draft);
}
function teachingDraftIds(){
  const ids=new Set(teachingDrafts.keys());
  if(teachingPresentation){const id=teachingGallery.steps[teachingIndex].id;if(teachingIsDirty())ids.add(id);else ids.delete(id);}
  return ids;
}
function teachingSnapshot(){
  teachingStashDraft();
  return {gallery:structuredClone(teachingGallery),drafts:Array.from(teachingDrafts,([id,s])=>[id,structuredClone(s)]),id:teachingGallery.steps[teachingIndex]?.id};
}
function teachingPushHistory(stack,snapshot){stack.push(snapshot);if(stack.length>TEACHING_HISTORY_LIMIT)stack.shift();}
function teachingRemember(){teachingPushHistory(teachingUndoStack,teachingSnapshot());teachingRedoStack.length=0;}
function teachingUndoRedo(redo=false){
  const focus=document.activeElement;
  const source=redo?teachingRedoStack:teachingUndoStack,target=redo?teachingUndoStack:teachingRedoStack;
  if(!source.length)return;
  const current=teachingSnapshot(),next=source.pop();teachingPushHistory(target,current);
  teachingGallery=next.gallery;teachingDrafts.clear();for(const [id,s] of next.drafts)teachingDrafts.set(id,s);
  const ids=new Set(teachingGallery.steps.map(s=>s.id));for(const id of teachingLiveThumbs.keys())if(!ids.has(id))teachingLiveThumbs.delete(id);
  teachingApply(Math.max(0,teachingGallery.steps.findIndex(s=>s.id===next.id)),false,true);
  teachEl('teachingStatus').textContent=(redo?'Redid':'Undid')+' gallery change · session snapshot restored';teachingUXSync();
  teachingFocusAfterChange(focus);
}
function teachingFocusAfterChange(previous,fallback=null){
  if(!previous||previous===document.body)return;
  // A render may already have restored a replaced thumbnail by stable ID.
  if(document.activeElement!==document.body&&document.activeElement!==previous)return;
  if(previous.isConnected&&!previous.disabled&&previous.getClientRects().length)return;
  const target=fallback??teachEl(teachingPresenting?'teachingPresentTitle':'teachingSelect');
  if(target.tabIndex<0&&!target.hasAttribute('tabindex'))target.tabIndex=-1;
  target.focus();
}
function teachingNavigate(index){
  if(!Number.isInteger(index)||index<0||index>=teachingGallery.steps.length||index===teachingIndex)return;
  const focus=document.activeElement,fromCard=focus?.closest?.('.teaching-thumb');
  teachingStashDraft();teachingApply(index,true,true,fromCard?teachingGallery.steps[index].id:undefined);
  teachingFocusAfterChange(focus);
}
function teachingRevert(){
  if(!teachingPresentation)return;if(!teachingIsDirty()){teachEl('teachingStatus').textContent='Current step already matches its saved state';return;}
  teachingRemember();teachingDrafts.delete(teachingGallery.steps[teachingIndex].id);
  teachingApply(teachingIndex,false);teachEl('teachingStatus').textContent='Working draft reverted · Undo can restore it';teachingUXSync();
}
function teachingReportRejection(message){
  teachEl('teachingStatus').textContent=message;
  // The editor status is hidden during lecture; retain it and also expose the
  // reason through the existing visible, accessible application alert.
  if(teachingPresenting)showNotification(message,'error');
}
function teachingSaveAllDrafts(){
  if(!teachingPresentation)return;
  teachingStashDraft();if(!teachingDrafts.size){teachEl('teachingStatus').textContent='No unsaved drafts';return;}
  try{
    // Validate the complete candidate before any saved gallery mutation.
    const next=teachingMergeDrafts(teachingGallery,teachingDrafts),count=teachingDrafts.size;
    teachingCommit(next.steps,teachingIndex);teachingDrafts.clear();teachingApply(teachingIndex,false);teachEl('teachingStatus').textContent='Saved '+count+' draft'+(count===1?'':'s');
  }catch(e){teachingReportRejection('Save all rejected: '+e.message+' · no saved steps changed');}
  teachingUXSync();
}
function teachingFilterThumbs(reveal=false,ids=teachingDraftIds()){
  const list=teachEl('teachingStepList'),query=teachEl('teachingSearch').value,only=teachEl('teachingDraftFilter').checked;
  list.classList.toggle('compact-gallery',teachEl('teachingCompactGallery').checked);
  let count=0,active=null;
  for(const thumb of list.children){
    const i=Number(thumb.dataset.stepIndex),step=teachingGallery.steps[i];if(!step)continue;
    const draft=ids.has(step.id),working=i===teachingIndex&&teachingPresentation?teachingReadDraft():teachingDrafts.get(step.id);
    const show=teachingSearchMatches(working||step,query)&&(!only||draft);
    thumb.hidden=!show;thumb.classList.toggle('hidden',!show);thumb.dataset.draft=String(draft);
    const caption=working?(working.title.trim()?working.title:'Untitled draft'):step.title;
    const title=thumb.querySelector('span'),text=(i+1)+'. '+caption;
    if(title.textContent!==text)title.textContent=text;
    thumb.setAttribute('aria-label','Step '+(i+1)+': '+caption+(draft?' (draft)':''));
    const tag=thumb.querySelector('small'),label=thumb.dataset.captureKind+(draft?' · Draft':'');
    if(tag.textContent!==label)tag.textContent=label;
    if(show)count++;if(show&&i===teachingIndex)active=thumb;
  }
  const countText=count+'/'+teachingGallery.steps.length;
  if(teachEl('teachingBrowseCount').textContent!==countText)teachEl('teachingBrowseCount').textContent=countText;
  teachEl('teachingNoMatches').classList.toggle('hidden',count!==0);
  if(reveal&&active)teachingRevealThumb(active);
}
function teachingRevealThumb(thumb){
  if(!teachEl('teachingBrowser').open)return;
  const list=teachEl('teachingStepList'),a=thumb.getBoundingClientRect(),b=list.getBoundingClientRect();
  if(list.classList.contains('compact-gallery')){if(a.top<b.top)list.scrollTop+=a.top-b.top;else if(a.bottom>b.bottom)list.scrollTop+=a.bottom-b.bottom;}
  else{if(a.left<b.left)list.scrollLeft+=a.left-b.left;else if(a.right>b.right)list.scrollLeft+=a.right-b.right;}
}
function teachingUXSync(force=false){
  if(!teachingPresentation)return;
  const ids=teachingDraftIds(),dirty=ids.has(teachingGallery.steps[teachingIndex].id),count=Object.values(teachingPresentation.layers).filter(Boolean).length;
  const key=JSON.stringify([teachingIndex,[...ids].sort(),count,teachingUndoStack.length,teachingRedoStack.length,...['teachingEditTitle','teachingEditDescription','teachingEditNotes'].map(id=>teachEl(id).value)]);
  if(!force&&teachingUXLast===key)return;teachingUXLast=key;
  const label=dirty?'Working draft':'Saved step',suffix=ids.size?' · '+ids.size+' draft'+(ids.size===1?'':'s'):'';
  for(const id of ['teachingDraftStatus','teachingPresentDraft']){const e=teachEl(id);e.textContent=label+suffix;e.dataset.dirty=String(dirty);}
  for(const id of ['teachingSave','teachingPresentSave','teachingRestore','teachingSaveAll'])teachEl(id).disabled=false;
  teachEl('teachingSave').dataset.dirty=teachEl('teachingPresentSave').dataset.dirty=String(dirty);teachEl('teachingSaveAll').dataset.dirty=String(ids.size>0);
  teachEl('teachingUndo').disabled=!teachingUndoStack.length;teachEl('teachingRedo').disabled=!teachingRedoStack.length;
  teachEl('teachingLayerCount').textContent=count+'/20 visible';
  teachingFilterThumbs(false,ids);
}
function teachingScrollTo(target,focus=false){
  if(!target)return;
  for(let e=target;e&&e!==document.body;e=e.parentElement)if(e.tagName==='DETAILS')e.open=true;
  const root=teachingPresenting?teachEl('teachingFieldInset'):teachEl('teachingPanel'),sticky=teachingPresenting?teachEl('referenceNavigator'):teachEl('teachingWorkspaceBar');
  const pad=(getComputedStyle(sticky).position==='sticky'?sticky.offsetHeight:0)+12,top=root.scrollTop+target.getBoundingClientRect().top-root.getBoundingClientRect().top-pad;
  root.scrollTop=Math.max(0,top);
  if(focus){const node=target.querySelector('summary,h4,h3')||target;if(node.tabIndex<0&&!node.hasAttribute('tabindex'))node.tabIndex=-1;node.focus({preventScroll:true});}
}
function teachingRevealFocus(root){
  const focused=document.activeElement;if(!root.contains(focused))return;
  const header=teachEl(root.id==='teachingPanel'?'teachingWorkspaceBar':'referenceNavigator');
  if(header.contains(focused))return;
  // Native Tab can leave a partially visible thumbnail inside its own list.
  // Reveal that inner viewport before measuring the enclosing Teaching panel.
  const list=focused.closest('#teachingStepList');if(list)revealScrollFocus(list);
  const before=!!(header.compareDocumentPosition(focused)&Node.DOCUMENT_POSITION_FOLLOWING);
  const inset=before&&getComputedStyle(header).position==='sticky'?Math.max(0,header.getBoundingClientRect().bottom-root.getBoundingClientRect().top-root.clientTop):0;
  revealScrollFocus(root,inset);
}
const REFERENCE_UX_GROUPS=Object.freeze([...new Set(Object.values(TEACHING_INSTRUMENTS).flatMap(x=>x.groups))]);
function teachingReferenceUX(){
  const p=teachingPresentation?.physical;if(!p)return;
  const select=teachEl('referenceJumpSelect'),key=select.value;
  if(teachingFocusInstrument&&!teachingInstrumentActive(p,teachingFocusInstrument))teachingFocusInstrument=null;
  const keep=teachingFocusInstrument?TEACHING_INSTRUMENTS[teachingFocusInstrument].groups:null;
  for(const id of REFERENCE_UX_GROUPS){const e=teachEl(id),hide=keep&&!keep.includes(id);if(hide){if(e.dataset.uxHidden!=='true')e.dataset.uxHidden='true';}else if(e.dataset.uxHidden)delete e.dataset.uxHidden;}
  const put=(id,value)=>{const e=teachEl(id);if(e.textContent!==value)e.textContent=value;};
  put('referenceJumpOpen',teachingInstrumentActive(p,key)?'Open':'Enable & open');
  const focus=teachEl('referenceFocus'),pressed=String(!!keep);if(focus.getAttribute('aria-pressed')!==pressed)focus.setAttribute('aria-pressed',pressed);
  put('referenceFocus',keep?'Show all':'Focus');
  put('referenceNavStatus',keep?'Focused: '+Array.from(select.options).find(o=>o.value===teachingFocusInstrument)?.textContent+' · other settings retained':'All enabled instruments visible');
  const fieldFocus=!keep||keep.includes('physicalRefFieldControls')||teachingFocusInstrument==='energy'&&p.energyUseProbe;
  teachEl('referenceQuickDrive').classList.toggle('hidden',!fieldFocus);
  const drive=teachEl('referenceDriveQuick');if(drive.value!==p.mode)drive.value=p.mode;
  for(const btn of teachEl('referenceQuickDrive').querySelectorAll('[data-reference-phase]')){
    btn.disabled=p.mode!=='rf';const on=String(p.mode==='rf'&&Number(btn.dataset.referencePhase)===p.phase%360);
    if(btn.getAttribute('aria-pressed')!==on)btn.setAttribute('aria-pressed',on);
  }
  const dock=teachEl('referenceDockLab');dock.classList.toggle('hidden',!teachingPresenting||window.innerWidth<1280);
  dock.setAttribute('aria-pressed',String(teachingLabDocked));
  put('referenceDockLab',teachingLabDocked?'Overlay lab':'Dock lab beside chamber');
}
function teachingLectureLayoutSync(){
  const p=teachingPresentation?.physical,visible=!!p&&(p.enabled||teachingPresentation.fieldStudy),dock=teachingPresenting&&teachingLabDocked&&!teachingLabCollapsed&&visible;
  const body=document.body,changed=body.classList.contains('teaching-lab-docked')!==dock;
  body.classList.toggle('teaching-lab-docked',dock);body.classList.toggle('teaching-lab-collapsed',teachingPresenting&&teachingLabCollapsed);
  const button=teachEl('teachingPresentLab'),pressed=String(teachingPresenting&&visible&&!teachingLabCollapsed);
  if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
  const label=!p?.enabled?'Open lab':teachingLabCollapsed?'Show lab':'Hide lab';if(button.textContent!==label)button.textContent=label;
  if(changed)resizeView();
}
function teachingOpenInstrument(key,focus=!!teachingFocusInstrument){
  const p=teachingPresentation?.physical;if(!p||!teachingEnableInstrument(p,key))return;
  teachEl('referenceJumpSelect').value=key;teachingFocusInstrument=focus?key:null;
  if(teachingPresenting){teachingLabCollapsed=false;teachingLectureLayoutSync();}
  teachEl('physicalRefPanel').open=true;
  const target=teachEl(TEACHING_INSTRUMENTS[key].target);if(target.tagName==='DETAILS')target.open=true;
  physicalReferenceRender();teachingReferenceUX();teachingScrollTo(target,true);
}
function teachingToggleLectureLab(){
  if(!teachingPresenting||!teachingPresentation)return;
  const p=teachingPresentation.physical;
  if(!p.enabled){p.enabled=true;teachingLabCollapsed=false;physicalReferenceRender();}
  else teachingLabCollapsed=!teachingLabCollapsed;
  teachingLectureLayoutSync();
}

function teachingSignature(step){const p=step.physical,field=p?.enabled&&p.worldFields&&step.dimension==='3d'&&(p.B||p.E||p.trace||p.worldSection||p.worldProbe||p.worldFaraday||p.scalarKind!=='none'||p.profileGuide&&p.profileKind!=='none'||p.gauss&&p.gaussWorld)?[worldFieldKey(p,[p.plane,p.angle,p.offset].join('/')),p.worldWidth,scalarWorldSignature(p)]:null;return JSON.stringify([step.layers,teachingPose(step.orbit),step.dimension,step.look,field]);}
function teachingThumbnail(step){
  const saved=teachingLiveThumbs.get(step.id),sig=teachingSignature(step);
  if(saved?.sig===sig)return saved;
  const key=JSON.stringify(step.layers);
  if(teachingThumbCache.has(key))return teachingThumbCache.get(key);
  const c=document.createElement('canvas');c.width=180;c.height=120;
  // Static, explicitly illustrative reference state, not a process snapshot.
  const reference={...initialSim,rfOn:true,ne:1,sheathWidth:1,time:0};
  drawChamber(c,teachingCopyStep(step),reference,false);
  const result={src:c.toDataURL('image/png'),kind:'2D preview'};
  if(teachingThumbCache.size>=64)teachingThumbCache.delete(teachingThumbCache.keys().next().value);
  teachingThumbCache.set(key,result);return result;
}
function teachingRequestThumbnail(){
  if(teachingGPUThumbInFlight||pngCapturePending){teachEl('teachingStatus').textContent='Capture already in progress; retry when finished.';return;}
  const step=teachingGallery.steps[teachingIndex];
  if(teachingCameraTransition||teachingSignature(step)!==teachingSignature(teachingPresentation)){
    teachEl('teachingStatus').textContent='Save the working view and let the camera settle before capturing.';return;
  }
  teachingPendingThumb={id:step.id,sig:teachingSignature(step),deadline:performance.now()+10000};
  teachEl('teachingStatus').textContent='Live thumbnail requested';
}
function teachingFinishThumbnail(source,kind,expected=teachingPendingThumb){
  const request=teachingPendingThumb;if(!request||request!==expected)return;
  if(!teachingPresentation||teachingGallery.steps[teachingIndex].id!==request.id||teachingSignature(teachingPresentation)!==request.sig){teachingPendingThumb=null;return;}
  if(performance.now()>request.deadline){teachingPendingThumb=null;teachingReportRejection('Thumbnail capture timed out; retry.');return;}
  teachingPendingThumb=null;
  try{
    const c=document.createElement('canvas');c.width=180;c.height=120;const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#06111a';ctx.fillRect(0,0,180,120);
    const scale=Math.min(180/source.width,120/source.height),w=source.width*scale,h=source.height*scale;
    ctx.drawImage(source,(180-w)/2,(120-h)/2,w,h);
    // A completely empty/constant frame is not a successful capture.
    const left=Math.ceil((180-w)/2),top=Math.ceil((120-h)/2),right=Math.floor((180+w)/2),bottom=Math.floor((120+h)/2);
    if(right<=left||bottom<=top)throw Error('Render size unavailable');
    const pixels=ctx.getImageData(left,top,right-left,bottom-top).data;
    let lo=255,hi=0;
    for(let i=0;i<pixels.length;i+=4){const v=Math.max(pixels[i],pixels[i+1],pixels[i+2]);lo=Math.min(lo,v);hi=Math.max(hi,v);}
    if(hi-lo<8)throw Error('Empty or unavailable render; use the 2D preview');
    teachingLiveThumbs.set(request.id,{src:c.toDataURL('image/png'),kind,sig:request.sig});
    if(teachingLiveThumbs.size>64)teachingLiveThumbs.delete(teachingLiveThumbs.keys().next().value);
    teachingRenderList();teachEl('teachingStatus').textContent=kind+' saved for this session';
  }catch(e){teachingReportRejection('Thumbnail not captured: '+e.message);}
}
function teachingFieldRender(){
  const on=!!teachingPresentation?.fieldStudy;
  teachEl('teachingFieldStudy').checked=on;
  teachEl('teachingFieldContent').classList.toggle('hidden',!on);
  if(on)teachEl('teachingFieldPanel').open=true;
  if(!on||teachingFieldDrawn)return;
  const ctx=teachEl('teachingFieldCanvas').getContext('2d',{willReadFrequently:true});
  const angle=Number(teachEl('teachingFieldPlane').value)*Math.PI/180,sign=Number(teachEl('teachingFieldPolarity').value);
  const samples=teachingFieldSamples(angle),ref=Math.max(...samples.map(p=>p.magnitude)),px=x=>160+x*1.03,py=y=>105-y*1.03;
  ctx.fillStyle='#07151f';ctx.fillRect(0,0,320,210);
  ctx.strokeStyle='#345365';ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(px(0),py(-95));ctx.lineTo(px(0),py(95));ctx.moveTo(px(-140),py(0));ctx.lineTo(px(140),py(0));ctx.stroke();
  for(const p of samples){
    const [bx,by]=p.b,mag=Math.hypot(bx,by);if(mag<1e-10)continue;
    const dx=sign*bx/mag,dy=-sign*by/mag,x=px(p.x),y=py(p.y);
    const length=4+4*Math.sqrt(p.magnitude/ref),alpha=.25+.75*Math.sqrt(p.magnitude/ref);
    ctx.strokeStyle='rgba(124,219,255,'+alpha+')';ctx.beginPath();
    ctx.moveTo(x-dx*length*.5,y-dy*length*.5);ctx.lineTo(x+dx*length*.5,y+dy*length*.5);
    ctx.lineTo(x+dx*(length*.5-3)-dy*2,y+dy*(length*.5-3)+dx*2);
    ctx.moveTo(x+dx*length*.5,y+dy*length*.5);ctx.lineTo(x+dx*(length*.5-3)+dy*2,y+dy*(length*.5-3)-dx*2);ctx.stroke();
  }
  // Mark exact intersections of the helical centreline with z=0.
  ctx.fillStyle='#df9962';
  for(let k=-1;k<=9;k++){const t=(angle+k*Math.PI-ICP_WINDING.startAngle)/(2*Math.PI*ICP_WINDING.turns);if(t<0||t>1)continue;const p=icpFrame(t).center;ctx.beginPath();ctx.arc(px(p[0]*Math.cos(angle)+p[2]*Math.sin(angle)),py(p[1]),3,0,2*Math.PI);ctx.fill();}
  teachingFieldDrawn=true;
}
function teachingRenderAnnotations(){
  const overlay=teachEl('teachingAnnotationOverlay'),list=teachEl('teachingAnnotationList');
  overlay.replaceChildren();list.replaceChildren();teachingCallouts=[];
  if(!teachingPresentation)return;
  for(const annotation of teachingPresentation.annotations){
    const label=document.createElement('span');label.className='teaching-callout';label.textContent=annotation.text;label.hidden=true;overlay.append(label);
    teachingCallouts.push({layer:annotation.layer,label});
    const row=document.createElement('div');row.className='teaching-annotation-row';const name=document.createElement('span');name.textContent=annotation.text;
    const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+annotation.text);remove.onclick=()=>{teachingPresentation.annotations=teachingPresentation.annotations.filter(a=>a.layer!==annotation.layer);teachingRenderAnnotations();};
    row.append(name,remove);list.append(row);
  }
  teachingLastAnnotationFrame=-1;teachingUXSync();
}
function teachingPositionAnnotations(chamber){
  if(!teachingPresentation||!teachingCallouts.length)return;
  // Position at most 15 Hz, using the same last submitted camera matrix.
  const now=performance.now();if(teachingLastAnnotationFrame>=0&&now-teachingLastAnnotationFrame<66)return;
  teachingLastAnnotationFrame=now;
  const show=teachEl('teachingShowLabels').checked,w=viewport.clientWidth,h=viewport.clientHeight;
  const scale=Math.min(w/720,h/480),ox=(w-720*scale)/2,oy=(h-480*scale)/2;
  for(const {layer,label} of teachingCallouts){
    const a=TEACHING_ANCHORS[layer];
    const p=chamber?teachingProjectPoint(chamber.uniforms,a):[(ox+a[3]*scale)/w,(oy+a[4]*scale)/h];
    const available=show&&teachingVisible(layer)&&!!p&&w>0&&h>0&&(!['potential','etch'].includes(layer)||!!chamber);
    label.hidden=!available;if(!available)continue;
    label.style.left=Math.max(10,Math.min(90,p[0]*100))+'%';label.style.top=Math.max(16,Math.min(95,p[1]*100))+'%';
  }
}
function teachingPresent(value){
  teachingPresenting=!!value&&!!teachingPresentation;
  teachingLabCollapsed=false;document.body.classList.remove('teaching-lab-collapsed');
  document.body.classList.toggle('teaching-present',teachingPresenting);
  teachEl('teachingPresentToggle').setAttribute('aria-pressed',String(teachingPresenting));
  teachEl('teachingPresentToggle').textContent=teachingPresenting?'Exit presentation':'Present lesson';
  (teachingPresenting?teachEl('teachingFieldInset'):teachEl('teachingFieldPanel')).append(teachEl('teachingFieldContent'));
  (teachingPresenting?teachEl('teachingFieldInset'):teachEl('physicalRefPanel')).append(teachEl('physicalRefContent'));
  teachingLectureLayoutSync();resizeView();teachingHistoryReset();teachingUXSync(true);if(teachingPresentation)teachingReferenceUX();
  if(teachingPresenting){teachEl('teachingFieldInset').scrollTop=0;teachEl('teachingPresentExit').focus({preventScroll:true});}else if(teachingPresentation)teachEl('teachingPresentToggle').focus({preventScroll:true});
}
function teachingPresentReadout(){
  const step=teachingReadDraft()??teachingGallery.steps[teachingIndex];
  const title=(teachingIndex+1)+' / '+teachingGallery.steps.length+' · '+(step.title||'Untitled draft');
  if(teachEl('teachingPresentTitle').textContent!==title)teachEl('teachingPresentTitle').textContent=title;
  teachEl('teachingPresentText').textContent=step.description;
  teachEl('teachingPresentPrev').disabled=teachingIndex===0;
  teachEl('teachingPresentNext').disabled=teachingIndex===teachingGallery.steps.length-1;
}

function teachingHistoryReset(){
  const graph=gpu?.chamber?.kinetic;
  if(graph){graph.temporal?.reset(null,'teaching presentation changed');graph.historyValid=false;graph.previousImageValid=false;}
}
function teachingSyncRenderer(){
  showRenderer();
  if(teachingDimension()==='3d'&&gpu)prepare3D(gpu,gpuSession.signal);
  teachingRFReadout();
}
function teachingRFReadout(){
  if(!teachingPresentation)return;
  teachEl('teachingRF').textContent=sim.rfOn?'Switch RF off':'Switch RF on';
  teachEl('teachingPresentRF').textContent=sim.rfOn?'RF on · switch off':'RF off · switch on';
  const backend=visible3D()?'3D WebGPU':'2D schematic — camera/relief/potential/clouds/FX are 3D only';
  teachEl('teachingRFStatus').textContent=(sim.rfOn?'RF on':'RF off')+' · '+(sim.ne>0?'discharge active':'no discharge')+' · '+backend;
  teachingUXSync();
}
function teachingRenderLayers(){
  for(const [key,input] of teachingInputs)input.checked=teachingPresentation.layers[key];
}
function teachingSetLayers(keys){
  teachingPresentation.layers=teachingMask(keys);
  teachingRenderLayers();teachingHistoryReset();teachingLastAnnotationFrame=-1;teachingUXSync();
}
function teachingRenderList(focusStepId){
  const select=teachEl('teachingSelect'),list=teachEl('teachingStepList');
  const focused=list.contains(document.activeElement)?document.activeElement.closest('.teaching-thumb'):null;
  const restoreId=focusStepId??focused?.dataset.stepId;
  select.replaceChildren();list.replaceChildren();
  teachingGallery.steps.forEach((step,i)=>{
    const opt=document.createElement('option');opt.value=String(i);opt.textContent=(i+1)+'. '+step.title;select.append(opt);
    const thumb=document.createElement('button');thumb.type='button';thumb.className='teaching-thumb';thumb.dataset.stepIndex=String(i);thumb.dataset.stepId=step.id;thumb.setAttribute('aria-current',String(i===teachingIndex));thumb.setAttribute('aria-label','Step '+(i+1)+': '+step.title);
    const image=document.createElement('img'),view=teachingThumbnail(step);
    image.src=view.src;image.alt='';image.draggable=false;
    const tag=document.createElement('small');tag.textContent=view.kind;thumb.dataset.captureKind=view.kind;
    const title=document.createElement('span');title.textContent=(i+1)+'. '+step.title;thumb.append(image,title,tag);thumb.onclick=()=>teachingNavigate(i);thumb.draggable=true;
    thumb.ondragstart=e=>{teachingDragId=step.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',step.id);};
    thumb.ondragover=e=>{if(teachingDragId&&teachingDragId!==step.id){e.preventDefault();thumb.classList.add('drag-over');}};
    thumb.ondragleave=()=>thumb.classList.remove('drag-over');
    thumb.ondragend=()=>{teachingDragId=null;thumb.classList.remove('drag-over');};
    thumb.ondrop=e=>{e.preventDefault();thumb.classList.remove('drag-over');const from=teachingDragId;teachingDragId=null;
      const next=teachingMoveStep(teachingGallery.steps,from,step.id);if(next){const id=teachingGallery.steps[teachingIndex].id;teachingCommit(next,next.findIndex(x=>x.id===id));}};
    list.append(thumb);
  });
  select.value=String(teachingIndex);
  teachEl('teachingPrev').disabled=teachEl('teachingUp').disabled=teachingIndex===0;
  teachEl('teachingNext').disabled=teachEl('teachingDown').disabled=teachingIndex===teachingGallery.steps.length-1;
  teachEl('teachingDelete').disabled=teachingGallery.steps.length===1;
  teachEl('teachingCapture').disabled=teachEl('teachingDuplicate').disabled=teachingGallery.steps.length>=TEACHING_LIMIT;
  teachingPresentReadout();teachingFilterThumbs(true);teachingUXSync(true);
  if(restoreId){
    const cards=[...list.children],thumb=cards.find(card=>card.dataset.stepId===restoreId&&!card.hidden)||cards.find(card=>card.dataset.stepId===teachingGallery.steps[teachingIndex].id&&!card.hidden);
    if(thumb){teachingRevealThumb(thumb);thumb.focus({preventScroll:true});}
    else teachEl('teachingSearch').focus();
  }
}
function teachingApply(index,animate=true,restoreDraft=false,focusStepId){
  if(!Number.isInteger(index)||index<0||index>=teachingGallery.steps.length)return;
  const previous=teachingPresentation,oldIndex=teachingIndex;teachingCancelCamera();teachingPendingThumb=null;
  referenceStop();teachingIndex=index;
  const saved=teachingGallery.steps[index],step=restoreDraft&&teachingDrafts.has(saved.id)?teachingDrafts.get(saved.id):saved;
  teachingFocusInstrument=null;
  teachingPresentation=teachingCopyStep(step);
  if(animate&&index!==oldIndex&&previous?.dimension==='3d'&&step.dimension==='3d'&&visible3D()&&teachEl('teachingAnimateCamera').checked&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    teachingCameraTransition={from:teachingPose(previous.orbit),to:step.orbit.slice(),start:performance.now(),duration:550};
    teachingPresentation.orbit=teachingCameraTransition.from.slice();
  }
  teachEl('teachingTitle').textContent=step.title;
  teachEl('teachingDescription').textContent=step.description;
  teachEl('teachingEditTitle').value=step.title;
  teachEl('teachingEditDescription').value=step.description;
  teachEl('teachingEditNotes').value=step.notes;
  teachEl('teachingLook').value=step.look;
  teachEl('teachingPanel').querySelector('h2').textContent=teachingGallery.title;
  teachEl('teachingGalleryTitle').value=teachingGallery.title;
  teachEl('teachingStatus').textContent=(index+1)+' / '+teachingGallery.steps.length+' · Presentation only · process continues';
  teachingRenderLayers();teachingRenderList(focusStepId);teachingRenderAnnotations();teachingFieldRender();physicalReferenceRender();teachingSyncRenderer();teachingHistoryReset();teachingUXSync(true);
  // Apply also follows drag/drop, undo and delayed reads, which need not emit
  // an input/change/click event inside the editor's delegated recovery roots.
  teachingQueueRecovery();
}
function teachingSetMode(mode){
  if(!['laboratory','teaching','creative'].includes(mode))return;
  if(mode!==presentationMode){teachingImportGeneration++;if(presentationMode==='teaching'){teachingStashDraft();teachingRecoveryFlush();}}
  presentationMode=mode;
  document.body.classList.toggle('mode-teaching',mode==='teaching');
  document.body.classList.toggle('mode-creative',mode==='creative');
  teachEl('presentationMode').value=mode;
  if(mode==='teaching'){if(!teachingPresentation)teachingApply(teachingIndex,false,true);}
  else{referenceStop();teachingCancelCamera();teachingPendingThumb=null;teachingPresentation=null;physicalReferenceRender();teachingPresent(false);teachingRenderAnnotations();teachingHistoryReset();if(mode==='creative'&&teachEl('vizPanel').style.display==='none')toggleWindow('vizPanel');}
  resizeView();teachingSyncRenderer();
}
function teachingWorkingStep(id){
  const title=teachEl('teachingEditTitle').value.trim();if(!title)throw Error('Enter a lesson title before saving or capturing');
  return {id,title,description:teachEl('teachingEditDescription').value,notes:teachEl('teachingEditNotes').value,
    layers:{...teachingPresentation.layers},orbit:teachingPose(teachingCameraTransition?.to??teachingPresentation.orbit),dimension:teachingPresentation.dimension,look:teachingPresentation.look,annotations:teachingPresentation.annotations.map(a=>({...a})),fieldStudy:teachingPresentation.fieldStudy,physical:validatePhysicalReference(teachingPresentation.physical)};
}
function teachingCommit(steps,index){
  // Validation precedes all live gallery changes; only presentation data is accepted.
  const next=validateTeachingGallery({schema:TEACHING_SCHEMA,title:teachingGallery.title,steps});
  teachingRemember();teachingGallery=next;
  const ids=new Set(next.steps.map(s=>s.id));for(const id of teachingLiveThumbs.keys())if(!ids.has(id))teachingLiveThumbs.delete(id);
  for(const [id,draft] of teachingDrafts){const saved=next.steps.find(s=>s.id===id);if(!saved||teachingDraftKey(draft)===teachingDraftKey(saved))teachingDrafts.delete(id);}
  teachingApply(index,false,true);
}
function teachingEdit(action){
  const focus=document.activeElement;
  try{
    const steps=teachingGallery.steps.slice(),i=teachingIndex,current=steps[i];let target=i;
    if(action==='save'){if(!teachingIsDirty()){teachEl('teachingStatus').textContent='Step already saved';return;}steps[i]=teachingWorkingStep(current.id);}
    else if(action==='capture'){
      if(steps.length>=TEACHING_LIMIT)throw Error('Gallery is full');
      steps.splice(i+1,0,teachingWorkingStep(teachingNextId(teachingGallery)));target=i+1;
    }else if(action==='duplicate'){
      if(steps.length>=TEACHING_LIMIT)throw Error('Gallery is full');
      const copy=structuredClone(current);copy.id=teachingNextId(teachingGallery);copy.title=(copy.title.slice(0,89)+' copy');steps.splice(i+1,0,copy);target=i+1;
    }else if(action==='up'||action==='down'){
      target=i+(action==='up'?-1:1);if(target<0||target>=steps.length)return;
      [steps[i],steps[target]]=[steps[target],steps[i]];
    }else if(action==='delete'){
      if(steps.length<=1)return;steps.splice(i,1);target=Math.min(i,steps.length-1);
    }else return;
    teachingCommit(steps,target);
    if(action==='capture'){teachingDrafts.delete(current.id);teachingUXSync(true);}
    if(action==='save'){teachingDrafts.delete(current.id);teachingApply(target,false);}
    showNotification('Gallery step updated');teachingUXSync(true);teachingFocusAfterChange(focus);
  }catch(e){teachingReportRejection('Gallery edit rejected: '+e.message);}
}
// plasma-teaching-recovery:start
const TEACHING_RECOVERY_KEY='prettyplasma.teaching-recovery/1',TEACHING_RECOVERY_PREF='prettyplasma.teaching-recovery-enabled/1';
let teachingRecoveryTimer=null,teachingRecoveryPending=false,teachingRecoveryRaw=null;
function teachingSessionSnapshot(){
  const state=teachingSnapshot();
  return {schema:TEACHING_SESSION_SCHEMA,gallery:state.gallery,drafts:state.drafts.map(([,draft])=>draft),selected:state.id};
}
function teachingRestoreSession(data){
  const next=validateTeachingSession(data); // Complete validation precedes mutation.
  teachingRemember();
  teachingGallery=next.gallery;teachingDrafts.clear();for(const draft of next.drafts)teachingDrafts.set(draft.id,draft);
  teachingLiveThumbs.clear();teachingThumbCache.clear();teachEl('teachingSearch').value='';teachEl('teachingDraftFilter').checked=false;
  teachingApply(teachingGallery.steps.findIndex(s=>s.id===next.selected),false,true);
  teachEl('teachingStatus').textContent='Teaching session restored · '+next.drafts.length+' working draft(s) · Undo available';
  return next;
}
function teachingRecoveryMessage(text,error=false){
  teachEl('teachingRecoveryStatus').textContent=text;
  // A file read or automatic recovery can finish after the editor is hidden.
  if(error&&teachingPresenting)showNotification(text,'error');
}
function teachingRecoveryButtons(){
  for(const id of ['teachingRecoveryRestore','teachingRecoveryDelete'])teachEl(id).disabled=teachingRecoveryRaw===null;
}
function teachingRecoveryRead(external=false){
  teachingRecoveryRaw=localStorage.getItem(TEACHING_RECOVERY_KEY);teachingRecoveryPending=teachingRecoveryRaw!==null;
  teachingRecoveryButtons();
  if(teachingRecoveryPending)teachingRecoveryMessage((external?'Another tab changed the recovery copy. ':'Recovery copy available. ')+'Restore or forget it before automatic recovery can replace it.');
  else teachingRecoveryMessage(teachEl('teachingRecoveryEnabled').checked?'Automatic recovery is on. No recovery copy yet.':'Automatic recovery is off. Export a session backup to keep working drafts.');
}
function teachingRecoveryExternal(){
  if(teachingRecoveryTimer!==null)clearTimeout(teachingRecoveryTimer);teachingRecoveryTimer=null;
  const permitted=localStorage.getItem(TEACHING_RECOVERY_PREF)==='1',stored=localStorage.getItem(TEACHING_RECOVERY_KEY);
  if(stored!==teachingRecoveryRaw)teachingRecoveryRead(true);
  if(!permitted||stored===null){
    // An external opt-out must win over this tab's stale checkbox and timers.
    // Another tab enabling recovery never opts this tab in automatically.
    teachEl('teachingRecoveryEnabled').checked=false;
    teachingRecoveryMessage(!permitted?'Automatic recovery was turned off in another tab. Current drafts are unchanged.':'Another tab removed the recovery copy. Automatic recovery is paused; enable it again to resume.');
  }
}
function teachingRecoveryWrite(){
  if(!teachEl('teachingRecoveryEnabled').checked||teachingRecoveryPending)return false;
  try{
    // Check the stored preference as well as events: a pagehide flush or timer
    // can run before the external storage event has been delivered to this tab.
    if(localStorage.getItem(TEACHING_RECOVERY_PREF)!=='1'||localStorage.getItem(TEACHING_RECOVERY_KEY)!==teachingRecoveryRaw){teachingRecoveryExternal();return false;}
    const snapshot=teachingSessionSnapshot(),text=teachingSessionText(snapshot);
    if(text!==teachingRecoveryRaw){
      localStorage.setItem(TEACHING_RECOVERY_KEY,text);teachingRecoveryRaw=text;teachingRecoveryButtons();
      teachingRecoveryMessage('Recovery copy saved · '+snapshot.drafts.length+' working draft(s). Export a backup for portable storage.');
    }
    return true;
  }catch(e){teachingRecoveryMessage('Recovery not saved: '+e.message+' · Export a session backup instead.',true);return false;}
}
function teachingQueueRecovery(){
  if(teachingRecoveryTimer!==null||!teachEl('teachingRecoveryEnabled').checked||teachingRecoveryPending)return;
  teachingRecoveryTimer=setTimeout(()=>{teachingRecoveryTimer=null;teachingRecoveryWrite();},750);
}
function teachingRecoveryFlush(){
  if(teachingRecoveryTimer!==null){clearTimeout(teachingRecoveryTimer);teachingRecoveryTimer=null;}
  teachingRecoveryWrite();
}
function initTeachingRecovery(){
  const enabled=teachEl('teachingRecoveryEnabled');
  try{enabled.checked=localStorage.getItem(TEACHING_RECOVERY_PREF)==='1';teachingRecoveryRead();}
  catch(e){enabled.disabled=true;teachingRecoveryMessage('Browser recovery unavailable: '+e.message+' · Export a session backup instead.',true);}
  enabled.onchange=()=>{
    try{
      if(enabled.checked)localStorage.setItem(TEACHING_RECOVERY_PREF,'1');else localStorage.removeItem(TEACHING_RECOVERY_PREF);
      if(!enabled.checked){if(teachingRecoveryTimer!==null)clearTimeout(teachingRecoveryTimer);teachingRecoveryTimer=null;teachingRecoveryMessage('Automatic recovery is off. Existing recovery copy retained.');}
      else if(teachingRecoveryPending)teachingRecoveryMessage('Restore or forget the existing recovery copy before automatic recovery can replace it.');
      else teachingQueueRecovery();
    }catch(e){enabled.checked=false;teachingRecoveryMessage('Browser recovery unavailable: '+e.message+' · Export a session backup instead.',true);}
  };
  teachEl('teachingRecoveryRestore').onclick=()=>{
    ++teachingImportGeneration;
    try{
      const text=localStorage.getItem(TEACHING_RECOVERY_KEY);if(text===null)throw Error('Recovery copy is no longer available');
      teachingRestoreSession(teachingParseSession(text));teachingRecoveryRaw=text;teachingRecoveryPending=false;teachingRecoveryButtons();
      teachingRecoveryMessage('Recovery copy restored · Undo can restore the previous working session.');
    }catch(e){teachingRecoveryMessage('Recovery rejected: '+e.message,true);}
  };
  teachEl('teachingRecoveryDelete').onclick=()=>{
    const focus=document.activeElement;
    enabled.checked=false;if(teachingRecoveryTimer!==null)clearTimeout(teachingRecoveryTimer);teachingRecoveryTimer=null;
    try{
      localStorage.removeItem(TEACHING_RECOVERY_PREF);localStorage.removeItem(TEACHING_RECOVERY_KEY);
      teachingRecoveryRaw=null;teachingRecoveryPending=false;
      teachingRecoveryButtons();teachingRecoveryMessage('Recovery copy forgotten and automatic recovery turned off. Current session is unchanged.');
      teachingFocusAfterChange(focus,enabled.disabled?teachEl('teachingSessionExport'):enabled);
    }catch(e){teachingRecoveryMessage('Could not forget recovery copy: '+e.message,true);}
  };
  teachEl('teachingSessionExport').onclick=()=>{
    try{
      const text=teachingSessionText(teachingSessionSnapshot()),url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');
      a.href=url;a.download='plasma-teaching-session-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      teachingRecoveryMessage('Session backup download requested · saved gallery and working drafts included.');
    }catch(e){teachingRecoveryMessage('Session export rejected: '+e.message,true);}
  };
  teachEl('teachingSessionImport').onclick=()=>teachEl('teachingSessionFile').click();
  teachEl('teachingSessionFile').onchange=async e=>{
    const file=e.target.files?.[0];e.target.value='';if(!file)return;
    const generation=++teachingImportGeneration;
    try{
      teachingCheckFileSize('session',file.size);
      const next=teachingParseSession(await file.text());
      if(generation!==teachingImportGeneration||presentationMode!=='teaching')return;
      teachingRestoreSession(next);teachingRecoveryMessage('Session backup imported · saved steps and working drafts restored · Undo available.');teachingQueueRecovery();
    }catch(error){if(generation===teachingImportGeneration)teachingRecoveryMessage('Session import rejected: '+error.message,true);}
  };
  for(const root of ['teachingPanel','teachingFieldInset','teachingPresenter'])for(const event of ['input','change','click'])teachEl(root).addEventListener(event,e=>{if(!e.target.closest?.('#teachingRecovery'))teachingQueueRecovery();});
  for(const event of ['lostpointercapture','wheel','keydown'])canvas3D.addEventListener(event,teachingQueueRecovery,{passive:true});
  window.addEventListener('pagehide',teachingRecoveryFlush);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)teachingRecoveryFlush();});
  window.addEventListener('storage',e=>{
    if(e.key!==TEACHING_RECOVERY_KEY&&e.key!==TEACHING_RECOVERY_PREF&&e.key!==null)return;
    try{teachingRecoveryExternal();}
    catch(error){teachingRecoveryMessage('Could not read recovery copy: '+error.message,true);}
  });
}
// plasma-teaching-recovery:end

function teachingMotionPreferenceChanged(event){
  if(event.matches){
    referenceStop();
    if(teachingCameraTransition&&teachingPresentation){
      teachingPresentation.orbit=teachingCameraTransition.to.slice();teachingCancelCamera();
    }
  }
  // A media preference can change while the page is idle. Refresh availability
  // without waiting for an unrelated model edit or restarting either animation.
  if(teachingPresentation)referenceSyncInputs(teachingPresentation.physical);
}
function initTeachingUI(){
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',teachingMotionPreferenceChanged);
  // Sticky navigation can cover a natively focused input or canvas. Keep that
  // focus in the unobscured part of its own panel, including after header growth.
  const scrollRoots=['teachingPanel','teachingFieldInset'].map(teachEl),reveal=()=>scrollRoots.forEach(teachingRevealFocus);
  const scrollObserver=new ResizeObserver(reveal);
  for(const root of scrollRoots){root.addEventListener('focusin',()=>teachingRevealFocus(root));scrollObserver.observe(root);}
  for(const id of ['teachingWorkspaceBar','referenceNavigator'])scrollObserver.observe(teachEl(id));
  window.addEventListener('resize',reveal);
  for(const [key,labelText] of TEACHING_LAYERS){
    const row=document.createElement('div');row.className='teaching-layer';
    const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.dataset.layer=key;
    label.append(input,labelText);teachingInputs.set(key,input);
    input.onchange=()=>{teachingPresentation.layers[key]=input.checked;teachingHistoryReset();teachingLastAnnotationFrame=-1;};
    const solo=document.createElement('button');solo.type='button';solo.textContent='Solo';solo.setAttribute('aria-label','Solo '+labelText);solo.dataset.solo=key;solo.onclick=()=>teachingSetLayers([key]);
    row.append(label,solo);teachEl('teachingLayers').append(row);
  }
  for(const [key,label] of TEACHING_LAYERS){if(!Object.hasOwn(TEACHING_ANCHORS,key))continue;const o=document.createElement('option');o.value=key;o.textContent=label;teachEl('teachingAnnotationLayer').append(o);}
  teachEl('teachingAnnotationAdd').onclick=()=>{try{const layer=teachEl('teachingAnnotationLayer').value,text=teachingText(teachEl('teachingAnnotationText').value.trim(),100,true);if(!Object.hasOwn(TEACHING_ANCHORS,layer))throw Error('Unsupported component');const next=teachingPresentation.annotations.filter(a=>a.layer!==layer);if(next.length>=6)throw Error('At most six component annotations');teachingPresentation.annotations=[...next,{layer,text}];teachEl('teachingAnnotationText').value='';teachingRenderAnnotations();}catch(e){teachEl('teachingStatus').textContent='Annotation rejected: '+e.message;}};
  teachEl('teachingFieldStudy').onchange=e=>{teachingPresentation.fieldStudy=e.target.checked;teachingFieldRender();};
  teachEl('teachingShowLabels').onchange=()=>{teachingLastAnnotationFrame=-1;teachingPositionAnnotations(visible3D());};
  teachEl('teachingAnimateCamera').onchange=e=>{if(!e.target.checked&&teachingCameraTransition){teachingPresentation.orbit=teachingCameraTransition.to.slice();teachingCancelCamera();}};
  teachEl('teachingLiveThumb').onclick=teachingRequestThumbnail;
  teachEl('teachingResetThumb').onclick=()=>{teachingPendingThumb=null;teachingLiveThumbs.delete(teachingGallery.steps[teachingIndex].id);teachingRenderList();};
  teachEl('teachingPresentToggle').onclick=()=>teachingPresent(!teachingPresenting);
  teachEl('teachingPresentExit').onclick=()=>teachingPresent(false);
  teachEl('teachingPresentRF').onclick=()=>{teachEl('toggleRF').click();teachingRFReadout();};
  for(const id of ['teachingFieldPlane','teachingFieldPolarity'])teachEl(id).onchange=()=>{teachingFieldDrawn=false;teachingFieldRender();};
  teachEl('teachingPresentPrev').onclick=()=>teachingNavigate(teachingIndex-1);
  teachEl('teachingPresentNext').onclick=()=>teachingNavigate(teachingIndex+1);
  teachEl('presentationMode').onchange=e=>teachingSetMode(e.target.value);
  teachEl('teachingSelect').onchange=e=>teachingNavigate(Number(e.target.value));
  teachEl('teachingPrev').onclick=()=>teachingNavigate(teachingIndex-1);
  teachEl('teachingNext').onclick=()=>teachingNavigate(teachingIndex+1);
  teachEl('teachingAll').onclick=()=>teachingSetLayers(TEACHING_KEYS);
  teachEl('teachingNone').onclick=()=>teachingSetLayers([]);
  teachEl('teachingRestore').onclick=teachingRevert;
  teachEl('teachingRF').onclick=()=>{teachEl('toggleRF').click();teachingRFReadout();};
  teachEl('teachingLook').onchange=e=>{if(TEACHING_LOOKS.includes(e.target.value)){teachingPresentation.look=e.target.value;teachingHistoryReset();}};
  for(const [id,action] of [['teachingSave','save'],['teachingCapture','capture'],['teachingDuplicate','duplicate'],['teachingUp','up'],['teachingDown','down'],['teachingDelete','delete']])teachEl(id).onclick=()=>teachingEdit(action);
  teachEl('teachingRename').onclick=()=>{
    try{const next=validateTeachingGallery({...teachingGallery,title:teachEl('teachingGalleryTitle').value.trim()});teachingRemember();teachingGallery=next;teachEl('teachingPanel').querySelector('h2').textContent=teachingGallery.title;showNotification('Gallery title saved');teachingUXSync(true);}
    catch(e){teachEl('teachingStatus').textContent='Gallery title rejected: '+e.message;}
  };
  teachEl('teachingSaveAll').onclick=teachingSaveAllDrafts;
  teachEl('teachingUndo').onclick=()=>teachingUndoRedo(false);
  teachEl('teachingRedo').onclick=()=>teachingUndoRedo(true);
  teachEl('teachingPresentSave').onclick=()=>teachingEdit('save');
  teachEl('teachingPresentLab').onclick=teachingToggleLectureLab;
  teachEl('teachingSearch').oninput=()=>teachingFilterThumbs();
  teachEl('teachingSearchClear').onclick=()=>{teachEl('teachingSearch').value='';teachEl('teachingDraftFilter').checked=false;teachingFilterThumbs(true);teachEl('teachingSearch').focus();};
  teachEl('teachingDraftFilter').onchange=()=>teachingFilterThumbs(true);
  teachEl('teachingCompactGallery').onchange=()=>teachingFilterThumbs(true);
  for(const b of teachEl('teachingWorkspaceNav').querySelectorAll('[data-teaching-jump]'))b.onclick=()=>{
    if(b.dataset.teachingJump==='physicalRefPanel'){teachEl('physicalRefPanel').open=true;}
    teachingScrollTo(teachEl(b.dataset.teachingJump),true);
  };
  for(const id of ['teachingPanel','teachingFieldInset'])for(const event of ['input','change'])teachEl(id).addEventListener(event,()=>teachingUXSync());
  for(const id of ['teachingEditTitle','teachingEditDescription'])teachEl(id).addEventListener('input',()=>{teachEl('teachingTitle').textContent=teachEl('teachingEditTitle').value||'Untitled draft';teachEl('teachingDescription').textContent=teachEl('teachingEditDescription').value;teachingPresentReadout();});
  teachEl('referenceDriveQuick').onchange=e=>{
    const p=teachingPresentation?.physical;if(!p||!['rf','dc','off'].includes(e.target.value))return;
    p.mode=e.target.value;referenceStop();physicalReferenceRender();
  };
  for(const btn of teachEl('referenceQuickDrive').querySelectorAll('[data-reference-phase]'))btn.onclick=()=>{
    const p=teachingPresentation?.physical;if(!p||p.mode!=='rf')return;p.phase=Number(btn.dataset.referencePhase);referenceStop();physicalReferenceRender();
  };
  teachEl('referenceDockLab').onclick=()=>{
    if(!teachingPresenting||window.innerWidth<1280)return;
    teachingLabDocked=!teachingLabDocked;teachingLectureLayoutSync();teachingReferenceUX();
  };
  window.addEventListener('resize',()=>{if(teachingPresentation){teachingLectureLayoutSync();teachingReferenceUX();}});
  teachEl('referenceJumpSelect').onchange=()=>teachingReferenceUX();
  teachEl('referenceJumpOpen').onclick=()=>teachingOpenInstrument(teachEl('referenceJumpSelect').value);
  teachEl('referenceFocus').onclick=()=>{
    if(teachingFocusInstrument){teachingFocusInstrument=null;teachingReferenceUX();}
    else teachingOpenInstrument(teachEl('referenceJumpSelect').value,true);
  };
  teachEl('teachingExport').onclick=()=>{
    try{
      const text=teachingGalleryText(teachingGallery),url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');
      a.href=url;a.download='plasma-teaching-gallery.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      const count=teachingDraftIds().size;teachEl('teachingStatus').textContent='Saved gallery download requested'+(count?' · '+count+' session draft(s) not included':'');
    }catch(error){teachEl('teachingStatus').textContent='Gallery export rejected: '+error.message;}
  };
  teachEl('teachingImport').onclick=()=>teachEl('teachingFile').click();
  teachEl('teachingFile').onchange=async e=>{
    const file=e.target.files?.[0];e.target.value='';if(!file)return;
    const generation=++teachingImportGeneration;
    try{
      teachingCheckFileSize('gallery',file.size);
      const next=teachingParseGallery(await file.text());
      if(generation!==teachingImportGeneration||presentationMode!=='teaching')return;
      teachingRemember();teachingDrafts.clear();teachingLiveThumbs.clear();teachingThumbCache.clear();teachingGallery=next;teachEl('teachingSearch').value='';teachEl('teachingDraftFilter').checked=false;teachingApply(0,false);showNotification('Gallery imported · Undo available');teachingQueueRecovery();
    }catch(error){if(generation===teachingImportGeneration)teachingReportRejection('Gallery import rejected: '+error.message);}
  };
  document.addEventListener('keydown',e=>{
    if(teachingPresenting&&e.key==='Escape'){e.preventDefault();teachingPresent(false);return;}
    if(!teachingPresentation||e.defaultPrevented)return;
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='s'){e.preventDefault();if(e.shiftKey)teachingSaveAllDrafts();else if(teachingIsDirty())teachingEdit('save');teachingQueueRecovery();return;}
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.target===canvas3D||e.target.closest?.('input,textarea,select,[contenteditable]'))return;
    if(e.key==='PageDown'||e.key==='PageUp'){e.preventDefault();teachingNavigate(teachingIndex+(e.key==='PageDown'?1:-1));}
  });
}
/* @include src/reference/ui.js */
// plasma-teaching-ui:end
