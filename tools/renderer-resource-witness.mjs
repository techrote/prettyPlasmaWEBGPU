// Reproducible actual-host descriptor witness. No browser, WGSL or GPU timing.
// Pass one or more standalone HTML files; stdout is the complete JSON record.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {host} from '../tests/helpers/gpu-host.mjs';
const files=process.argv.slice(2);
if(!files.length)files.push(fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url)));
const results=[];
for(const file of files){
  const sourceHTML=fs.readFileSync(file,'utf8'),sha256=createHash('sha256').update(sourceHTML).digest('hex');
  const failed=await host({effects:false,sourceHTML});failed.p.setMode(false,false);
  const before=failed.p.resources();failed.fault.allocate=d=>d.label==='neutral kinetic white';let error=null;
  try{await failed.c.initEffects({aborted:false});}catch(e){error=e.message;}
  const after=failed.p.resources();
  const failure={label:'neutral kinetic white',error,before:{resources:before.trackedLiveCount,bytes:before.totalBytes},after:{resources:after.trackedLiveCount,bytes:after.totalBytes},retainedExtraResources:after.trackedLiveCount-before.trackedLiveCount,retainedExtraBytes:after.totalBytes-before.totalBytes};
  failed.c.dispose?.();
  const h=await host({sourceHTML,recordBindings:true});h.p.setMode(false,false);
  for(let i=0;i<8;i++)await h.draw();
  const start={...h.metrics},first=h.commands.length;
  for(let i=0;i<16;i++)await h.draw();
  const counts=Object.fromEntries(Object.entries(h.metrics).map(([key,value])=>[key,value-start[key]]));
  const commandSHA256=createHash('sha256').update(JSON.stringify(h.commands.slice(first))).digest('hex');
  const steady={warmupFrames:8,measuredFrames:16,totalOperations:counts,perFrame:Object.fromEntries(Object.entries(counts).map(([key,value])=>[key,value/16])),resources:h.p.resources(),bindings:h.c.kinetic.metrics().bindings??null,commandSHA256};
  h.c.dispose?.();results.push({file:path.basename(file),sourceSHA256:sha256,failure,steady});
}
console.log(JSON.stringify({schema:'plasma.renderer-resource-witness/1',method:'actual embedded host against strict descriptor/command mock; synthetic completion; no shader execution, driver VRAM or physical performance',environment:{node:process.version,platform:process.platform,arch:process.arch},configuration:{viewport:[960,600],devicePixelRatio:1,rfOn:true,ne:1e10,quality:'med',dt:1/60},results},null,2));
