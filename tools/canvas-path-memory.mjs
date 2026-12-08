// Independent, bounded native browser reproduction of Canvas-path RSS growth.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {launchBrowser} from './browser-session.mjs';
import {sampleProcessMemory} from './process-memory.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';
const fixture=fileURLToPath(new URL('../tests/fixtures/canvas-path-memory.html',import.meta.url));
const protectedFiles=[fixture,new URL(import.meta.url),...['browser-session.mjs','process-memory.mjs','diagnostic-output.mjs','diagnostic-paths.mjs'].map(name=>new URL(name,import.meta.url))];
const output=assertDiagnosticOutput(process.argv[2]||'canvas-path-memory.json',protectedFiles),pattern=process.env.MEMORY_PATTERN||'curves';
const seconds=Number(process.env.MEMORY_SECONDS||20),overlaySetting=process.env.MEMORY_OVERLAY||'on',readSetting=process.env.MEMORY_READ_FREQUENTLY||'off';
const overlay=overlaySetting==='on',readFrequently=readSetting==='on';
if(!['on','off'].includes(overlaySetting)||!['on','off'].includes(readSetting)||!['curves','solid'].includes(pattern)||!Number.isFinite(seconds)||seconds<5||seconds>60)throw Error('Use curves/solid pattern, on/off context/overlay options and 5–60 seconds');
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const report={schema:'prettyplasma.independent-canvas-memory/1',startedAt:new Date().toISOString(),status:'starting',seconds,
  scope:'Standard Canvas polyline strokes or solid fill plus a single WebGPU clear pass; no chamber/model/profiling/vendor code. Process RSS is not driver VRAM.',
  fixtureSHA256:hash(fixture),harnessSHA256:hash(fileURLToPath(import.meta.url)),driverSHA256:hash(new URL('browser-session.mjs',import.meta.url)),samplerSHA256:hash(new URL('process-memory.mjs',import.meta.url)),outputWriterSHA256:hash(new URL('diagnostic-output.mjs',import.meta.url)),samples:[]};
const persist=()=>writeDiagnosticJSON(output,report);
let browser;
try{
  browser=await launchBrowser({file:fixture,mode:'swiftshader',width:640,height:480});report.browser=browser.version;
  await browser.call('Performance.enable');await browser.until(()=>browser.evaluate("document.readyState==='complete'&&typeof CanvasMemoryFixture==='object'"));
  report.configuration=await browser.evaluate('CanvasMemoryFixture.start('+JSON.stringify({pattern,overlay,readFrequently})+')');
  const take=async()=>{
    const sample=await browser.evaluate('CanvasMemoryFixture.snapshot()'),metrics=await browser.call('Performance.getMetrics');
    sample.heap=Object.fromEntries(metrics.metrics.filter(row=>['JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents'].includes(row.name)).map(row=>[row.name,row.value]));
    sample.memory=sampleProcessMemory(browser.processId,[os.tmpdir(),path.dirname(output)]);return sample;
  };
  report.status='running';const start=performance.now();
  while(performance.now()-start<seconds*1000){
    const sample={elapsed:(performance.now()-start)/1000,...await take()};report.samples.push(sample);persist();
    const rss=sample.memory.processes?.find(row=>row.type==='gpu-process')?.residentBytes??0;
    console.log(pattern+' '+sample.elapsed.toFixed(1)+'s GPU RSS '+(rss/1048576).toFixed(1)+'MiB, callbacks '+sample.frames);
    if(sample.errors.length)throw Error(sample.errors.join('\n'));
    if(rss>800*1048576){report.status='stopped-at-memory-budget';break;}
    await delay(Math.min(2000,Math.max(0,seconds*1000-(performance.now()-start))));
  }
  report.last=await take();report.elapsedSeconds=(performance.now()-start)/1000;
  await browser.evaluate('CanvasMemoryFixture.stop()');await browser.call('HeapProfiler.collectGarbage');await delay(500);report.afterForcedGC=await take();
  await browser.evaluate('CanvasMemoryFixture.dispose()');report.exceptions=[...browser.errors];
  if(report.exceptions.length)throw Error('Uncaught browser exception');
  if(report.status==='running')report.status='complete';
}catch(error){report.status='failed';report.error=error.stack;process.exitCode=1;}
finally{report.finishedAt=new Date().toISOString();if(browser){report.exceptions=[...browser.errors];report.diagnostics=browser.diagnostics();await browser.close();}persist();}
