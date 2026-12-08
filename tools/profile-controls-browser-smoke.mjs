// Native cancellation during actual 5 s warm-up / 10 s sample windows.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {findChromium,launchBrowser} from './browser-session.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP profiler controls: set CHROME_BIN');process.exit(0);
}
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const downloads=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-profile-controls-'));
const browser=await launchBrowser({file}),run=browser.evaluate;
const evidence={scope:'Actual offline Canvas profiler cancellation and completed-window retention with native keyboard activation and real JSON download; no GPU/performance acceptance',
  htmlSHA256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),browser:browser.version,
  harnessSHA256:createHash('sha256').update(fs.readFileSync(fileURLToPath(import.meta.url))).digest('hex'),
  driverSHA256:createHash('sha256').update(fs.readFileSync(new URL('browser-session.mjs',import.meta.url))).digest('hex')};
async function key(name,code,number,{modifiers=0,hold=0}={}){
  const text=name==='Enter'?'\r':name===' '?' ':null;
  await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:name,code,windowsVirtualKeyCode:number,modifiers,...(text?{text}:{})});
  if(hold){await delay(hold);assert.equal(await run('profileRunning'),true,'holding Cancel should not abort before its native click');}
  await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:name,code,windowsVirtualKeyCode:number,modifiers});
}
async function start(label){
  await run(`document.getElementById('profileCase').value=${JSON.stringify(label)};document.getElementById('benchmark').focus();true`);
  await key('Enter','Enter',13);
  await browser.until(()=>run("profileRunning&&document.getElementById('metrics').textContent.includes('warm-up')"));
  assert.equal(await run('document.activeElement.id'),'cancelBenchmark','starting the run focuses its available Cancel action');
}
async function cancel(space=false){
  await run("document.getElementById('cancelBenchmark').focus();true");
  await key(space?' ':'Enter',space?'Space':'Enter',space?32:13,{hold:space?250:0});
  await browser.until(()=>run("!profileRunning&&profileResults.at(-1)?.status==='cancelled'"));
  return run("({entry:profileResults.at(-1),focus:document.activeElement.id,startDisabled:document.getElementById('benchmark').disabled,cancelDisabled:document.getElementById('cancelBenchmark').disabled,progress:document.getElementById('metrics').textContent,processTime:sim.processTime})");
}
try{
  await browser.until(()=>run("document.readyState==='complete'&&typeof profileWait==='function'&&document.getElementById('status').textContent.includes('Canvas mode')"));
  await browser.call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  evidence.initial=await run(`(()=>{
    for(const id of windows)setWindowVisible(id,id==='perfPanel');
    if(!sim.rfOn)document.getElementById('toggleRF').click();document.getElementById('startProcess').click();
    window.profileControlMutations=[];let before;
    document.addEventListener('click',event=>{if(['benchmark','cancelBenchmark'].includes(event.target.id))before=JSON.stringify([sim,processClock.snapshot()]);},true);
    for(const id of ['benchmark','cancelBenchmark'])document.getElementById(id).addEventListener('click',()=>profileControlMutations.push({id,unchanged:before===JSON.stringify([sim,processClock.snapshot()])}));
    return {cancelDisabled:document.getElementById('cancelBenchmark').disabled,role:document.getElementById('metrics').getAttribute('role'),processTime:sim.processTime};
  })()`);
  assert.equal(evidence.initial.cancelDisabled,true);assert.equal(evidence.initial.role,'status');
  await start('cancel-during-warmup');
  await key('Tab','Tab',9);await delay(200);
  assert.equal(await run('profileRunning'),true,'Tab focus navigation aborted the benchmark');
  assert.equal(await run('document.activeElement.id'),'exportProfile');
  await key('Tab','Tab',9,{modifiers:8});await delay(200);
  assert.equal(await run('profileRunning'),true,'Shift+Tab focus navigation aborted the benchmark');
  assert.equal(await run('document.activeElement.id'),'cancelBenchmark');
  evidence.focusNavigation={nativeTab:true,nativeShiftTab:true,runRemainedActive:true};
  evidence.warmup=await cancel();
  assert.equal(evidence.warmup.entry.repeats.length,0);assert.equal(evidence.warmup.focus,'benchmark');
  assert.equal(evidence.warmup.startDisabled,false);assert.equal(evidence.warmup.cancelDisabled,true);

  await start('cancel-after-one-complete-repeat');
  await browser.until(()=>run("profileRunning&&document.getElementById('metrics').textContent.includes('repeat 2/3')"),25000);
  evidence.partial=await cancel(true);
  assert.equal(evidence.partial.entry.repeats.length,1);assert.equal(evidence.partial.focus,'benchmark');
  const sample=evidence.partial.entry.repeats[0].sample;
  assert.ok(sample.seconds>=10&&sample.counts.callbacks>0);assert.equal(sample.counts.frameSubmitted,0);assert.equal(sample.gpuSummedPassMs.mean,null);
  assert.ok(evidence.partial.processTime>evidence.warmup.processTime,'benchmark cancellation paused the process');
  assert.match(evidence.partial.progress,/1 complete repeat retained/);

  await start('restart-and-ordinary-abort');
  await run("document.getElementById('profileDetail').click();true");
  await browser.until(()=>run("!profileRunning&&profileResults.at(-1)?.status==='aborted'"));
  evidence.restart=await run('profileResults.at(-1)');assert.equal(evidence.restart.repeats.length,0);
  assert.match(evidence.restart.error,/configuration, renderer, viewport or visibility changed/);

  await run("document.getElementById('exportProfile').focus();true");await key('Enter','Enter',13);
  const downloaded=await browser.until(()=>fs.readdirSync(downloads).find(name=>/^plasma-profile-\d+\.json$/.test(name)));
  const bytes=fs.readFileSync(path.join(downloads,downloaded)),data=JSON.parse(bytes);
  assert.deepEqual(data.benchmarks.map(entry=>entry.status),['cancelled','cancelled','aborted']);
  assert.deepEqual(data.benchmarks.map(entry=>entry.repeats.length),[0,1,0]);
  assert.equal(data.environment.backend,'Canvas fallback');assert.equal(data.resources,null);assert.equal(data.method.presentation,null);
  evidence.download={name:downloaded,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),statuses:data.benchmarks.map(entry=>entry.status),repeats:data.benchmarks.map(entry=>entry.repeats.length)};
  evidence.controlMutations=await run('profileControlMutations');assert.ok(evidence.controlMutations.length>=5);assert.ok(evidence.controlMutations.every(row=>row.unchanged));

  await browser.call('Emulation.setDeviceMetricsOverride',{width:320,height:640,deviceScaleFactor:1,mobile:false});
  await run("document.getElementById('layoutReset').click();for(const id of windows)setWindowVisible(id,id==='perfPanel');document.getElementById('benchmark').focus();true");
  evidence.narrow=await run("(()=>{const panel=document.getElementById('perfPanel'),body=panel.querySelector('.window-body'),button=document.getElementById('benchmark'),r=button.getBoundingClientRect(),rect=e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,top:b.top,bottom:b.bottom};};return {scroll:body.scrollWidth,width:body.clientWidth,rootScroll:scrollY,focused:document.activeElement.id,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.id??null,viewport:[innerWidth,innerHeight],barHeight:getComputedStyle(document.documentElement).getPropertyValue('--bar-height'),button:rect(button),panel:rect(panel),body:{...rect(body),scrollTop:body.scrollTop,scrollHeight:body.scrollHeight}};})()");
  assert.ok(evidence.narrow.scroll<=evidence.narrow.width+1);assert.equal(evidence.narrow.rootScroll,0);assert.equal(evidence.narrow.focused,'benchmark');assert.equal(evidence.narrow.hit,'benchmark');
  assert.deepEqual(browser.errors,[]);evidence.pass=true;
  console.log('PASS native Tab/Shift+Tab, held-Space cancellation, completed-window retention, fresh-run abort, actual JSON download, process nonmutation and narrow keyboard focus');
}catch(error){
  evidence.pass=false;evidence.error=error.stack;
  try{const shot=await browser.call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync('plasma-profile-controls-browser-failure.png',Buffer.from(shot.data,'base64'));}
  catch(screenshotError){evidence.screenshotError=screenshotError.message;}
  throw error;
}
finally{
  evidence.errors=browser.errors;
  try{writeDiagnosticJSON('plasma-profile-controls-browser.json',evidence);}
  finally{await browser.close();fs.rmSync(downloads,{recursive:true,force:true});}
}
