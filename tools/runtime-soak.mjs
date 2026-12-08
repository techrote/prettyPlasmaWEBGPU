// Sustained actual-application exercise; retained samples are bounded by duration.
// Software WebGPU and Canvas are separate cases, never hardware/FPS evidence.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {launchBrowser} from './browser-session.mjs';

const original=path.resolve(process.argv[2]||fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url)));
const output=path.resolve(process.argv[3]||'plasma-runtime-soak.json');
const seconds=Number(process.env.SOAK_SECONDS||600),interval=Number(process.env.SOAK_INTERVAL||5);
const mode=process.env.SOAK_BACKEND||'canvas';
if(!Number.isFinite(seconds)||seconds<30||seconds>7200||!Number.isFinite(interval)||interval<1||interval>30)throw Error('Use 30–7200 soak seconds and 1–30 second samples');
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-soak-'));
const bytes=fs.readFileSync(original),file=path.join(temporary,'plasma-chamber-webgpu.html');fs.writeFileSync(file,bytes);
const evidence={schema:'prettyplasma.runtime-soak/1',status:'starting',startedAt:new Date().toISOString(),requestedSeconds:seconds,
  intervalSeconds:interval,htmlSHA256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,
  node:process.version,host:{platform:os.platform(),architecture:os.arch(),release:os.release()},backend:mode,
  scope:'Continuous production animation loop, actual DOM control events and periodic lifecycle actions on an immutable offline HTML copy. Descriptor payload estimates and sampled heap are not driver VRAM or physical GPU performance.',
  samples:[],actions:[],closedSessions:[],errors:[]};
