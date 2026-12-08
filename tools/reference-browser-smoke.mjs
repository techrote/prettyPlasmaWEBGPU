// Actual offline DOM/Canvas probe-study witness. No GPU or hardware timing claim.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';

const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const protectedFiles=[file,new URL(import.meta.url),new URL('./diagnostic-paths.mjs',import.meta.url)];
const report=assertDiagnosticOutput(process.argv[2]||'plasma-probe-browser.json',protectedFiles);
const screenshot=assertDiagnosticOutput(report+'.png',protectedFiles);
const chrome=[process.env.CHROME_BIN,process.env.CHROMIUM_BIN,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean)
  .find(bin=>spawnSync(bin,['--version'],{encoding:'utf8',timeout:5000}).status===0);
if(!chrome){if(process.env.REQUIRE_BROWSER==='1')throw Error('No browser executable');console.log('SKIP probe browser witness: no Chromium');process.exit(0);}
fs.mkdirSync(path.dirname(report),{recursive:true});
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-probe-'));
const child=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+dir,
  '--window-size=1440,1000','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-gpu','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,timeout=15000){const end=Date.now()+timeout;while(Date.now()<end){const value=await fn();if(value)return value;await sleep(50);}throw Error('Timed out waiting for probe browser witness');}
let ws,id=0;const requests=new Map(),errors=[];
try{
  const active=await until(()=>{try{return fs.readFileSync(path.join(dir,'DevToolsActivePort'),'utf8');}catch{return null;}});
  const targets=await (await fetch('http://127.0.0.1:'+active.split('\n')[0]+'/json/list')).json();
  ws=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  ws.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    if(message.id){const pending=requests.get(message.id);if(pending){requests.delete(message.id);clearTimeout(pending.timer);message.error?pending.reject(Error(JSON.stringify(message.error))):pending.resolve(message.result);}}
    if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description??message.params.exceptionDetails.text);
  });
  function call(method,params={}){return new Promise((resolve,reject)=>{const n=++id,timer=setTimeout(()=>{requests.delete(n);reject(Error('CDP timeout '+method));},15000);requests.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}));});}
  async function run(expression){const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;}
  await call('Runtime.enable');await call('Page.enable');
  await call('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true});"});
  await call('Page.navigate',{url:pathToFileURL(file).href});
  await until(()=>run("document.readyState==='complete'&&document.getElementById('status')?.textContent.includes('Canvas mode')"));
  await run("(()=>{const el=document.getElementById('presentationMode');el.value='teaching';el.dispatchEvent(new Event('change'));teachingApply(teachingGallery.steps.findIndex(s=>s.id==='faraday'));return true;})()");
  assert.equal(await run('referenceConvergenceBuilds'),0,'no hidden numerical study');
  const before=await run('JSON.stringify(teachingPresentation.physical)');
  await run("document.getElementById('physicalRefConvergence').open=true;document.getElementById('physicalRefConvergenceRun').click();true");
  const first=await run("({builds:referenceConvergenceBuilds,rows:document.querySelectorAll('#physicalRefConvergenceRows tr').length,status:document.getElementById('physicalRefConvergenceStatus').textContent,ms:referenceConvergence.ms,study:referenceConvergence.study})");
  assert.equal(first.builds,1);assert.equal(first.rows,4);assert.ok(first.study.rows.every(row=>row.g));assert.ok(first.ms>=0);
  assert.equal(await run('JSON.stringify(teachingPresentation.physical)'),before,'study does not change the lesson');
  for(const phase of [0,90,180,270])await run(`(()=>{const el=document.querySelector('[data-phys=phase]');el.value='${phase}';el.dispatchEvent(new Event('input'));return true;})()`);
  await run("(()=>{const el=document.querySelector('[data-phys=scale]');el.value='2';el.dispatchEvent(new Event('change'));return true;})()");
  assert.equal(await run('referenceConvergenceBuilds'),1,'phase and scale reuse geometry');
  const exported=await run(`(async()=>{let blob,name;const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
    URL.createObjectURL=b=>{blob=b;return create.call(URL,b)};HTMLAnchorElement.prototype.click=function(){name=this.download};
    try{document.getElementById('physicalRefConvergenceExport').click();return {name,text:await blob.text()};}
    finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}})()`);
  assert.equal(exported.name,'plasma-probe-convergence.csv');
  const rows=exported.text.trim().split('\r\n');assert.equal(rows.length,5);
  for(const line of rows.slice(1)){const values=line.split(',');assert.equal(values.length,18);assert.equal(values[6],'0.002');assert.equal(values[9],'1');assert.ok(values.slice(10).map(Number).every(Number.isFinite));}
  await run("(()=>{const el=document.querySelector('[data-phys=probeU]');el.value=String(Number(el.value)+15);el.dispatchEvent(new Event('change'));return true;})()");
  assert.ok(await run("document.getElementById('physicalRefConvergenceExport').disabled&&document.getElementById('physicalRefConvergenceTable').classList.contains('hidden')"),'changed probe invalidates exported result');
  await run("document.getElementById('physicalRefConvergenceRun').click();true");
  assert.equal(await run('referenceConvergenceBuilds'),2);
  assert.equal(await run("document.getElementById('physicalRefConvergenceExport').disabled"),false);
  const nativePoint=await run('referenceConvergencePoint(teachingPresentation.physical)');
  assert.deepEqual(await run('referenceConvergence.study.point'),nativePoint,'computed selected world point');
  // Exclusion through the actual section and probe controls, preserving empty CSV values.
  const excluded=await run("(()=>{const p={...teachingPresentation.physical,plane:'vertical',angle:0,offset:0};const q=referenceSamples(p).samples.find(s=>!s.g);return q?{u:q.u,v:q.v}:null;})()");
  assert.ok(excluded,'fixture contains a conductor-near grid point');
  await run(`(()=>{for(const [key,value] of [['plane','vertical'],['angle',0],['offset',0],['probeU',${excluded.u}],['probeV',${excluded.v}]]){const el=document.querySelector('[data-phys='+key+']');el.value=String(value);el.dispatchEvent(new Event('change'));}document.getElementById('physicalRefConvergenceRun').click();return true;})()`);
  const exclusion=await run("({rows:referenceConvergence.study.rows.map(row=>row.g===null),text:document.getElementById('physicalRefConvergenceReadout').textContent,csv:referenceConvergenceCSV(referenceConvergence.study,teachingPresentation.physical.scale*.001)})");
  assert.ok(exclusion.rows.every(Boolean));assert.match(exclusion.text,/conductor-excluded comparison/);
  for(const row of exclusion.csv.trimEnd().split('\r\n').slice(1)){const values=row.split(',');assert.equal(values[9],'0');assert.ok(values.slice(10).every(x=>x===''));}
  // Import tolerance must produce canonical control-grid values before a model
  // sees them, including nearly-zero rates and nearly-on-grid probe coordinates.
  await run(`(()=>{const gallery=seedTeachingGallery();gallery.title='Numerical roundoff import witness';
    for(const step of gallery.steps){for(const key of Object.keys(PHYSICAL_NUMBERS))step.physical[key]+=1e-10;
      for(const key of ['rate','collision','slabTheta','energySeed'])step.physical[key]=-1e-10;}
    const data=new DataTransfer();data.items.add(new File([JSON.stringify(gallery)],'roundoff-gallery.json',{type:'application/json'}));
    const input=document.getElementById('teachingFile');input.files=data.files;input.dispatchEvent(new Event('change'));return true;})()`);
  await until(()=>run("teachingGallery.title==='Numerical roundoff import witness'"));
  const imported=await run(`(()=>{const ids=['faraday','population-balance','diffusion','electron'];
    for(const id of ids)teachingApply(teachingGallery.steps.findIndex(step=>step.id===id));
    teachingApply(teachingGallery.steps.findIndex(step=>step.id==='faraday'));
    return {steps:teachingGallery.steps.length,ids,canonical:teachingGallery.steps.every(step=>['rate','collision','slabTheta','energySeed'].every(key=>step.physical[key]===0)),
      selected:teachingPresentation.physical.probeU,probe:document.getElementById('physicalRefProbe').textContent};})()`);
  assert.equal(imported.steps,22);assert.ok(imported.canonical);assert.equal(imported.selected,30);assert.doesNotMatch(imported.probe,/Excluded conductor-near point/);
  // Return to a valid study and inspect the real table at a narrow teaching width.
  await run("(()=>{const el=document.querySelector('[data-phys=probeU]');el.value='0';el.dispatchEvent(new Event('change'));document.getElementById('physicalRefConvergenceRun').click();document.getElementById('physicalRefConvergence').scrollIntoView({block:'center'});return true;})()");
  const layout=await run("(()=>{const e=document.getElementById('physicalRefConvergence'),r=e.getBoundingClientRect();return {width:r.width,height:r.height,overflow:e.scrollWidth>e.clientWidth+1,tableRows:document.querySelectorAll('#physicalRefConvergenceRows tr').length};})()");
  assert.equal(layout.overflow,false,'probe table fits its teaching panel');assert.equal(layout.tableRows,4);
  const shot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(screenshot,Buffer.from(shot.data,'base64'));
  assert.deepEqual(errors,[]);
  const result={sourceSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),browser:await run('navigator.userAgent'),mode:'forced Canvas fallback',first,exportRows:rows.length-1,excludedRows:exclusion.rows.length,imported,layout,errors};
  fs.writeFileSync(report,JSON.stringify(result,null,2)+'\n');
  console.log('PASS offline probe study, phase/scale cache, stale guard, dimensional CSV, exclusion and table layout; report '+report);
}finally{
  if(ws)ws.close();child.kill();await sleep(200);fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100});
}
