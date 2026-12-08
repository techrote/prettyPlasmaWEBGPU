// Actual Chromium keyboard, focus/hit testing, and narrow-viewport witness.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';

if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP accessibility browser smoke: set CHROME_BIN');process.exit(0);
}
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const browser=await launchBrowser({file}),run=browser.evaluate;
const evidence={scope:'Actual Chromium Canvas keyboard input, focus, hit testing and 320px layout; not a complete accessibility certification',
  htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),browser:browser.version.product};
async function key(key,code,windowsVirtualKeyCode,modifiers=0){
  const text=key==='Enter'?'\r':key===' '?' ':undefined;
  await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode,modifiers,...(text?{text}:{})});
  await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode,modifiers});
}
async function screenshot(name){const shot=await browser.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(name,Buffer.from(shot.data,'base64'));}
try{
  await browser.until(()=>run("document.readyState==='complete'&&typeof setWindowVisible==='function'"));
  // Move from a covered panel title to its minimize button using real Tab.
  await run(`(()=>{
    for(const id of windows)setWindowVisible(id,false);
    const rf=document.getElementById('rfPanel'),gas=document.getElementById('gasPanel');
    setWindowVisible('rfPanel',true);rf.style.left=gas.style.left='20px';rf.style.top=gas.style.top='90px';
    rf.querySelector('.titlebar').focus();setWindowVisible('gasPanel',true);
  })()`);
  await key('Tab','Tab',9);
  evidence.panelFocus=await run(`(()=>{
    const focused=document.activeElement,rect=focused.getBoundingClientRect(),hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
    return {panel:focused.closest('.window')?.id,hitPanel:hit?.closest('.window')?.id,name:focused.getAttribute('aria-label')};
  })()`);
  assert.equal(evidence.panelFocus.panel,'rfPanel');assert.equal(evidence.panelFocus.hitPanel,'rfPanel');assert.match(evidence.panelFocus.name,/Minimize RF/);
  await key(' ','Space',32);assert.equal(await run("document.getElementById('rfPanel').dataset.minimized"),'true');
  await key(' ','Space',32);assert.equal(await run("document.getElementById('rfPanel').dataset.minimized"),'false');
  evidence.stacking=await run(`(()=>{
    const a=document.getElementById('icpPower'),b=document.getElementById('flowSF6');for(let i=0;i<1024;i++)(i%2?a:b).focus();
    return {maximum:Math.max(...windows.map(id=>Number(getComputedStyle(document.getElementById(id)).zIndex))),toolbar:Number(getComputedStyle(document.getElementById('mainbar')).zIndex)};
  })()`);
  assert.ok(evidence.stacking.maximum<evidence.stacking.toolbar);
  evidence.desktopPosition=await run(`(()=>{
    const panel=document.getElementById('rfPanel');positionWindow(panel,40,120);
    const before=[panel.offsetLeft,panel.offsetTop];document.getElementById('icpPower').focus();
    return {before,after:[panel.offsetLeft,panel.offsetTop],rootScroll:scrollY};
  })()`);
  assert.deepEqual(evidence.desktopPosition.before,evidence.desktopPosition.after);assert.equal(evidence.desktopPosition.rootScroll,0);

  await run("document.querySelector('#uiSettingsMenu summary').focus();true");await key('Enter','Enter',13);
  await browser.until(()=>run("document.getElementById('uiSettingsMenu').open"));await run('new Promise(requestAnimationFrame)');
  evidence.settings=await run(`(()=>{
    const e=document.getElementById('highDPI'),rect=e.getBoundingClientRect(),popup=e.closest('.ui-menu').querySelector('div');
    return {visibleAtPoint:document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)===e,withinViewport:popup.getBoundingClientRect().bottom<=innerHeight,unsupportedStillDisabled:[...popup.querySelectorAll('input')].every(input=>input.disabled)};
  })()`);
  assert.ok(Object.values(evidence.settings).every(Boolean));await screenshot('plasma-accessibility-menu.png');
  await key('Escape','Escape',27);
  assert.equal(await run("!document.getElementById('uiSettingsMenu').open&&document.activeElement===document.querySelector('#uiSettingsMenu summary')"),true);
  await key('Tab','Tab',9);assert.equal(await run('document.activeElement.id'),'exportProject');

  await browser.call('Emulation.setDeviceMetricsOverride',{width:320,height:640,deviceScaleFactor:1,mobile:false});
  await run("document.getElementById('layoutReset').click();for(const id of windows)setWindowVisible(id,id==='rfPanel');true");
  evidence.narrowPanel=await run(`(()=>{
    const panel=document.getElementById('rfPanel'),rect=panel.getBoundingClientRect(),body=panel.querySelector('.window-body');
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    const values=['icpPower','biasFreq'].map(id=>{const input=document.getElementById(id),style=getComputedStyle(input);ctx.font=style.fontSize+' '+style.fontFamily;return {id,value:input.value,width:input.getBoundingClientRect().width,needed:ctx.measureText(input.value).width+parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+22};});
    return {left:rect.left,right:rect.right,bottom:rect.bottom,viewport:innerWidth,height:innerHeight,bodyWidth:body.clientWidth,bodyScrollWidth:body.scrollWidth,values};
  })()`);
  assert.ok(evidence.narrowPanel.left>=4&&evidence.narrowPanel.right<=316&&evidence.narrowPanel.bottom<=636,JSON.stringify(evidence.narrowPanel));
  assert.ok(evidence.narrowPanel.bodyScrollWidth<=evidence.narrowPanel.bodyWidth+1);
  assert.ok(evidence.narrowPanel.values.every(value=>value.width>=value.needed));await screenshot('plasma-accessibility-narrow.png');

  // A low saved panel position used to make native focus scroll the hidden
  // document itself, removing the toolbar. Open its growing disclosure with
  // Enter, then reach controls by Tab through the panel's own scroll container.
  await run("for(const id of windows)setWindowVisible(id,id==='processPanel');document.querySelector('#processHistoryDetails>summary').focus();true");
  await key('Enter','Enter',13);await key('Tab','Tab',9);
  await browser.until(()=>run("document.getElementById('processHistoryDetails').open&&document.activeElement.id==='recordProcessHistory'&&document.getElementById('processPanel').getBoundingClientRect().bottom<=innerHeight-4"));
  const narrowState=`(()=>{
    const panel=document.getElementById('processPanel'),body=panel.querySelector('.window-body'),focus=document.activeElement,rect=focus.getBoundingClientRect();
    return {rootScroll:scrollY,toolbarTop:document.getElementById('mainbar').getBoundingClientRect().top,panelTop:panel.getBoundingClientRect().top,panelBottom:panel.getBoundingClientRect().bottom,bodyScroll:body.scrollTop,focus:focus.id,hit:document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)?.id};
  })()`;
  evidence.historyKeyboard=await run(narrowState);
  assert.equal(evidence.historyKeyboard.rootScroll,0);assert.equal(evidence.historyKeyboard.toolbarTop,0);
  assert.equal(evidence.historyKeyboard.focus,'recordProcessHistory');assert.equal(evidence.historyKeyboard.hit,'recordProcessHistory');assert.ok(evidence.historyKeyboard.bodyScroll>0);
  await key(' ','Space',32);await key('Tab','Tab',9);assert.equal(await run('document.activeElement.id'),'exportProcessHistory');
  await key('Tab','Tab',9);assert.equal(await run('document.activeElement.id'),'clearProcessHistory');
  await screenshot('plasma-accessibility-history.png');

  // Resize with focus still inside the expanded panel, then shrink again.
  await browser.call('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await run('new Promise(requestAnimationFrame)');await run('new Promise(requestAnimationFrame)');
  evidence.historyDesktopResize=await run(narrowState);assert.equal(evidence.historyDesktopResize.rootScroll,0);assert.equal(evidence.historyDesktopResize.toolbarTop,0);assert.ok(evidence.historyDesktopResize.panelBottom<=896);
  assert.equal(evidence.historyDesktopResize.focus,'clearProcessHistory');assert.equal(evidence.historyDesktopResize.hit,'clearProcessHistory','the retained focused control must stay inside its resized body');
  await browser.call('Emulation.setDeviceMetricsOverride',{width:320,height:640,deviceScaleFactor:1,mobile:false});
  await run('new Promise(requestAnimationFrame)');await run('new Promise(requestAnimationFrame)');
  evidence.historyNarrowResize=await run(narrowState);assert.equal(evidence.historyNarrowResize.rootScroll,0);assert.equal(evidence.historyNarrowResize.toolbarTop,0);assert.ok(evidence.historyNarrowResize.panelBottom<=636);
  assert.equal(evidence.historyNarrowResize.focus,'clearProcessHistory');assert.equal(evidence.historyNarrowResize.hit,'clearProcessHistory','wrapping the toolbar must reveal retained body focus');
  await key('Tab','Tab',9,8);await key('Tab','Tab',9,8);assert.equal(await run('document.activeElement.id'),'recordProcessHistory');
  assert.equal((await run(narrowState)).hit,'recordProcessHistory');
  await key(' ','Space',32); // Leave the optional observer paused.

  evidence.panelFocusBoundaries=await run(`(()=>{
    const panel=document.getElementById('processPanel'),body=panel.querySelector('.window-body'),title=panel.querySelector('.titlebar');
    body.scrollTop=70;title.focus({preventScroll:true});const beforeTitle=body.scrollTop;positionWindow(panel);
    const titleUnchanged=body.scrollTop===beforeTitle&&document.activeElement===title;
    document.getElementById('layoutReset').focus({preventScroll:true});const beforeOutside=body.scrollTop;positionWindow(panel);
    return {titleUnchanged,outsideUnchanged:body.scrollTop===beforeOutside&&document.activeElement.id==='layoutReset',rootScroll:scrollY};
  })()`);
  assert.ok(evidence.panelFocusBoundaries.titleUnchanged&&evidence.panelFocusBoundaries.outsideUnchanged);assert.equal(evidence.panelFocusBoundaries.rootScroll,0);

  await run("teachingSetMode('teaching');document.querySelector('[data-teaching-jump=teachingEditor]').focus();true");
  await key('Enter','Enter',13);
  assert.equal(await run("document.getElementById('teachingEditor').open&&document.activeElement===document.querySelector('#teachingEditor>summary')"),true);
  await run("document.getElementById('teachingEditTitle').focus();true");await key('a','KeyA',65,2);
  await browser.call('Input.insertText',{text:'Keyboard lesson'});
  const index=await run('teachingIndex');await key('PageDown','PageDown',34);assert.equal(await run('teachingIndex'),index,'editing Page Down navigated the gallery');
  await key('s','KeyS',83,2);assert.equal(await run('teachingGallery.steps[teachingIndex].title'),'Keyboard lesson');
  await run("document.querySelector('[data-teaching-jump=teachingEditor]').focus();true");await key('PageDown','PageDown',34);
  assert.equal(await run('teachingIndex'),index+1);
  await run("document.getElementById('teachingPresentToggle').focus();true");await key('Enter','Enter',13);
  assert.equal(await run("teachingPresenting&&document.activeElement.id==='teachingPresentExit'"),true);
  await key('Escape','Escape',27);assert.equal(await run("!teachingPresenting&&document.activeElement.id==='teachingPresentToggle'"),true);
  evidence.teachingKeyboard={jumpAndFocus:true,typing:true,navigationGuard:true,saveShortcut:true,pageNavigation:true,presentationEscape:true};
  evidence.teachingWidth=await run("(()=>{const p=document.getElementById('teachingPanel');return {width:p.clientWidth,scrollWidth:p.scrollWidth};})()");
  assert.ok(evidence.teachingWidth.scrollWidth<=evidence.teachingWidth.width+1);
  await run("(()=>{const lesson=document.getElementById('teachingSelect');lesson.value=String(teachingGallery.steps.findIndex(step=>step.id==='population-balance'));lesson.dispatchEvent(new Event('change',{bubbles:true}));})()");
  evidence.referenceRanges=[];
  for(const width of [320,1440]){
    await browser.call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
    await run('new Promise(requestAnimationFrame)');
    const row=await run("(()=>{const view=document.getElementById('physicalRefPopulationView'),bounds=view.getBoundingClientRect();return {viewport:innerWidth,width:view.clientWidth,scroll:view.scrollWidth,ranges:[...view.querySelectorAll('input[type=range]')].map(input=>{const r=input.getBoundingClientRect();return {left:r.left-bounds.left,right:r.right-bounds.right};})};})()");
    evidence.referenceRanges.push(row);assert.ok(row.width>0&&row.scroll<=row.width,JSON.stringify(row));assert.ok(row.ranges.every(range=>range.left>=0&&range.right<=0),JSON.stringify(row));
  }
  evidence.errors=browser.errors;assert.deepEqual(evidence.errors,[]);
  fs.writeFileSync('plasma-accessibility-browser.json',JSON.stringify(evidence,null,2)+'\n');
  console.log('PASS real keyboard panel focus/minimize, bounded stacking, unclipped settings, disclosure/resize without root scrolling, 320px panels and teaching workflow');
}finally{await browser.close();}