evidence.harness=Object.fromEntries(['runtime-soak.mjs','browser-session.mjs'].map(name=>[name,createHash('sha256').update(fs.readFileSync(new URL(name,import.meta.url))).digest('hex')]));
evidence.closedReferencePolicy='Only device-free allocation ledgers retained';
const persist=()=>{fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(evidence,null,2)+'\n');};
let browser,start;
function hostMemory(){
  const result={freeBytes:os.freemem(),totalBytes:os.totalmem(),availableBytes:null,processes:null};
  if(process.platform==='linux'&&browser?.processId)try{
    const memory=fs.readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+)\s+kB$/m);
    if(memory)result.availableBytes=Number(memory[1])*1024;
    const rows=execFileSync('ps',['-eo','pid=,ppid=,rss=,comm='],{encoding:'utf8',timeout:2000}).trim().split('\n').map(line=>{
      const [pid,parent,rss,...name]=line.trim().split(/\s+/);return {pid:Number(pid),parent:Number(parent),residentBytes:Number(rss)*1024,name:name.join(' ')};
    });
    const owned=new Set([browser.processId]);let changed=true;
    while(changed){changed=false;for(const row of rows)if(owned.has(row.parent)&&!owned.has(row.pid)){owned.add(row.pid);changed=true;}}
    result.processes=rows.filter(row=>owned.has(row.pid)).map(row=>{
      let type='browser';try{const args=fs.readFileSync('/proc/'+row.pid+'/cmdline','utf8');type=args.match(/--type=([^\0 ]+)/)?.[1]||type;}catch{}
      return {...row,type};
    });
  }catch(error){result.error=error.message;}
  return result;
}
try{
  browser=await launchBrowser({file,mode,width:900,height:700,initScript:`document.addEventListener('DOMContentLoaded',()=>{
    const viewport=document.getElementById('viewport');viewport.style.width='640px';viewport.style.height='360px';
    sim.quality='low';sim.particleCount=1000;sim.fxEnabled=false;syncVisualUI();resizeView();
  },{once:true});`});
  evidence.browser=browser.version;
  await browser.call('Performance.enable');
  await browser.until(()=>browser.evaluate("document.readyState==='complete'&&typeof processClock!=='undefined'"));
  const gpuReady="!!gpu?.chamber?.kinetic&&gpuDiagnostics.some(row=>row.stage==='effects-first-submit'&&row.status==='pass')";
  if(mode==='swiftshader')await browser.until(()=>browser.evaluate(gpuReady),45000);
  else await browser.until(()=>browser.evaluate("statusEl.textContent.includes('Canvas mode')"));
  await browser.evaluate(`(()=>{
    window.__soakClosed=[];window.__soakEvents=[];
    if(!sim.rfOn)document.getElementById('toggleRF').click();
    document.getElementById('startProcess').click();
    return true;
  })()`);
  evidence.status='running';start=performance.now();let index=0,lastAction=-1;
  while(performance.now()-start<seconds*1000){
    const elapsed=(performance.now()-start)/1000,action=Math.floor(elapsed/15);
    if(action!==lastAction){
      lastAction=action;
      const event=await browser.evaluate(`(async()=>{
        const n=${action},phase=n%8,change=(id,value)=>{const e=document.getElementById(id);if(e.type==='checkbox')e.checked=value;else e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));};
        document.getElementById(phase===0||phase===4?'view2d':'view3d').click();
        change('renderQuality',phase===4||phase===5?'med':'low');
        change('particleCount',phase===4?4000:1000);
        if(phase===2||phase===3){change('globalPreset',phase===2?'Chamber spectrum':lookNames[1]);}
        change('fxEnabled',phase===2||phase===3||phase===7);
        if(phase===4)change('icpPower',800);
        if(phase===5)change('icpPower',1200);
        let lifecycle=null;
        if(phase===6&&gpu){
          const old=PlasmaProfile.session();gpuSession.abort();
          // Retain only the ledger: retaining Session would keep GPUDevice and
          // native implementation caches alive after the application's teardown.
          window.__soakClosed.push(old.ledger);
          lifecycle={kind:'abort-and-restart',before:old.ledger.snapshot()};
          await startGPU();
        }
        if(phase===7){document.getElementById('stopProcess').click();document.getElementById('startProcess').click();}
        return {cycle:n,phase,view:sim.dimension,quality:sim.quality,look:sim.fxPreset,fx:sim.fxEnabled,lifecycle};
      })()`);
      evidence.actions.push({elapsed,...event});
      if(event.lifecycle&&mode==='swiftshader')await browser.until(()=>browser.evaluate(gpuReady),45000);
      console.log('ACTION '+JSON.stringify({seconds:Math.round(elapsed),...event,lifecycle:event.lifecycle?.kind??null}));
    }
    const sample=await browser.evaluate(`(()=>{
      const state={};for(const name of ['ne','ni','Te','etchDepth','maskRemain','processTime','targetDepth','maskThickness','rfOn','running'])state[name]=sim[name];
      const c=gpu?.chamber,mode=PlasmaProfile.mode();
      return {status:statusEl.textContent,state,clock:processClock.snapshot(),resources:PlasmaProfile.resources(),pending:PlasmaProfile.pending(),mode,
        frame:sim.frame,chamberFrames:c?.frames??null,effectWarning:c?.effectWarning??null,effectErrors:c?.kinetic?{...c.kinetic.errors}:null,
        output:c?[c.outputWidth,c.outputHeight]:[fallbackCanvas.width,fallbackCanvas.height],
        bindingCacheEntries:c?.kinetic?.bindingCache?.size??null,
        closed:window.__soakClosed.map(ledger=>ledger.snapshot()),window:PlasmaProfile.flush()};
    })()`);
    const metrics=await browser.call('Performance.getMetrics');
    sample.heap=Object.fromEntries(metrics.metrics.filter(m=>['JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents','JSEventListeners'].includes(m.name)).map(m=>[m.name,m.value]));
    sample.hostMemory=hostMemory();
    evidence.samples.push({index:index++,elapsed:(performance.now()-start)/1000,...sample});
    evidence.closedSessions=sample.closed;evidence.errors=[...browser.errors];persist();
    for(const [key,value] of Object.entries(sample.state))if(typeof value==='number')assert.ok(Number.isFinite(value)&&value>=0,'finite nonnegative '+key);
    assert.ok(sample.state.etchDepth<=sample.state.targetDepth+1e-10);
    assert.ok(sample.state.maskRemain<=sample.state.maskThickness+1e-10);
    assert.ok(sample.state.processTime<=sample.clock.simulatedSeconds+1e-8);
    assert.equal(sample.clock.invalidTimestamps,0);
    assert.ok(sample.mode.ringSlots<=sample.mode.maxRingSlots);
    assert.ok(sample.bindingCacheEntries===null||sample.bindingCacheEntries<=128);
    assert.ok(sample.pending<=4,'bounded application queue');
    for(const row of sample.closed)assert.equal(row.trackedLiveCount,0,'closed renderer has no live tracked allocation');
    if(mode==='swiftshader'){
      assert.ok(sample.status.includes('WebGPU active'),'expected actual software WebGPU');
      assert.equal(sample.effectWarning,null);assert.ok(!sample.effectErrors||!Object.values(sample.effectErrors).some(Boolean),'no silently failed optical component');
      assert.equal(sample.resources?.unaccountedFormatCount,0);
    }
    assert.deepEqual(browser.errors,[]);
    await delay(Math.min(interval*1000,Math.max(0,seconds*1000-(performance.now()-start))));
  }
  evidence.status='pass';
}catch(error){evidence.status='failed';evidence.failure=error.stack;process.exitCode=1;console.error(error.stack);}
finally{
  evidence.elapsedSeconds=start?(performance.now()-start)/1000:0;evidence.finishedAt=new Date().toISOString();
  if(browser){evidence.errors=[...browser.errors];evidence.browserDiagnostics=browser.diagnostics();await browser.close();}
  persist();fs.rmSync(temporary,{recursive:true,force:true});
  console.log(evidence.status.toUpperCase()+' '+evidence.samples.length+' samples over '+evidence.elapsedSeconds.toFixed(1)+' seconds; '+output);
}
