// Real offline Canvas controls, paint calls and pixels. No WebGPU or physical
// hardware qualification. Numerical phase/roundoff witnesses live separately.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';
import {parseReferenceCSV} from './reference-export-fixture.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const protectedFiles=[file,new URL(import.meta.url),...['browser-session.mjs','reference-export-fixture.mjs','diagnostic-paths.mjs'].map(name=>new URL('./'+name,import.meta.url))];
const report=assertDiagnosticOutput(process.argv[2]||'plasma-reference-phase.json',protectedFiles);
const screenshots=Object.fromEntries(['gauss','faraday'].map(kind=>[kind,assertDiagnosticOutput(report+'.'+kind+'.png',protectedFiles)]));
if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No browser executable');
  console.log('SKIP reference phase browser witness: no Chromium');process.exit(0);
}
fs.mkdirSync(path.dirname(report),{recursive:true});
const browser=await launchBrowser({file,mode:'canvas',width:1440,height:1000}),run=browser.evaluate;
const evidence={scope:'Actual Canvas controls, stable RF plot bounds, mode/exclusion states, intrinsic resize and pixels; no GPU qualification',
  browser:browser.version.product,htmlSHA256:createHash('sha256').update(fs.readFileSync(file)).digest('hex')};
const near=(a,b,scale=Math.max(Math.abs(a),Math.abs(b),1e-300))=>assert.ok(Math.abs(a-b)<scale*1e-12,`${a} versus ${b}`);
try{
  await browser.until(()=>run("document.readyState==='complete'&&document.getElementById('status')?.textContent.includes('Canvas mode')"));
  await run(`(()=>{
    const mode=document.getElementById('presentationMode');mode.value='teaching';mode.dispatchEvent(new Event('change'));
    teachingApply(teachingGallery.steps.findIndex(s=>s.id==='faraday'));
    const ids=['physicalRefGaussFaces','physicalRefFluxSweep','physicalRefEmfSweep'],plots={},bars=[];
    const fill=CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect=function(...args){
      if(this.canvas.id===ids[0]){
        if(args[0]===0&&args[1]===0&&args[2]===this.canvas.width&&args[3]===this.canvas.height)bars.length=0;
        if(args[3]===7)bars.push(args);
      }
      return fill.apply(this,args);
    };
    const original=refPlot;refPlot=function(id,series,options){const value=original(id,series,options);plots[id]=structuredClone({series,options});return value;};
    const edit=(key,value)=>{
      const e=referenceInputs.get(key);if(!e)throw Error('Missing control '+key);
      if(e.type==='checkbox')e.checked=value;else e.value=String(value);
      e.dispatchEvent(new Event(e.oninput?'input':'change',{bubbles:true}));
    };
    const pixels=()=>Object.fromEntries(ids.map(id=>[id,document.getElementById(id).toDataURL()]));
    const fresh=()=>{referenceGaussDrawKey=null;referenceDiskSweepDrawKey=null;physicalReferenceRender();return pixels();};
    const compareFresh=label=>{const a=pixels(),b=fresh();for(const id of ids)if(a[id]!==b[id])throw Error('Stale plot after '+label+': '+id);};
    const capture=()=>{
      const p=teachingPresentation.physical,summary=id=>{
        const q=plots[id];return {ymin:q.options.ymin,ymax:q.options.ymax,yticks:q.options.yticks,ylabel:q.options.ylabel,
          maxFraction:Math.max(0,...q.series.flatMap(s=>s.points.filter(p=>p[1]!==null).map(p=>Math.abs(p[1])/q.options.ymax))),
          valid:q.series[0].points.filter(p=>p[1]!==null).length};
      };
      return {phase:p.phase,scale:p.scale,mode:p.mode,polarity:p.polarity,maxBarPx:Math.max(0,...bars.map(b=>b[2])),flux:summary(ids[1]),emf:summary(ids[2])};
    };
    const process=()=>JSON.stringify({rfOn:sim.rfOn,running:sim.running,icpPower:sim.icpPower,biasPower:sim.biasPower,flows:sim.flows,etchDepth:sim.etchDepth,maskRemain:sim.maskRemain,processTime:sim.processTime});
    window.__phaseAudit={edit,pixels,fresh,compareFresh,capture,process,processBefore:process(),ids,plots};
    edit('gauss',true);edit('faradaySweep','radius');edit('phase',0);document.getElementById('physicalRefFaraday').open=true;physicalReferenceRender();
  })()`);
  evidence.phase=await run(`(()=>{
    const a=__phaseAudit,before={gauss:referenceGauss,sweep:referenceDiskSweep},rows=[];
    for(const phase of [0,45,89,90,91,180,270,360]){a.edit('phase',phase);rows.push(a.capture());a.compareFresh('phase '+phase);}
    return {rows,sameGeometry:before.gauss===referenceGauss&&before.sweep===referenceDiskSweep};
  })()`);
  assert.ok(evidence.phase.sameGeometry);
  const baseline=evidence.phase.rows[0],peakEmf=evidence.phase.rows.find(row=>row.phase===90).emf.maxFraction;
  for(const row of evidence.phase.rows){
    const angle=row.phase*Math.PI/180;near(row.maxBarPx,baseline.maxBarPx*Math.abs(Math.cos(angle)));
    near(row.flux.ymax,baseline.flux.ymax);near(row.emf.ymax,baseline.emf.ymax);
    near(row.flux.maxFraction,baseline.flux.maxFraction*Math.abs(Math.cos(angle)));
    near(row.emf.maxFraction,peakEmf*Math.abs(Math.sin(angle)));
    if(row.phase===90||row.phase===270)assert.ok(row.maxBarPx<1e-10&&row.flux.maxFraction<1e-15);
  }
  evidence.modes=await run(`(()=>{
    const a=__phaseAudit,rows=[];a.edit('phase',45);
    for(const mode of ['off','dc','rf'])for(const scale of [.5,2,1]){a.edit('mode',mode);a.edit('scale',scale);rows.push(a.capture());a.compareFresh(mode+'/'+scale);}
    return rows;
  })()`);
  for(const row of evidence.modes){
    if(row.mode==='off'){assert.equal(row.maxBarPx,0);assert.deepEqual(row.flux.yticks,[0]);assert.equal(row.flux.maxFraction,0);}
    if(row.mode!=='rf'){assert.deepEqual(row.emf.yticks,[0]);assert.equal(row.emf.maxFraction,0);}
    else{assert.equal(row.flux.yticks,null);assert.equal(row.emf.yticks,null);near(row.flux.ymax,baseline.flux.ymax*row.scale);}
  }
  evidence.visibility=await run(`(()=>{
    const a=__phaseAudit,detail=document.getElementById('physicalRefFaraday'),before=referenceDiskSweep;
    detail.open=false;const canvas=document.getElementById('physicalRefFluxSweep'),w=canvas.width,h=canvas.height;canvas.width+=40;canvas.height+=20;physicalReferenceRender();
    detail.open=true;referenceFaradayRender(teachingPresentation.physical);a.compareFresh('hidden intrinsic resize');
    canvas.width=w;canvas.height=h;physicalReferenceRender();a.compareFresh('restored dimensions');
    const session=teachingSessionSnapshot(),pixels=a.pixels();a.edit('phase',180);a.edit('scale',2);teachingRestoreSession(session);detail.open=true;physicalReferenceRender();
    const restored=a.ids.every(id=>a.pixels()[id]===pixels[id]);a.compareFresh('restored teaching session');
    return {sameGeometry:before===referenceDiskSweep,restored};
  })()`);
  assert.ok(evidence.visibility.sameGeometry&&evidence.visibility.restored);
  evidence.exclusion=await run(`(()=>{
    const a=__phaseAudit;a.edit('faradaySweep','tilt');a.edit('faradayRadius',110);a.edit('faradayY',30);const rows=[];
    for(const mode of ['rf','dc','off']){a.edit('mode',mode);rows.push(a.capture());a.compareFresh('all excluded '+mode);}
    return rows;
  })()`);
  for(const row of evidence.exclusion)for(const q of [row.flux,row.emf]){assert.equal(q.valid,0);assert.deepEqual(q.yticks,[]);assert.match(q.ylabel,/unavailable/);}
  const csv=await run(`(()=>{
    const a=__phaseAudit;a.edit('faradayY',5);a.edit('faradayRadius',40);a.edit('faradaySweep','radius');a.edit('mode','rf');a.edit('phase',90);
    const p=teachingPresentation.physical;return {gauss:gaussCSV(p,referenceGaussBox(p)),faraday:faradaySweepCSV(p,referenceFaradaySweep(p))};
  })()`);
  const faces=parseReferenceCSV(csv.gauss).rows,disks=parseReferenceCSV(csv.faraday).rows;
  assert.ok(faces.some(row=>Number(row.flux_Wb)!==0&&Math.abs(Number(row.flux_Wb))<1e-20));
  assert.ok(disks.some(row=>row.valid==='1'&&Number(row.flux_Wb)!==0&&Math.abs(Number(row.flux_Wb))<1e-20));
  evidence.csv={faceRows:faces.length,diskRows:disks.length,computedRoundoffRetained:true};
  for(const kind of ['gauss','faraday']){
    await run(`(()=>{document.getElementById('referenceJumpSelect').value=${JSON.stringify(kind)};document.getElementById('referenceJumpOpen').click();const element=document.getElementById(${JSON.stringify(kind==='gauss'?'physicalRefGaussResults':'physicalRefFaradaySweepView')});element.scrollIntoView({block:'center',behavior:'instant'});})()`);
    const screenshot=await browser.call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    fs.writeFileSync(screenshots[kind],Buffer.from(screenshot.data,'base64'));
  }
  evidence.processUnchanged=await run('__phaseAudit.process()===__phaseAudit.processBefore');assert.ok(evidence.processUnchanged);
  assert.deepEqual(browser.errors,[]);evidence.pass=true;
  console.log('PASS reference phase axes: actual controls, cardinal crossings, modes, physical scale, excluded sweeps, resized and restored pixels');
}catch(error){evidence.pass=false;evidence.error=error.stack;throw error;}
finally{evidence.errors=browser.errors;fs.writeFileSync(report,JSON.stringify(evidence,null,2)+'\n');await browser.close();}
