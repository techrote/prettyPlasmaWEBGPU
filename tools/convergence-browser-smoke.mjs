// Native Node/CDP smoke (same no-dependency convention as correctness).
// Default forces Canvas fallback. PROFILE_WEBGPU=1 is a separate SOFTWARE-adapter attempt.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const html=fs.readFileSync(file,'utf8').replace(/\r\n?/g,'\n');
const expected=createHash('sha256').update(JSON.stringify([...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]))).digest('hex');
const software=process.env.PROFILE_WEBGPU==='1';
const chrome=[process.env.CHROME_BIN,process.env.CHROMIUM_BIN,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean)
  .find(bin=>spawnSync(bin,['--version'],{encoding:'utf8',timeout:5000}).status===0);
if(!chrome){if(process.env.REQUIRE_BROWSER==='1')throw Error('No browser executable');console.log('SKIP browser smoke: no Chromium');process.exit(0);}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-profile-'));
const flags=['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+dir,
  '--window-size=1280,720','--no-first-run','--no-default-browser-check','--disable-background-networking'];
const softwareBackend=process.env.PLASMA_WEBGPU_BACKEND??'swiftshader';
const softwareFlags={
  legacy:['--enable-unsafe-webgpu','--use-angle=swiftshader','--enable-features=Vulkan','--disable-vulkan-surface'],
  swiftshader:['--enable-unsafe-webgpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-vulkan=swiftshader','--enable-features=Vulkan'],
  'swiftshader-no-surface':['--enable-unsafe-webgpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-vulkan=swiftshader','--enable-features=Vulkan','--disable-vulkan-surface'],
  'angle-vulkan':['--enable-unsafe-webgpu','--use-angle=vulkan','--use-vulkan=swiftshader','--use-webgpu-adapter=swiftshader','--enable-features=Vulkan','--disable-vulkan-surface']
}[softwareBackend];
if(software&&!softwareFlags)throw Error('Unknown software adapter profile '+softwareBackend);
if(software)flags.push(...softwareFlags);
else flags.push('--disable-gpu');
const child=spawn(chrome,[...flags,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=15000){const end=Date.now()+ms;while(Date.now()<end){const v=await fn();if(v)return v;await sleep(100);}throw Error('Timed out waiting for browser witness');}
let ws,id=0;const requests=new Map(),errors=[];
try{
  const active=await until(()=>{try{return fs.readFileSync(path.join(dir,'DevToolsActivePort'),'utf8');}catch{return null;}});
  const port=active.split('\n')[0],targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  ws.addEventListener('message',e=>{
    const msg=JSON.parse(e.data);
    if(msg.id){const waiter=requests.get(msg.id);if(waiter){requests.delete(msg.id);clearTimeout(waiter.timer);msg.error?waiter.reject(Error(JSON.stringify(msg.error))):waiter.resolve(msg.result);}}
    if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description??msg.params.exceptionDetails.text);
  });
  function call(method,params={}){
    return new Promise((resolve,reject)=>{const n=++id;const timer=setTimeout(()=>{requests.delete(n);reject(Error('CDP timeout '+method));},15000);requests.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}));});
  }
  async function evaluate(expression){
    const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);
    return result.result.value;
  }
  await call('Runtime.enable');await call('Page.enable');
  if(!software)await call('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true});"});
  await call('Page.navigate',{url:pathToFileURL(file).href});
  await until(()=>evaluate("document.readyState==='complete' && typeof PlasmaProfile!=='undefined' && typeof profileEnvironment==='function'"));
  // Actual UI, Canvas fallback only; no claim of GPU lifecycle acceptance.
  const run=async expr=>evaluate(expr);
  await until(()=>run("document.getElementById('status').textContent.includes('Canvas mode')"));
  assert.equal(await run("(()=>{document.getElementById('toggleRF').click();return sim.rfOn})()"),true);
  await until(()=>run("sim.ne>0"));
  for(const [name,expected] of [['Classic glow',[1.5,.8,2.5]],['Plasma aurora',[2.2,.7,3.5]],['Ion storm',[2.8,.6,4]]]){
    const values=await run("(()=>{const el=document.getElementById('globalPreset');el.value="+JSON.stringify(name)+";el.dispatchEvent(new Event('change'));return [sim.bloomIntensity,sim.bloomThreshold,sim.turbDensity]})()");
    assert.deepEqual(values,expected,name);
  }
  await run("document.getElementById('toggleRF').click();true");
  await until(()=>run("sim.ne===0 && sim.etchRate===0"));
  for(let i=0;i<3;i++){await run("document.getElementById('view2d').click();document.getElementById('view3d').click();true");}
  await run("sim.rfOn=true;sim.icpPower=0;true");await until(()=>run("sim.ne===0"));await run("sim.rfOn=false;sim.icpPower=1200;true");
  const saved=await run(`(async()=>{let blob;const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
    URL.createObjectURL=b=>{blob=b;return create.call(URL,b)};HTMLAnchorElement.prototype.click=function(){};
    try{document.getElementById('exportProject').click();return JSON.parse(await blob.text());}
    finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}})()`);
  assert.equal(saved.schema,'prettyplasma.project/1');
  async function importProject(data){return run(`(()=>{const old=HTMLInputElement.prototype.click;HTMLInputElement.prototype.click=function(){
      const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(JSON.stringify(data))}],'test.json',{type:'application/json'}));
      this.files=dt.files;this.dispatchEvent(new Event('change'));};
      try{document.getElementById('importProject').click();}finally{HTMLInputElement.prototype.click=old;}return true;})()`);}
  await run("sim.icpPower=800;true");await importProject(saved);await until(()=>run("sim.icpPower===1200 && sim.fxPreset==='Ion storm'"));
  const bad=structuredClone(saved);bad.sim.particleCount=1e9;await importProject(bad);
  await until(()=>run("notificationEl.textContent.includes('IMPORT FAILED')"));
  assert.equal(await run("sim.particleCount"),saved.sim.particleCount);
  // Teaching is a separate presentation: actual controls, saved steps, and import rollback.
  const before=await run("JSON.stringify({orbit:sim.orbit,dimension:sim.dimension,rfOn:sim.rfOn,fxPreset:sim.fxPreset,icpPower:sim.icpPower})");
  await run("(()=>{const m=document.getElementById('presentationMode');m.value='teaching';m.dispatchEvent(new Event('change'));return true;})()");
  assert.equal(await run("teachingGallery.steps.length"),22);
  assert.equal(await run("document.querySelectorAll(\'#teachingStepList img\').length"),22);
  assert.ok(await run("Array.from(document.querySelectorAll(\'#teachingStepList img\')).every(i=>i.src.startsWith(\'data:image/png\'))"));
  assert.equal(await run("teachingPresentation.layers.coil"),true);
  await run("document.getElementById('teachingPresentToggle').click();true");assert.equal(await run("document.body.classList.contains('teaching-present')"),true);
  await run("teachingApply(3);true");assert.equal(await run("document.getElementById('teachingFieldContent').parentElement.id"),'teachingFieldInset');
  assert.equal(await run("teachingPresentation.fieldStudy"),true);
  await run("(()=>{const el=document.getElementById('teachingFieldPlane');el.value='90';el.dispatchEvent(new Event('change'));return true;})()");
  assert.ok(await run("teachingFieldCache.has(90)"));
  // Physical reference: exact integrated lesson, actual controls, independent Canvas.
  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='faraday'));true");
  assert.equal(await run("teachingPresentation.physical.phase"),90);
  assert.equal(await run("document.getElementById('physicalRefContent').parentElement.id"),'teachingFieldInset');
  assert.equal(await run("document.getElementById('physicalRefContent').classList.contains('hidden')"),false);
  const gridBefore=await run("referenceBuilds");
  await run("(()=>{const el=document.querySelector('[data-phys=phase]');el.value='180';el.dispatchEvent(new Event('input'));return true;})()");
  assert.equal(await run("referenceBuilds"),gridBefore);
  assert.equal(await run("teachingPresentation.physical.phase"),180);
  await run("(()=>{const el=document.querySelector('[data-phys=alphaE]');el.value='0.4';el.dispatchEvent(new Event('input'));return true;})()");
  assert.equal(await run("teachingPresentation.physical.alphaE"),0.4);
  assert.equal(await run("referenceBuilds"),gridBefore);
  assert.ok(await run("document.getElementById('physicalRefProbe').textContent.includes('V/m')"));
  await run("(()=>{const el=document.querySelector('[data-phys=offset]');el.value='30';el.dispatchEvent(new Event('change'));return true;})()");
  assert.equal(await run("referenceBuilds"),gridBefore+1);
  const shot=async name=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(name,Buffer.from(r.data,'base64'));};
  // Real-browser CPU update/submit timing (Canvas calls, not GPU execution or presentation time).
  const timing=await run(`(()=>{const p=teachingPresentation.physical,phase=[],planes=[],count=referenceBuilds;
    for(let i=0;i<30;i++){p.phase=(i*13)%360;const t=performance.now();physicalReferenceRender();phase.push(performance.now()-t);}
    const phaseBuilds=referenceBuilds-count;for(const offset of [5,10,15,20,25,30]){p.offset=offset;const t=performance.now();physicalReferenceRender();planes.push(performance.now()-t);}
    return {phaseMs:phase,planeMs:planes,phaseBuilds,planeBuilds:referenceBuilds-count-phaseBuilds,renderer:'Canvas fallback',scope:'CPU synchronous update and Canvas command submission only'};
  })()`);
  assert.equal(timing.phaseBuilds,0);assert.equal(timing.planeBuilds,6);assert.ok([...timing.phaseMs,...timing.planeMs].every(t=>Number.isFinite(t)&&t>=0));
  fs.writeFileSync('plasma-reference-cpu.json',JSON.stringify(timing,null,2)+'\n');
  await shot('plasma-reference-fields.png');
  // Actual independent flux and circulation teaching witness, once-built disk.
  const integral=await run(`(()=>{const p=teachingPresentation.physical,el=document.getElementById('physicalRefFaraday');el.open=true;p.phase=90;physicalReferenceRender();const first=referenceFaradayBuilds,a=R.inductionAt(referenceDisk,p.scale*.001,Math.PI/2,p.polarity,p.mode);p.phase=270;physicalReferenceRender();const b=R.inductionAt(referenceDisk,p.scale*.001,3*Math.PI/2,p.polarity,p.mode);return {first,last:referenceFaradayBuilds,a,b,label:document.getElementById('physicalRefBLabel').textContent,readout:document.getElementById('physicalRefFaradayReadout').textContent}})()`);
  assert.equal(integral.first,1);assert.equal(integral.last,1);assert.ok(integral.a.relativeGap<.002);
  assert.ok(Math.abs(integral.a.emf+integral.b.emf)<1e-12);assert.match(integral.label,/zero now/);assert.match(integral.readout,/Wb/);assert.match(integral.readout,/V/);
  await run("document.getElementById('physicalRefFaraday').open=false;true");
  // Exhaustive new reference masks, real Canvas and DOM; original scene tested separately below.
  const allMasks=[];
  for(let start=0;start<2048;start+=64){
    const rows=await run(`(()=>{const saved=teachingPresentation.physical,rows=[];
      try{for(let n=${start};n<${start+64};n++){const p=physicalReferenceDefault('');p.enabled=true;p.phase=45;
        PHYSICAL_KEYS.forEach((k,i)=>p[k]=!!(n&(1<<i)));teachingPresentation.physical=p;physicalReferenceRender();
        const pairs=[['physicalRefBView',p.B||p.trace],['physicalRefEView',p.E],['physicalRefHeatView',p.heat],['physicalRefPopulationView',p.neutral||p.electron||p.ion||p.production],['physicalRefSheathView',p.potential||p.sheath||p.impact],['physicalRefPotentialView',p.potential],['physicalRefDensityView',p.sheath],['physicalRefImpactView',p.impact]];
        rows.push(pairs.every(([id,on])=>document.getElementById(id).classList.contains('hidden')===!on)&&!['physicalRefProbe','physicalRefPopulationReadout','physicalRefSheathReadout','physicalRefCost'].some(id=>!document.getElementById(id).closest('.hidden')&&/NaN|Infinity/.test(document.getElementById(id).textContent)));
      }}finally{teachingPresentation.physical=saved;}return rows;})()`);
    allMasks.push(...rows);
  }
  assert.equal(allMasks.length,2048);assert.ok(allMasks.every(Boolean));
  await run("physicalReferenceRender();true");
  fs.writeFileSync('plasma-reference-browser-masks.json',JSON.stringify({passed:allMasks.filter(Boolean).length,total:allMasks.length,renderer:'real Chromium Canvas fallback',faraday:integral},null,2)+'\n');
  console.log('PASS Faraday integral witness, 2048 real browser reference masks');
  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='faraday'));document.getElementById('physicalRefFaraday').open=true;true");
  const movedDisk=await run("(()=>{const p=teachingPresentation.physical;const set=(k,v)=>{const e=document.querySelector('[data-phys='+k+']');e.value=v;e.dispatchEvent(new Event('change'));};set('faradayRadius','30');set('faradayTilt','45');set('faradayAzimuth','30');set('faradaySweep','tilt');const first=referenceDiskSweepBuilds,builds=referenceFaradayBuilds;const valid=referenceDisk.valid;const a=R.inductionAt(referenceDisk,.001,Math.PI/2);p.phase=270;physicalReferenceRender();const b=R.inductionAt(referenceDisk,.001,3*Math.PI/2);return {valid,a,b,first,last:referenceDiskSweepBuilds,builds,after:referenceFaradayBuilds,rows:referenceDiskSweep.data.rows.length,readout:document.getElementById('physicalRefFaradayReadout').textContent};})()");
  assert.ok(movedDisk.valid&&movedDisk.a.emf*movedDisk.b.emf<0);assert.equal(movedDisk.first,movedDisk.last);assert.equal(movedDisk.builds,movedDisk.after);assert.equal(movedDisk.rows,7);assert.match(movedDisk.readout,/Tilt 45°/);
  const invalidDisk=await run("(()=>{const p=teachingPresentation.physical;p.faradaySweep='none';p.faradayRadius=110;p.faradayY=40;p.faradayTilt=0;physicalReferenceRender();return {valid:referenceDisk.valid,readout:document.getElementById('physicalRefFaradayReadout').textContent}})()");
  assert.equal(invalidDisk.valid,false);assert.match(invalidDisk.readout,/Excluded disk/);
  await run("document.getElementById('physicalRefFaradayReset').click();true");
  assert.ok(await run("referenceDisk.valid&&teachingPresentation.physical.faradayRadius===40&&teachingPresentation.physical.faradayTilt===0"));
  await run("(()=>{const p=teachingPresentation.physical;p.faradaySweep='height';physicalReferenceRender();return true;})()");
  const diskCSV=await run("(async()=>{let blob;const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;URL.createObjectURL=b=>{blob=b;return create.call(URL,b)};HTMLAnchorElement.prototype.click=function(){};try{document.getElementById('physicalRefFaradayExport').click();return (await blob.text()).trim().split('\\r\\n').length;}finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}})()");
  assert.equal(diskCSV,10);await shot('plasma-reference-faraday-experiment.png');
  await run("document.getElementById('physicalRefFaraday').open=false;true");
  console.log('PASS oriented Faraday controls, independent cache, exclusion, reset and CSV');
  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='static-field'));true");
  const box=await run("(()=>{const p=teachingPresentation.physical,e=document.querySelector('[data-phys=gauss]');e.checked=true;e.dispatchEvent(new Event('change'));const first=referenceGaussBuilds,base=referenceGaussBox(p);p.phase=180;p.mode='rf';physicalReferenceRender();const after=referenceGaussBuilds;const e2=document.querySelector('[data-phys=gaussConvergence]');e2.checked=true;e2.dispatchEvent(new Event('change'));return {valid:base.valid,first,after,convergence:referenceGaussBuilds,rows:referenceGauss.rows.size,readout:document.getElementById('physicalRefGaussReadout').textContent};})()");
  assert.ok(box.valid);assert.equal(box.first,box.after);assert.equal(box.convergence,box.first+2);assert.equal(box.rows,3);assert.match(box.readout,/Net outward flux/);
  const gaussCSVLines=await run("(async()=>{let blob;const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;URL.createObjectURL=b=>{blob=b;return create.call(URL,b)};HTMLAnchorElement.prototype.click=function(){};try{document.getElementById('physicalRefGaussExport').click();return (await blob.text()).trim().split('\\r\\n').length;}finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}})()");
  assert.equal(gaussCSVLines,7);await shot('plasma-reference-magnetic-box.png');
  const invalidBox=await run("(()=>{const p=teachingPresentation.physical;p.gaussConvergence=false;p.gaussH=110;p.gaussV=35;physicalReferenceRender();return {valid:referenceGaussBox(p).valid,readout:document.getElementById('physicalRefGaussReadout').textContent};})()");
  assert.equal(invalidBox.valid,false);assert.match(invalidBox.readout,/Excluded closed boundary/);
  await run("document.getElementById('physicalRefGaussReset').click();true");
  assert.ok(await run("referenceGaussBox(teachingPresentation.physical).valid"));
  console.log('PASS closed-surface flux, shared-edge witness, refinement, cache, boundary exclusion and CSV');


  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='sheath'));true");
  assert.ok(await run("document.getElementById('physicalRefSheathReadout').textContent.includes('Ion flux')"));
  await shot('plasma-reference-sheath.png');
  // Source-matched numerical teaching controls and persisted v4 state.
  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='diffusion'));true");
  assert.equal(await run("teachingPresentation.physical.slab"),true);
  assert.ok(await run("document.getElementById('physicalRefSlabReadout').textContent.includes('Inventory residual')"));
  const slab=await run(`(()=>{const p=teachingPresentation.physical,old=referenceSlab.data,ctl=document.querySelector('[data-phys=slabTheta]');ctl.value='0.2';ctl.dispatchEvent(new Event('input'));const now=referenceSlab.data;return {before:old.remaining,after:now.remaining,balance:now.balanceResidual,nonnegative:now.minDensity>=0}})()`);
  assert.ok(slab.after<slab.before&&slab.nonnegative&&Math.abs(slab.balance)<1e-12);
  await shot('plasma-reference-diffusion.png');
  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='sheath'));true");
  const scaled=await run(`(()=>{const p=teachingPresentation.physical,old=referenceSheath.data,ctl=document.querySelector('[data-phys=sheathTe]');ctl.value='8';ctl.dispatchEvent(new Event('change'));const now=referenceSheath.data;const x=document.querySelector('[data-phys=sheathPhysicalX]');x.checked=true;x.dispatchEvent(new Event('change'));return {ratio:now.thickness/old.thickness,energy:now.data.at(-1).ionEV/old.data.at(-1).ionEV,mm:p.sheathPhysicalX,readout:document.getElementById('physicalRefSheathReadout').textContent}})()`);
  assert.ok(Math.abs(scaled.ratio-2)<1e-10&&Math.abs(scaled.energy-4)<1e-10&&scaled.mm);assert.match(scaled.readout,/Wall E normal/);
  await shot('plasma-reference-sheath-scaled.png');
  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='equilibrium'));true");
  await run("(()=>{const e=document.querySelector('[data-phys=popSeed]');e.value='0';e.dispatchEvent(new Event('change'));return true;})()");
  assert.ok(await run("referencePop.rows.every(s=>s.p===0)"));
  console.log('PASS finite volume slab balance, sheath dimensional scaling, zero-seed reference controls');
  // Energy-aware global lesson: actual UI, balance, probe coupling and cached phase.
  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='electron'));true");
  assert.ok(await run("teachingPresentation.physical.energy&&referenceEnergy.data.maxEnergyResidual<1e-9"));
  const eManual=await run("(()=>{const d=referenceEnergy.data;return {p:d.rows.at(-1).p,Te:d.rows.at(-1).Te,energy:d.maxEnergyResidual}})()");
  assert.ok(eManual.p>0&&eManual.Te>0&&eManual.energy<1e-9);
  await run("document.getElementById('physicalRefEnergyToField').click();document.getElementById('physicalRefFieldToEnergy').click();true");
  assert.ok(await run("!document.getElementById('physicalRefFieldToEnergy').classList.contains('hidden')"));
  await shot('plasma-reference-energy.png');
  const eProbe=await run(`(()=>{const p=teachingPresentation.physical,e=document.querySelector('[data-phys=energyUseProbe]');e.checked=true;e.dispatchEvent(new Event('change'));const first=referenceEnergyBuilds,H=referenceEnergy.data.params.H;p.phase=270;physicalReferenceRender();return {first,last:referenceEnergyBuilds,H,after:referenceEnergy.data.params.H,info:document.getElementById('physicalRefEnergyInput').textContent}})()`);
  assert.equal(eProbe.first,eProbe.last);assert.equal(eProbe.H,eProbe.after);assert.ok(eProbe.H>0);assert.match(eProbe.info,/Prescribed RF probe/);
  await run("(()=>{const e=document.querySelector('[data-phys=mode]');e.value='off';e.dispatchEvent(new Event('change'));return true;})()");
  assert.equal(await run("referenceEnergy.data.params.H"),0);
  await run("(()=>{const e=document.querySelector('[data-phys=energySeed]');e.value='0';e.dispatchEvent(new Event('change'));return true;})()");
  assert.ok(await run("referenceEnergy.data.rows.every(s=>s.p===0&&s.Te===null)"));
  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='electron'));document.querySelector('[data-phys=energyH]').value='42';document.querySelector('[data-phys=energyH]').dispatchEvent(new Event('change'));document.getElementById('teachingSave').click();true");
  assert.equal(await run("teachingGallery.steps.find(s=>s.id==='electron').physical.energyH"),42);
  fs.writeFileSync('plasma-reference-energy-browser.json',JSON.stringify({manual:eManual,probe:eProbe,zeroSeed:true,off:true,persistence:true},null,2)+'\n');
  console.log('PASS energy balance, optional probe source, phase cache, zero seed, v5 lesson persistence');


  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='equilibrium'));true");
  assert.ok(await run("document.getElementById('physicalRefPopulationReadout').textContent.includes('Nonnegative equilibrium branch')"));
  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='faraday'));document.getElementById('physicalRefAlignSection').click();true");
  assert.ok(await run("teachingPresentation.orbit[1]===1.34&&teachingPresentation.orbit[3]===teachingPresentation.physical.offset"));
  await run("(()=>{const e=document.querySelector('[data-phys=worldWidth]');e.value='3.5';e.dispatchEvent(new Event('input'));return true;})()");
  assert.equal(await run("teachingPresentation.physical.worldWidth"),3.5);
  assert.ok(await run("document.getElementById('physicalRefProbe').textContent.includes('World xyz')"));
  console.log('PASS spatial instrument controls, section camera and world probe coordinates');
  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='electric-field'));true");
  assert.ok(await run("!document.getElementById('physicalRefScalarView').classList.contains('hidden')"));
  await run("(()=>{const e=document.querySelector('[data-phys=scalarScale]');e.value='fixed';e.dispatchEvent(new Event('change'));const l=document.querySelector('[data-phys=scalarLog]');l.checked=true;l.dispatchEvent(new Event('change'));return true;})()");
  assert.ok(await run("document.getElementById('physicalRefScalarTitle').textContent.includes('fixed full scale')&&document.getElementById('physicalRefScalarReadout').textContent.includes('above scale')"));
  await run("document.getElementById('physicalRefScalarFit').click();true");
  assert.ok(await run("teachingPresentation.physical.scalarScale==='fixed'&&document.getElementById('physicalRefScalarFitStatus').textContent.includes('rounded up')"));
  const legend=await run("(()=>{const p=teachingPresentation.physical,c=document.getElementById('physicalRefScalar'),r=c.getBoundingClientRect(),u=p.probeU,v=p.probeV;c.dispatchEvent(new MouseEvent('click',{clientX:r.left+r.width*.8,clientY:r.top+r.height*.9}));return p.probeU===u&&p.probeV===v})()");
  assert.ok(legend);
  console.log('PASS quantitative scalar view, fixed scale, logarithmic contrast, fit and noninteractive legend');
  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='flux-evolution'));true");
  assert.ok(await run("!document.getElementById('physicalRefSurveyView').classList.contains('hidden')"));
  const survey=await run("(()=>{const p=teachingPresentation.physical,a=referenceSurveyBuilds;const e=document.querySelector('[data-phys=profileAtlas]');e.checked=true;e.dispatchEvent(new Event('change'));const first=referenceAtlasBuilds;const c=document.getElementById('physicalRefAtlas'),r=c.getBoundingClientRect();c.dispatchEvent(new MouseEvent('click',{clientX:r.left+r.width*30/570,clientY:r.top+r.height*40/426}));const selected=p.offset;p.phase=180;physicalReferenceRender();return {first,last:referenceAtlasBuilds,selected,profileBuilds:referenceSurveyBuilds-a,rows:referenceAtlas.data.sections.reduce((n,s)=>n+s.rows.length,0),readout:document.getElementById('physicalRefAtlasReadout').textContent};})()");
  assert.equal(survey.rows,2223);assert.equal(survey.selected,-60);assert.equal(survey.first,survey.last);assert.equal(survey.profileBuilds,0);assert.match(survey.readout,/Nine sections/);
  await run("document.getElementById('physicalRefAtlasFit').click();true");
  assert.ok(await run("teachingPresentation.physical.scalarScale==='fixed'"));
  const csv=await run("(async()=>{let blob;const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;URL.createObjectURL=b=>{blob=b;return create.call(URL,b)};HTMLAnchorElement.prototype.click=function(){};try{document.getElementById('physicalRefSurveyExport').click();return (await blob.text()).trim().split('\\r\\n').length;}finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}})()");
  assert.equal(csv,2249);
  await shot('plasma-reference-survey.png');
  console.log('PASS field transect, nine-section atlas, selection, fixed scale, cached geometry and CSV');


  await run("teachingApply(teachingGallery.steps.findIndex(s=>s.id==='faraday'));document.querySelector('[data-phys=phase]').value='125';document.querySelector('[data-phys=phase]').dispatchEvent(new Event('input'));document.getElementById('teachingSave').click();true");
  assert.equal(await run("teachingGallery.steps.find(s=>s.id==='faraday').physical.phase"),125);
  console.log('PASS physical reference controls, geometry cache, population and sheath readouts, saved reference state');
  await run("document.getElementById('teachingPresentNext').click();document.getElementById('teachingPresentExit').click();teachingApply(0);true");
  assert.equal(await run("document.body.classList.contains('teaching-present')"),false);
  await run("document.getElementById('teachingNone').click();true");
  assert.equal(await run("Object.values(teachingPresentation.layers).some(Boolean)"),false);
  assert.deepEqual(await run(`(()=>{const calls={stroke:0,fill:0,fillRect:0,fillText:0},saved={};
    for(const k of Object.keys(calls)){saved[k]=preview[k];preview[k]=function(...a){calls[k]++;return saved[k].apply(this,a)};}
    try{drawChamber();return calls;}finally{for(const k of Object.keys(saved))preview[k]=saved[k];}})()`),{stroke:0,fill:0,fillRect:0,fillText:0});
  await run("document.getElementById('view2d').click();true");
  assert.equal(await run("teachingPresentation.dimension"),'2d');
  await run("document.getElementById('teachingGalleryTitle').value='Custom laboratory lesson';document.getElementById('teachingRename').click();true");
  await run("document.querySelector('[data-solo=coil]').click();true");
  assert.equal(await run("Object.values(teachingPresentation.layers).filter(Boolean).length"),1);
  await run("document.getElementById('teachingEditTitle').value='Solo coil';document.getElementById('teachingCapture').click();true");
  assert.equal(await run("teachingGallery.steps.length"),23);
  assert.equal(await run("teachingGallery.steps[teachingIndex].title"),'Solo coil');
  await run("document.getElementById('teachingAnnotationLayer').value='coil';document.getElementById('teachingAnnotationText').value='Continuous winding';document.getElementById('teachingAnnotationAdd').click();document.getElementById('teachingSave').click();true");
  assert.equal(await run("teachingGallery.steps[teachingIndex].annotations.find(a=>a.layer==='coil').text"),'Continuous winding');
  await run("document.getElementById('teachingLiveThumb').click();true");await until(()=>run("teachingLiveThumbs.has(teachingGallery.steps[teachingIndex].id)"));
  await run("document.getElementById('teachingUp').click();document.getElementById('teachingDuplicate').click();true");
  assert.equal(await run("teachingGallery.steps.length"),24);
  await run("document.getElementById('teachingDelete').click();true");
  assert.equal(await run("teachingGallery.steps.length"),23);
  const gallery=await run(`(async()=>{let blob;const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
    URL.createObjectURL=b=>{blob=b;return create.call(URL,b)};HTMLAnchorElement.prototype.click=function(){};
    try{document.getElementById('teachingExport').click();return JSON.parse(await blob.text());}
    finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}})()`);
  assert.equal(gallery.schema,'prettyplasma.gallery/11');assert.equal(gallery.title,'Custom laboratory lesson');assert.equal(gallery.steps.find(s=>s.title==='Solo coil').dimension,'2d');
  async function importGallery(data){return run(`(()=>{const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(JSON.stringify(data))}],'gallery.json',{type:'application/json'}));const el=document.getElementById('teachingFile');el.files=dt.files;el.dispatchEvent(new Event('change'));return true;})()`);}
  const invalid=structuredClone(gallery);invalid.steps[0].physical.phase=999;
  await importGallery(invalid);await until(()=>run("document.getElementById('teachingStatus').textContent.includes('rejected')"));
  assert.equal(await run("teachingGallery.steps.length"),23);
  await importGallery(gallery);await until(()=>run("teachingIndex===0&&document.getElementById('teachingStatus').textContent.startsWith('1 /')"));
  assert.equal(await run("JSON.stringify(teachingGallery)"),JSON.stringify(gallery));
  await run("document.getElementById('teachingNext').click();document.getElementById('teachingPrev').click();teachingSetMode('laboratory');true");
  assert.equal(await run("teachingPresentation===null"),true);
  assert.equal(await run("JSON.stringify({orbit:sim.orbit,dimension:sim.dimension,rfOn:sim.rfOn,fxPreset:sim.fxPreset,icpPower:sim.icpPower})"),before);
  console.log('PASS teaching layer isolation, gallery authoring, reorder, import rollback, export and laboratory restoration');
  await run("teachingSetMode('teaching');true");

  // Ergonomic workspace: exact saved gallery versus session drafts.
  const ux=await run(`(()=>{
    teachingDrafts.clear();teachingUndoStack.length=0;teachingRedoStack.length=0;
    const start=teachingGallery.steps.findIndex(s=>s.id==='anatomy');
    teachingApply(start,false);const saved=teachingGallery.steps[start].title,el=document.getElementById('teachingEditTitle');
    el.value='Working anatomy draft';el.dispatchEvent(new Event('input',{bubbles:true}));
    const dirty=document.getElementById('teachingDraftStatus').textContent.includes('Working draft');
    document.getElementById('teachingNext').click();document.getElementById('teachingPrev').click();
    const restored=el.value==='Working anatomy draft'&&teachingGallery.steps[start].title===saved;
    teachingSetMode('laboratory');teachingSetMode('teaching');
    const modeRestored=el.value==='Working anatomy draft';
    document.getElementById('teachingDraftFilter').checked=true;document.getElementById('teachingDraftFilter').dispatchEvent(new Event('change'));
    const count=document.querySelectorAll('#teachingStepList .teaching-thumb:not(.hidden)').length;
    document.getElementById('teachingSearchClear').click();
    const search=document.getElementById('teachingSearch');search.value='Faraday';search.dispatchEvent(new Event('input'));
    const matches=Array.from(document.querySelectorAll('#teachingStepList .teaching-thumb:not(.hidden)')).map(x=>x.dataset.stepId);
    document.getElementById('teachingSearchClear').click();
    document.getElementById('teachingCompactGallery').checked=true;document.getElementById('teachingCompactGallery').dispatchEvent(new Event('change'));
    const compact=document.getElementById('teachingStepList').classList.contains('compact-gallery');
    document.getElementById('teachingRestore').click();const reverted=el.value===saved;
    document.getElementById('teachingUndo').click();const undo=el.value==='Working anatomy draft';
    document.getElementById('teachingRedo').click();const redo=el.value===saved;
    return {dirty,restored,modeRestored,count,matches,compact,reverted,undo,redo};
  })()`);
  assert.ok(ux.dirty&&ux.restored&&ux.modeRestored&&ux.compact&&ux.reverted&&ux.undo&&ux.redo);
  assert.ok(ux.count>=1&&ux.matches.includes('faraday'));
  const atomic=await run(`(()=>{
    const a=teachingGallery.steps[teachingIndex].id,old=JSON.stringify(teachingGallery);
    document.getElementById('teachingEditTitle').value='Valid draft';teachingNavigate(teachingIndex+1);
    document.getElementById('teachingEditTitle').value='';teachingSaveAllDrafts();const rejected=JSON.stringify(teachingGallery)===old&&document.getElementById('teachingStatus').textContent.includes('rejected');
    document.getElementById('teachingEditTitle').value='Second draft';teachingSaveAllDrafts();
    const saved=teachingGallery.steps.find(s=>s.id===a).title==='Valid draft'&&teachingDrafts.size===0;
    teachingUndoRedo();const undone=JSON.stringify(teachingGallery)===old;teachingRedoStack.length=0;teachingDrafts.clear();teachingApply(0,false);
    return {rejected,saved,undone};
  })()`);
  assert.ok(atomic.rejected&&atomic.saved&&atomic.undone);
  const nav=await run(`(()=>{
    teachingApply(teachingGallery.steps.findIndex(s=>s.id==='faraday'),false);
    const p=teachingPresentation.physical,orig={B:p.B,E:p.E,worldFaraday:p.worldFaraday};
    const select=document.getElementById('referenceJumpSelect');select.value='gauss';select.dispatchEvent(new Event('change'));
    document.getElementById('referenceFocus').click();const focused=p.gauss&&document.getElementById('physicalRefMaps').dataset.uxHidden==='true';
    const retained=Object.entries(orig).every(([k,v])=>p[k]===v);
    document.getElementById('referenceFocus').click();const all=!document.getElementById('physicalRefMaps').dataset.uxHidden;
    select.value='scalar';document.getElementById('referenceJumpOpen').click();const scalar=p.scalarKind==='B';
    const probe=p.probeU;document.getElementById('physicalRefScalar').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}));
    const keyboard=p.probeU===Math.max(-135,probe-15);
    teachingPresent(true);document.getElementById('teachingPresentLab').click();const hidden=document.body.classList.contains('teaching-lab-collapsed');
    document.getElementById('teachingPresentLab').click();const shown=!document.body.classList.contains('teaching-lab-collapsed');
    const drive=document.getElementById('referenceDriveQuick'),actualRF=sim.rfOn;drive.value='rf';drive.dispatchEvent(new Event('change'));document.querySelector('[data-reference-phase="180"]').click();const quick=p.phase===180&&p.mode==='rf'&&sim.rfOn===actualRF;
    document.getElementById('referenceDockLab').click();const docked=document.body.classList.contains('teaching-lab-docked')&&document.getElementById('viewport').getBoundingClientRect().left>=document.getElementById('teachingFieldInset').getBoundingClientRect().right;
    document.getElementById('teachingPresentLab').click();const fullWidth=!document.body.classList.contains('teaching-lab-docked');document.getElementById('teachingPresentLab').click();
    return {focused,retained,all,scalar,keyboard,hidden,shown,quick,docked,fullWidth};
  })()`);
  assert.ok(Object.values(nav).every(Boolean),JSON.stringify(nav));
  await run("teachingOpenInstrument('gauss',true);true");
  await shot('plasma-teaching-ux-lecture.png');
  await run("teachingPresent(false);teachingApply(0,false);document.getElementById('teachingBrowser').open=true;true");
  await shot('plasma-teaching-ux-editor.png');
  fs.writeFileSync('plasma-teaching-ux-browser.json',JSON.stringify({ux,atomic,nav},null,2)+'\n');
  console.log('PASS teaching UX: draft navigation, search, atomic save-all, undo/redo, instrument focus, keyboard probe and lecture lab visibility');
  await run("teachingSetMode('laboratory');true");
  // The exact application is still usable after repeated renderer restart in fallback.
  await run("document.getElementById('restartRenderer').click();document.getElementById('restartRenderer').click();true");
  await until(()=>run("document.getElementById('status').textContent.includes('Canvas mode')"));
  assert.ok(await run("gpuDiagnostics.some(d=>d.stage==='fallback')"));
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS integrated offline UI, actual project export/import, look controls, extinction, view switching and fallback restart');
}finally{
  ws?.close();child.kill('SIGTERM');await sleep(300);try{fs.rmSync(dir,{recursive:true,force:true});}catch{}
}
