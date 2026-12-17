// Actual process-history UI, CSV Blob/download and clock-observer contract.
// rAF/performance time are controlled: this is correctness evidence, not a benchmark.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';
if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP process-history browser smoke: set CHROME_BIN');process.exit(0);
}
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const download=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-history-download-'));
const browser=await launchBrowser({file,initScript:`window.__testNow=0;Object.defineProperty(performance,'now',{value:()=>window.__testNow});window.requestAnimationFrame=()=>1;window.cancelAnimationFrame=()=>{};`});
const run=browser.evaluate;
const near=(a,b,message)=>assert.ok(Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b)),message+': '+a+' vs '+b);
const evidence={scope:'Actual Chromium Canvas control handlers, fixed test timestamps, synthetic page visibility, genuine CSV Blob and completed browser download; no GPU/performance claim',
  htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),browser:browser.version.product};
try{
  await browser.until(()=>run("document.readyState==='complete'&&typeof processHistory!=='undefined'"));
  await browser.call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:download});
  evidence.timeline=await run(`(()=>{
    const events=[],checks=[];
    const read=()=>({elapsed:processHistory.info().elapsedSeconds,processTime:sim.processTime,ne:sim.ne,depth:sim.etchDepth,mask:sim.maskRemain,running:sim.running,rfOn:sim.rfOn});
    const at=(time,name,fn)=>{window.__testNow=time;fn();events.push({time,name,state:read()});};
    const observer=(time,id)=>at(time,id,()=>{const state=JSON.stringify(sim),clock=JSON.stringify(processClock.snapshot());document.getElementById(id).click();checks.push({id,stateUnchanged:JSON.stringify(sim)===state,clockUnchanged:JSON.stringify(processClock.snapshot())===clock});});
    for(const id of windows)setWindowVisible(id,id==='processPanel');document.getElementById('processHistoryDetails').open=true;renderLoop(__testNow);updateProcessHistoryUI();
    const initial={recording:processHistory.info().recording,count:processHistory.info().count,exportDisabled:document.getElementById('exportProcessHistory').disabled};
    observer(50,'recordProcessHistory');
    at(60,'RF on',()=>document.getElementById('toggleRF').click());
    at(110,'Start process',()=>document.getElementById('startProcess').click());
    at(250,'frame',()=>renderLoop(__testNow));at(500,'frame',()=>renderLoop(__testNow));
    observer(510,'recordProcessHistory');const pausedCount=processHistory.info().count;
    at(750,'paused recording frame',()=>renderLoop(__testNow));at(1000,'paused recording frame',()=>renderLoop(__testNow));
    const pausedRowsPreserved=processHistory.info().count===pausedCount;
    observer(1100,'recordProcessHistory');
    at(1125,'power change',()=>{const e=document.getElementById('icpPower');e.value='2000';e.dispatchEvent(new Event('change',{bubbles:true}));});
    at(1250,'frame',()=>renderLoop(__testNow));at(1500,'frame',()=>renderLoop(__testNow));
    at(1520,'recipe',()=>{document.getElementById('gasRecipe').value='si_shallow';document.getElementById('applyRecipe').click();});
    at(1540,'RF preset',()=>{document.getElementById('preset-rf').value='High power';document.querySelector('[data-panel-load=rf]').click();});
    at(1600,'stop',()=>document.getElementById('stopProcess').click());
    at(1650,'reset',()=>document.getElementById('resetProcess').click());
    window.__historyObserverChecks=checks;return {initial,events,checks,pausedRowsPreserved,rows:processHistory.rows()};
  })()`);
  assert.deepEqual(evidence.timeline.initial,{recording:false,count:0,exportDisabled:true});
  assert.ok(evidence.timeline.checks.every(row=>row.stateUnchanged&&row.clockUnchanged));
  assert.ok(evidence.timeline.pausedRowsPreserved);
  const pausedFrames=evidence.timeline.events.filter(row=>row.name==='paused recording frame');
  assert.ok(pausedFrames[1].state.processTime>pausedFrames[0].state.processTime,'pausing history paused the process');
  const firstRows=evidence.timeline.rows;
  for(const name of ['recording-start','rf-on','start','sample','recording-stop','input-change','recipe-change','preset-load','stop','reset'])assert.ok(firstRows.some(row=>row.event===name),name);
  const power=firstRows.find(row=>row.event==='input-change');assert.equal(power.icpPower,2000);near(power.elapsedSeconds,1.125,'power marker time');
  const recipe=firstRows.find(row=>row.event==='recipe-change');assert.equal(recipe.recipeMode,'si_shallow');assert.equal(recipe.flow_sf6,50);assert.equal(recipe.flow_o2,25);assert.equal(recipe.flow_ar,30);
  const preset=firstRows.find(row=>row.event==='preset-load');assert.equal(preset.icpPower,2500);assert.equal(preset.biasPower,500);
  const reset=firstRows.at(-1);assert.equal(reset.event,'reset');assert.equal(reset.etchDepth,0);assert.equal(reset.processTime,0);assert.equal(reset.maskRemain,reset.maskThickness);

  // Import through the real FileReader event route. The observer remains separate.
  await run(`(()=>{
    window.__testNow=1700;const create=document.createElement;let picker;
    document.createElement=function(tag,...args){const el=create.call(this,tag,...args);if(tag==='input'){picker=el;el.click=()=>{};}return el;};
    try{document.getElementById('importProject').click();}finally{document.createElement=create;}
    const transfer=new DataTransfer(),project={schema:PROJECT_SCHEMA,sim:{dimension:'2d',rfOn:true,icpPower:900,targetDepth:5,etchDepth:.2,maskThickness:2,maskRemain:1.9,processTime:12,running:true}};
    transfer.items.add(new File([JSON.stringify(project)],'history-project.json',{type:'application/json'}));picker.files=transfer.files;picker.dispatchEvent(new Event('change'));
  })()`);
  await browser.until(()=>run("processHistory.rows().at(-1)?.event==='project-import'"));
  evidence.imported=await run('({row:processHistory.rows().at(-1),count:processHistory.info().count,clock:processClock.snapshot()})');
  assert.equal(evidence.imported.row.running,false);assert.equal(evidence.imported.row.icpPower,900);assert.equal(evidence.imported.row.etchDepth,.2);assert.equal(evidence.imported.row.processTime,12);
  near(evidence.imported.row.elapsedSeconds,1.7,'import keeps continuous admitted axis');
  assert.ok(evidence.imported.count>firstRows.length);

  evidence.lifecycle=await run(`(()=>{
    const descriptor=Object.getOwnPropertyDescriptor(document,'hidden');let hidden=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
    const read=()=>({processTime:sim.processTime,ne:sim.ne,depth:sim.etchDepth,mask:sim.maskRemain,running:sim.running});
    try{
      window.__testNow=1725;const target=document.getElementById('targetDepth');target.value='.200000001';target.dispatchEvent(new Event('change',{bubbles:true}));
      window.__testNow=1750;document.getElementById('startProcess').click();
      window.__testNow=1760;renderLoop(__testNow);const endpoint=processHistory.rows().find(row=>row.event==='endpoint');
      window.__testNow=2000;hidden=true;document.dispatchEvent(new Event('visibilitychange'));const atHide=read(),elapsedAtHide=processHistory.info().elapsedSeconds;
      window.__testNow=5000;renderLoop(__testNow);const duringHidden=read();
      window.__testNow=7000;hidden=false;document.dispatchEvent(new Event('visibilitychange'));const atResume=read(),elapsedAtResume=processHistory.info().elapsedSeconds;
      window.__testNow=17000;renderLoop(__testNow);const afterOverload=processHistory.info().elapsedSeconds;
      window.__testNow=17250;renderLoop(__testNow);updateProcessHistoryUI();
      return {endpoint,atHide,duringHidden,atResume,elapsedAtHide,elapsedAtResume,afterOverload,elapsed:processHistory.info().elapsedSeconds,clock:processClock.snapshot(),rows:processHistory.rows()};
    }finally{if(descriptor)Object.defineProperty(document,'hidden',descriptor);else delete document.hidden;}
  })()`);
  assert.ok(evidence.lifecycle.endpoint,'no endpoint marker');assert.equal(evidence.lifecycle.endpoint.running,false);
  near(evidence.lifecycle.endpoint.etchDepth,.200000001,'endpoint depth');assert.ok(evidence.lifecycle.endpoint.processTime>=12&&evidence.lifecycle.endpoint.processTime<12+1/120);
  assert.deepEqual(evidence.lifecycle.duringHidden,evidence.lifecycle.atHide);assert.deepEqual(evidence.lifecycle.atResume,evidence.lifecycle.atHide);
  near(evidence.lifecycle.elapsedAtHide,2,'hidden admitted instant');near(evidence.lifecycle.elapsedAtResume,2,'hidden time excluded');
  near(evidence.lifecycle.afterOverload,2.25,'bounded overload admission');near(evidence.lifecycle.elapsed,2.5,'final admitted duration');
  near(evidence.lifecycle.clock.suspendedSeconds,5,'excluded hidden wall time');near(evidence.lifecycle.clock.discardedSeconds,9.75,'discarded overload backlog');
  near(evidence.lifecycle.clock.simulatedSeconds,evidence.lifecycle.elapsed,'observer and kernel clock');
  for(const name of ['hidden','visible','endpoint'])assert.ok(evidence.lifecycle.rows.some(row=>row.event===name),name);
  assert.ok(evidence.lifecycle.rows.every((row,index,array)=>!index||row.elapsedSeconds>=array[index-1].elapsedSeconds));

  // Read actual bitmap, accessible summary, and independent-scale labels.
  evidence.chart=await run(`(()=>{
    const canvas=document.getElementById('processHistoryChart'),pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    return {label:canvas.getAttribute('aria-label'),role:canvas.getAttribute('role'),nontransparentPixels:pixels.filter((v,i)=>i%4===3&&v>0).length,status:document.getElementById('processHistoryStatus').textContent,png:canvas.toDataURL('image/png')};
  })()`);
  assert.match(evidence.chart.label,/2\.50 admitted simulation seconds/);assert.match(evidence.chart.label,/per cubic centimetre/);assert.match(evidence.chart.label,/micrometres/);
  assert.equal(evidence.chart.role,'img');assert.ok(evidence.chart.nontransparentPixels>1000);
  fs.writeFileSync('plasma-process-history-browser.png',Buffer.from(evidence.chart.png.split(',')[1],'base64'));delete evidence.chart.png;

  // Keep the native anchor activation: wait for a real completed download.
  await run(`(()=>{
    window.__testNow=17260;window.__historyBeforeExport={state:JSON.stringify(sim),clock:JSON.stringify(processClock.snapshot())};
    window.__historyOriginalURL=URL.createObjectURL;URL.createObjectURL=function(blob){window.__historyExportBlob=blob;return __historyOriginalURL.call(this,blob);};
    document.getElementById('exportProcessHistory').focus();
  })()`);
  await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
  await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  const downloaded=await browser.until(()=>fs.readdirSync(download).find(name=>/^plasma-process-history-\d+\.csv$/.test(name)));
  const csv=fs.readFileSync(path.join(download,downloaded),'utf8');
  evidence.download=await run(`(async()=>{
    const text=await __historyExportBlob.text();URL.createObjectURL=__historyOriginalURL;
    return {mime:__historyExportBlob.type,text,stateUnchanged:JSON.stringify(sim)===__historyBeforeExport.state,clockUnchanged:JSON.stringify(processClock.snapshot())===__historyBeforeExport.clock,expected:processHistory.csv()};
  })()`);
  assert.equal(csv,evidence.download.text);assert.equal(csv,evidence.download.expected);assert.equal(evidence.download.mime,'text/csv;charset=utf-8');
  assert.ok(evidence.download.stateUnchanged&&evidence.download.clockUnchanged);
  const lines=csv.trimEnd().split('\r\n'),headers=lines.shift().split(','),cells=lines.map(line=>line.split(',').map(cell=>cell.startsWith('"')?cell.slice(1,-1).replaceAll('""','"'):cell));
  assert.equal(cells.length,evidence.lifecycle.rows.length);
  for(const heading of ['admitted_simulation_s','process_elapsed_s','electron_density_proxy_cm-3','etch_depth_proxy_um','icp_power_W','pressure_mTorr','sf6_flow_sccm','electrode_temperature_C','helium_backside_Torr'])assert.ok(headers.includes(heading),heading);
  for(const row of cells){assert.equal(row.length,headers.length);for(let i=0;i<headers.length;i++)if(!['event','recipe'].includes(headers[i]))assert.ok(row[i]!==''&&Number.isFinite(Number(row[i])),headers[i]);for(const key of ['rf_enabled','process_running'])assert.ok(['0','1'].includes(row[headers.indexOf(key)]));}
  evidence.download={name:downloaded,mime:evidence.download.mime,bytes:Buffer.byteLength(csv),sha256:createHash('sha256').update(csv).digest('hex'),rows:cells.length,headers,stateUnchanged:true,clockUnchanged:true};

  await browser.call('Emulation.setDeviceMetricsOverride',{width:320,height:640,deviceScaleFactor:1,mobile:false});
  await run("document.getElementById('layoutReset').click();for(const id of windows)setWindowVisible(id,id==='processPanel');document.getElementById('recordProcessHistory').focus();updateProcessHistoryUI();true");
  evidence.narrow=await run("(()=>{const panel=document.getElementById('processPanel'),body=panel.querySelector('.window-body'),chart=document.getElementById('processHistoryChart');return {right:panel.getBoundingClientRect().right,bottom:panel.getBoundingClientRect().bottom,top:panel.getBoundingClientRect().top,height:panel.getBoundingClientRect().height,pageScroll:scrollY,bar:document.getElementById('mainbar').offsetHeight,body:body.clientWidth,scroll:body.scrollWidth,chart:chart.clientWidth,focus:document.activeElement.id};})()");
  assert.ok(evidence.narrow.right<=316&&evidence.narrow.bottom<=636&&evidence.narrow.scroll<=evidence.narrow.body+1,JSON.stringify(evidence.narrow));
  assert.equal(evidence.narrow.pageScroll,0,'history focus must scroll its panel rather than the document');
  assert.equal(evidence.narrow.focus,'recordProcessHistory');assert.ok(evidence.narrow.chart>0);
  evidence.clear=await run(`(()=>{
    const state=JSON.stringify(sim),clock=JSON.stringify(processClock.snapshot());document.getElementById('clearProcessHistory').click();
    const recording={count:processHistory.info().count,event:processHistory.rows()[0].event,on:processHistory.info().recording};
    document.getElementById('recordProcessHistory').click();document.getElementById('clearProcessHistory').click();
    return {recording,paused:{count:processHistory.info().count,on:processHistory.info().recording,label:document.getElementById('processHistoryChart').getAttribute('aria-label'),exportDisabled:document.getElementById('exportProcessHistory').disabled},stateUnchanged:JSON.stringify(sim)===state,clockUnchanged:JSON.stringify(processClock.snapshot())===clock};
  })()`);
  assert.deepEqual(evidence.clear.recording,{count:1,event:'clear',on:true});assert.equal(evidence.clear.paused.count,0);assert.equal(evidence.clear.paused.on,false);assert.equal(evidence.clear.paused.exportDisabled,true);
  assert.match(evidence.clear.paused.label,/Empty illustrative process history/);assert.ok(evidence.clear.stateUnchanged&&evidence.clear.clockUnchanged);

  // Native asynchronous hashchange events use the same settled RF boundary as
  // the toolbar. Optical changes with unchanged RF must not invent markers.
  await run("window.__historyHashEvents=0;window.addEventListener('hashchange',()=>window.__historyHashEvents++);true");
  async function hashLink(time,rf,index,view='2d'){
    const before=await run('window.__historyHashEvents');
    await run(`window.__testNow=${time};location.hash=new URLSearchParams({look:lookSlug(lookNames[${index}]),rf:${JSON.stringify(rf?'on':'off')},view:${JSON.stringify(view)}}).toString();true`);
    await browser.until(()=>run('window.__historyHashEvents>'+before));
    return run('({rfOn:sim.rfOn,look:sim.fxPreset,dimension:sim.dimension,rows:processHistory.rows(),info:processHistory.info(),clock:processClock.snapshot()})');
  }
  const off=await hashLink(17275,false,0);assert.equal(off.rfOn,false);assert.equal(off.info.recording,false);assert.equal(off.rows.length,0);
  await run("document.getElementById('recordProcessHistory').click();true");
  const on=await hashLink(17305,true,0),backOff=await hashLink(17417,false,0),optical=await hashLink(17452,false,1,'3d');
  assert.equal(on.rfOn,true);assert.equal(backOff.rfOn,false);assert.equal(optical.rfOn,false);assert.equal(optical.dimension,'3d');assert.notEqual(optical.look,backOff.look);
  assert.deepEqual(optical.rows.map(row=>row.event),['recording-start','rf-on','rf-off']);assert.deepEqual(optical.rows.map(row=>row.rfOn),[false,true,false]);
  near(optical.rows[1].elapsedSeconds-off.info.elapsedSeconds,.030,'native hash ignition boundary');
  near(optical.rows[2].elapsedSeconds-off.info.elapsedSeconds,.142,'native hash extinction boundary');
  near(optical.clock.simulatedSeconds-off.clock.simulatedSeconds,.177,'hash links admit only elapsed control time');
  assert.equal(optical.clock.steps-off.clock.steps,23,'20 fixed intervals and three real fractional boundaries, with no marker-owned tick');
  assert.equal(optical.rows[1].ne,0);assert.ok(optical.rows[2].ne>0,'off marker keeps latest completed pre-change output');
  assert.deepEqual(optical.rows,backOff.rows,'an optical-only link must not add a history row');
  evidence.hashRF={initial:off,on,off:backOff,optical};
  evidence.errors=browser.errors;assert.deepEqual(evidence.errors,[]);
  fs.writeFileSync('plasma-process-history-browser.json',JSON.stringify(evidence,null,2)+'\n');
  console.log('PASS actual process-history recording/control/import/endpoint/hash RF markers, nonmutating pause/export/clear, genuine CSV download, hidden/overload clocks, chart summary and narrow layout');
}finally{await browser.close();fs.rmSync(download,{recursive:true,force:true});}
