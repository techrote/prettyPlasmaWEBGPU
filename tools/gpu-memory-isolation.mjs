// Bounded native-memory diagnostic, not an application benchmark or VRAM meter.
// Each case gets a fresh browser and the same immutable application bytes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser-session.mjs';

const input=path.resolve(process.argv[2]||fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url)));
const output=path.resolve(process.argv[3]||'plasma-gpu-memory-isolation.json');
const seconds=Number(process.env.MEMORY_SECONDS||20),interval=Number(process.env.MEMORY_INTERVAL||2);
const cases=(process.env.MEMORY_CASES||'full,no-webgpu,no-canvas').split(',');
if(!Number.isFinite(seconds)||seconds<5||seconds>60||!Number.isFinite(interval)||interval<1||interval>5||cases.some(name=>!['full','no-webgpu','no-canvas'].includes(name))||cases.length>3)throw Error('Use bounded 5–60 seconds, 1–5 second samples and full/no-webgpu/no-canvas cases');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),bytes=fs.readFileSync(input);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-memory-isolation-')),file=path.join(temp,'plasma-chamber-webgpu.html');fs.writeFileSync(file,bytes);
const report={schema:'prettyplasma.gpu-memory-isolation/1',startedAt:new Date().toISOString(),htmlSHA256:hash(bytes),bytes:bytes.length,
  harnessSHA256:hash(fs.readFileSync(fileURLToPath(import.meta.url))),driverSHA256:hash(fs.readFileSync(new URL('browser-session.mjs',import.meta.url))),
  seconds,interval,scope:'Serial fresh software-WebGPU browsers; controlled suppression of either 2D draw path; process RSS is not driver VRAM. Forced GC occurs only after the measured interval and after both draw paths stop.',
  controls:{viewportCSS:[640,360],quality:'low',particles:1000,dimension:'2d',rfOn:true,fxEnabled:false,threeDInitialization:false},cases:[]};
const persist=()=>{fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');};
function memory(pid){
  const info={freeBytes:os.freemem(),totalBytes:os.totalmem(),processes:null};
  if(process.platform!=='linux')return info;
  try{
    const meminfo=fs.readFileSync('/proc/meminfo','utf8');info.availableBytes=Number(meminfo.match(/^MemAvailable:\s+(\d+)/m)?.[1])*1024;
    const rows=execFileSync('ps',['-eo','pid=,ppid=,rss=,comm='],{encoding:'utf8',timeout:2000}).trim().split('\n').map(line=>{
      const [pid,parent,rss,...name]=line.trim().split(/\s+/);return {pid:Number(pid),parent:Number(parent),residentBytes:Number(rss)*1024,name:name.join(' ')};
    });
    const owned=new Set([pid]);let changed=true;
    while(changed){changed=false;for(const row of rows)if(owned.has(row.parent)&&!owned.has(row.pid)){owned.add(row.pid);changed=true;}}
    info.processes=rows.filter(row=>owned.has(row.pid)).map(row=>{let type='browser';try{type=fs.readFileSync('/proc/'+row.pid+'/cmdline','utf8').match(/--type=([^\0 ]+)/)?.[1]||type;}catch{}return {...row,type};});
  }catch(error){info.error=error.message;}
  return info;
}
try{
  for(const name of cases){
    let browser;const result={name,status:'starting',startedAt:new Date().toISOString(),samples:[]};report.cases.push(result);persist();
    try{
      browser=await launchBrowser({file,mode:'swiftshader',width:900,height:700,initScript:`document.addEventListener('DOMContentLoaded',()=>{
        viewport.style.width='640px';viewport.style.height='360px';sim.dimension='2d';sim.quality='low';sim.particleCount=1000;sim.fxEnabled=false;
        syncVisualUI();resizeView();showRenderer();
      },{once:true});`});
      result.browser=browser.version;result.stage='document and 2D startup';await browser.call('Performance.enable');
      await browser.until(()=>browser.evaluate("document.readyState==='complete'&&typeof gpu!=='undefined'&&!!gpu?.renderer&&sim.dimension==='2d'&&gpuDiagnostics.some(row=>row.stage==='2d-first-submit'&&row.status==='pass')"),30000);
      result.stage='controlled input';result.initial=await browser.evaluate(`(()=>{
        if(gpu.chamber||gpu.pendingChamber||gpu.started3D)throw Error('Isolation case unexpectedly initialized3D');
        if(${JSON.stringify(name)}==='no-canvas')drawChamber=()=>{};
        if(${JSON.stringify(name)}==='no-webgpu')gpu.renderer.draw=()=>{};
        if(!sim.rfOn)document.getElementById('toggleRF').click();document.getElementById('startProcess').click();
        return {frame:sim.frame,status:statusEl.textContent,canvas:[canvas.width,canvas.height],adapter:gpuDiagnostics.find(row=>row.stage==='browser-adapter'&&row.status==='pass')?.message};
      })()`);
      const take=async()=>{
        const state=await browser.evaluate(`({frame:sim.frame,status:statusEl.textContent,resources:PlasmaProfile.resources(),pending:PlasmaProfile.pending(),
          dimension:sim.dimension,canvas:[canvas.width,canvas.height],effectWarning:gpu?.chamber?.effectWarning??null,hasChamber:!!gpu?.chamber})`);
        const metrics=await browser.call('Performance.getMetrics');state.heap=Object.fromEntries(metrics.metrics.filter(m=>['JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents','JSEventListeners'].includes(m.name)).map(m=>[m.name,m.value]));
        state.memory=memory(browser.processId);return state;
      };
      result.status='running';result.stage='sampling';const start=performance.now();
      while(performance.now()-start<seconds*1000){
        const sample={elapsed:(performance.now()-start)/1000,...await take()};result.samples.push(sample);persist();
        const rss=sample.memory.processes?.find(row=>row.type==='gpu-process')?.residentBytes??0;
        console.log(name+' '+sample.elapsed.toFixed(1)+'s GPU RSS '+(rss/1048576).toFixed(1)+'MiB, JS '+(sample.heap.JSHeapUsedSize/1048576).toFixed(2)+'MiB, frames '+(sample.frame-result.initial.frame));
        if(!sample.status.includes('WebGPU active'))throw Error('WebGPU was lost during isolation');
        if(rss>800*1048576){result.status='stopped-at-memory-budget';break;}
        await delay(Math.min(interval*1000,Math.max(0,seconds*1000-(performance.now()-start))));
      }
      result.last=await take();result.stage='stopped draw paths and forced GC';
      await browser.evaluate('(async()=>{drawChamber=()=>{};gpu.renderer.draw=()=>{};await gpu.renderer.device.queue.onSubmittedWorkDone();})()');
      await browser.call('HeapProfiler.collectGarbage');await delay(500);result.afterForcedGC=await take();
      result.stage='teardown';result.closed=await browser.evaluate('(()=>{const ledger=PlasmaProfile.session().ledger;gpuSession.abort();return ledger.snapshot();})()');
      if(result.closed.trackedLiveCount!==0)throw Error('Isolation teardown retained a tracked allocation');
      if(result.status==='running')result.status='complete';result.exceptions=[...browser.errors];
      if(result.exceptions.length)throw Error('Uncaught browser exception');
    }catch(error){result.status='failed';result.error=error.stack;process.exitCode=1;}
    finally{result.finishedAt=new Date().toISOString();if(browser){result.exceptions=[...browser.errors];result.diagnostics=browser.diagnostics();await browser.close();}persist();}
    await delay(500);
  }
}finally{report.finishedAt=new Date().toISOString();persist();fs.rmSync(temp,{recursive:true,force:true});}
