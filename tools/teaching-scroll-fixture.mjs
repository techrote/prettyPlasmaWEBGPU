// Shared native-key geometry witness for Chromium/CDP and installed Firefox.
// The adapter supplies a real browser; no layout or focus event is mocked here.
import assert from 'node:assert/strict';

export async function teachingScrollFixture({run,press,resize,until},evidence={}){
  evidence.traversals=[];evidence.resizes=[];
  await resize(1440,1000);
  await run(`(()=>{
    teachingSetMode('teaching');referenceStop();
    Object.assign(teachingPresentation.physical,{enabled:true,B:true,E:true,heat:true,trace:true,neutral:true,electron:true,ion:true,production:true,
      potential:true,sheath:true,impact:true,slab:true,energy:true,energyUseProbe:false,scalarKind:'B',profileKind:'B',profileAtlas:true,gauss:true,faradaySweep:'radius',mode:'rf',phase:0});
    for(const detail of document.querySelectorAll('#teachingPanel details'))detail.open=true;
    physicalReferenceRender();teachingFocusInstrument=null;teachingReferenceUX();
    const title=document.getElementById('teachingGalleryTitle');title.value='A valid long gallery title to exercise wrapped sticky navigation while editing and presenting';
    document.getElementById('teachingRename').focus();
  })()`);
  await press('Enter');
  const snapshot=rootId=>run(`(()=>{
    const root=document.getElementById(${JSON.stringify(rootId)}),e=document.activeElement,r=e.getBoundingClientRect(),box=root.getBoundingClientRect();
    const header=document.getElementById(root.id==='teachingPanel'?'teachingWorkspaceBar':'referenceNavigator'),h=header.getBoundingClientRect();
    const belowHeader=!header.contains(e)&&(header.compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING)&&getComputedStyle(header).position==='sticky';
    let top=Math.max(0,box.top+root.clientTop,belowHeader?h.bottom:0),bottom=Math.min(innerHeight,box.top+root.clientTop+root.clientHeight);
    let left=Math.max(0,box.left+root.clientLeft),right=Math.min(innerWidth,box.left+root.clientLeft+root.clientWidth);
    const list=e.closest('#teachingStepList'),nested=list?{rect:list.getBoundingClientRect().toJSON(),left:list.scrollLeft,top:list.scrollTop}:null;
    if(list){const b=nested.rect;left=Math.max(left,b.left+list.clientLeft);right=Math.min(right,b.left+list.clientLeft+list.clientWidth);top=Math.max(top,b.top+list.clientTop);bottom=Math.min(bottom,b.top+list.clientTop+list.clientHeight);}
    const visible={left:Math.max(left,r.left),right:Math.min(right,r.right),top:Math.max(top,r.top),bottom:Math.min(bottom,r.bottom)};
    const point=[(visible.left+visible.right)/2,(visible.top+visible.bottom)/2],hit=document.elementFromPoint(...point);
    return {inside:root.contains(e),containerStop:e===root,id:e.id,key:e.dataset.phys,tag:e.tagName,token:e.dataset.scrollWitness,
      fullyVisible:(r.width>right-left+1||r.left>=left-1&&r.right<=right+1)&&(r.height>bottom-top+1||r.top>=top-1&&r.bottom<=bottom+1),
      hit:visible.right>visible.left&&visible.bottom>visible.top&&(hit===e||e.contains(hit)),hitId:hit?.id,
      focused:e.getAttribute('aria-label')||e.textContent.slice(0,60),rect:r.toJSON(),root:box.toJSON(),header:h.toJSON(),nested,scroll:root.scrollTop,rootScroll:[scrollX,scrollY]};
  })()`);
  async function traverse(rootId,reverse){
    const expected=await run(`(()=>{
      const root=document.getElementById(${JSON.stringify(rootId)}),nodes=[...root.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]')]
        .filter(e=>e.tabIndex>=0&&!e.disabled&&e.getClientRects().length);
      nodes.forEach((e,i)=>e.dataset.scrollWitness=String(i));nodes[${reverse?'nodes.length-1':'0'}].focus();return nodes.length;
    })()`);
    const row={root:rootId,direction:reverse?'Shift+Tab':'Tab',expected,visited:[],containerStops:[]};evidence.traversals.push(row);
    let exited=false;
    for(let index=0;index<=expected+1;index++){
      const state=await snapshot(rootId);if(!state.inside){exited=true;break;}
      // Firefox also gives the named overflow panel itself a native Tab stop,
      // despite tabIndex=-1. Record it separately from the control inventory.
      (state.containerStop?row.containerStops:row.visited).push({id:state.id,key:state.key,tag:state.tag,token:state.token,focused:state.focused});
      assert.ok(state.hit&&state.fullyVisible,JSON.stringify({direction:row.direction,...state}));assert.deepEqual(state.rootScroll,[0,0]);
      await press(reverse?'Shift+Tab':'Tab');
    }
    assert.ok(exited,'Native traversal must leave the panel');
    assert.ok(row.containerStops.length<=1,'The optional native container stop must not loop');
    assert.equal(row.visited.length,expected,'Native traversal must visit every available control and leave the panel');
    assert.equal(new Set(row.visited.map(item=>item.token)).size,expected,'Native traversal must not loop or skip a control');
  }
  // Headless Firefox retains activeElement at the last document control even
  // on a handler-free two-button page. Supply a real native endpoint outside
  // the panels; this qualifies panel traversal, not browser-chrome focus.
  evidence.boundary='Temporary native button after the application; removed after traversal. Browser-chrome navigation is not qualified.';
  await run(`(()=>{const button=document.createElement('button');button.id='teachingKeyboardBoundary';button.textContent='Keyboard traversal boundary';button.style.cssText='position:fixed;right:2px;bottom:2px;z-index:1000';document.body.append(button);})()`);
  try{
    await traverse('teachingPanel',true);await traverse('teachingPanel',false);
    await run('teachingPresent(true);teachingFocusInstrument=null;teachingReferenceUX();true');
    await traverse('teachingFieldInset',true);await traverse('teachingFieldInset',false);
    await run('document.querySelector("[data-phys=slabD]").focus();true');
    for(const [width,height] of [[320,640],[640,360],[1440,1000]]){
      await resize(width,height);
      await until(async()=>{const state=await snapshot('teachingFieldInset');return state.hit&&state.fullyVisible&&state.key==='slabD';});
      const state=await snapshot('teachingFieldInset');evidence.resizes.push({width,height,...state});
      assert.deepEqual(state.rootScroll,[0,0]);assert.equal(state.key,'slabD');
    }
    evidence.pass=true;return evidence;
  }finally{
    await run('document.getElementById("teachingKeyboardBoundary")?.remove();true');
  }
}
