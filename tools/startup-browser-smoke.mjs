// Actual Canvas/process responsiveness and native 2D recovery with an injected
// delayed/never-settling adapter promise. The delay is not a native timing claim.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser-session.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';
const input=path.resolve(process.argv[2]||fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url)));
const protectedFiles=[input,new URL(import.meta.url),...['browser-session.mjs','diagnostic-output.mjs','diagnostic-paths.mjs'].map(name=>new URL(name,import.meta.url))];
const output=assertDiagnosticOutput(process.argv[3]||'plasma-startup-browser.json',protectedFiles),bytes=fs.readFileSync(input);
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-startup-')),file=path.join(temporary,'plasma-chamber-webgpu.html');fs.writeFileSync(file,bytes);
const hash=value=>createHash('sha256').update(value).digest('hex');
const report={schema:'prettyplasma.gpu-startup-browser/1',startedAt:new Date().toISOString(),htmlSHA256:hash(bytes),
  harnessSHA256:hash(fs.readFileSync(fileURLToPath(import.meta.url))),driverSHA256:hash(fs.readFileSync(new URL('browser-session.mjs',import.meta.url))),
  scope:'Native Chromium/SwiftShader with a six-second injected adapter invocation delay or deliberately never-settling adapter promise. Actual main callbacks, Canvas preview and process controls continue. This is not an adapter speed or physical GPU performance claim.',cases:[]};
const persist=()=>writeDiagnosticJSON(output,report);
try{
  for(const name of ['delayed','never']){
    let browser;const result={name,pass:false,stage:'launch'};report.cases.push(result);persist();
    try{
      browser=await launchBrowser({file,mode:'swiftshader',width:900,height:700,initScript:`(()=>{
        const original=navigator.gpu.requestAdapter.bind(navigator.gpu);
        const schedule=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=()=>0;
        window.__startupFixture={requestStarted:null,settled:false,completedMs:null};
        navigator.gpu.requestAdapter=function(...args){
          __startupFixture.requestStarted=performance.now();
          return ${JSON.stringify(name)}==='never'?new Promise(()=>{}):new Promise(resolve=>setTimeout(resolve,6000)).then(()=>original(...args));
        };
        document.addEventListener('DOMContentLoaded',()=>{
          viewport.style.width='640px';viewport.style.height='360px';sim.dimension='2d';sim.quality='low';sim.particleCount=1000;sim.fxEnabled=false;
          syncVisualUI();resizeView();showRenderer();
          // Schedule the actual loop exactly once, then observe the actual call.
          // Replacing startGPU after an already-queued setTimeout could miss it.
          window.requestAnimationFrame=schedule;schedule(timestamp=>{
            renderLoop(timestamp);const began=performance.now();
            startGPU().finally(()=>{__startupFixture.settled=true;__startupFixture.completedMs=performance.now()-began;});
          });
        },{once:true});
      })()`});
      result.browser=browser.version;result.stage='initial Canvas interaction';
      await browser.until(()=>browser.evaluate("document.readyState==='complete'&&window.__startupFixture?.requestStarted!==null"));
      result.initial=await browser.evaluate(`(()=>{
        document.getElementById('toggleRF').click();document.getElementById('startProcess').click();
        return {frame:sim.frame,time:sim.processTime,status:statusEl.textContent};
      })()`);
      result.stage='five-second notice';
      await browser.until(()=>browser.evaluate("statusEl.textContent.includes('WebGPU is still starting')"),10000);
      result.waiting=await browser.evaluate(`({frame:sim.frame,time:sim.processTime,status:statusEl.textContent,
        fallbackVisible:!fallbackCanvas.classList.contains('hidden'),gpuReady:!!gpu,sessionAborted:gpuSession.signal.aborted,
        fixture:{...__startupFixture},diagnostics:gpuDiagnostics.map(row=>({...row}))})`);
      assert.ok(result.waiting.frame>result.initial.frame);assert.ok(result.waiting.time>result.initial.time);
      assert.ok(result.waiting.fallbackVisible);assert.equal(result.waiting.gpuReady,false);assert.equal(result.waiting.sessionAborted,false);assert.equal(result.waiting.fixture.settled,false);
      result.stage='terminal startup outcome';
      await browser.until(()=>browser.evaluate('__startupFixture.settled'),17000);
      result.terminal=await browser.evaluate(`({frame:sim.frame,time:sim.processTime,status:statusEl.textContent,
        fallbackVisible:!fallbackCanvas.classList.contains('hidden'),gpuReady:!!gpu?.renderer,sessionAborted:gpuSession.signal.aborted,
        fixture:{...__startupFixture},diagnostics:gpuDiagnostics.map(row=>({...row})),resources:PlasmaProfile.resources()})`);
      assert.ok(result.terminal.frame>result.waiting.frame);assert.ok(result.terminal.time>result.waiting.time);assert.ok(result.terminal.fallbackVisible);
      if(name==='delayed'){
        assert.ok(result.terminal.gpuReady);assert.equal(result.terminal.sessionAborted,false);
        assert.ok(result.terminal.fixture.completedMs>=6000&&result.terminal.fixture.completedMs<15000);
        assert.ok(result.terminal.diagnostics.some(row=>row.stage==='2d-first-submit'&&row.status==='pass'));
      }else{
        assert.equal(result.terminal.gpuReady,false);assert.equal(result.terminal.sessionAborted,true);
        assert.match(result.terminal.status,/Canvas mode.*startup timed out/);assert.equal(result.terminal.resources,null);
        const deadline=result.terminal.diagnostics.find(row=>row.stage==='startup-deadline');assert.equal(JSON.parse(deadline.message).stage,'browser-adapter');
      }
      assert.deepEqual(browser.errors,[]);result.pass=true;
      console.log('PASS '+name+' adapter: Canvas and process continued, caller settled after '+result.terminal.fixture.completedMs.toFixed(1)+'ms');
    }catch(error){result.error=error.stack;process.exitCode=1;
      if(browser)try{result.failureState=await browser.evaluate("({fixture:window.__startupFixture??null,status:typeof statusEl==='undefined'?null:statusEl.textContent,gpuReady:typeof gpu!=='undefined'&&!!gpu?.renderer,diagnostics:typeof gpuDiagnostics==='undefined'?null:gpuDiagnostics})");}catch(snapshotError){result.snapshotError=snapshotError.message;}}
    finally{
      if(browser){
        try{result.closed=await browser.evaluate('(()=>{const ledger=PlasmaProfile.session()?.ledger;gpuSession?.abort();return ledger?.snapshot()??null;})()');
          if(result.closed)assert.equal(result.closed.trackedLiveCount,0);}
        catch(error){result.teardownError=error.message;result.pass=false;process.exitCode=1;}
        result.exceptions=[...browser.errors];result.diagnostics=browser.diagnostics();await browser.close();
      }
      persist();
    }
  }
}finally{report.finishedAt=new Date().toISOString();try{persist();}finally{fs.rmSync(temporary,{recursive:true,force:true});}}
