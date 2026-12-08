// Optional exhaustive allocation-failure audit of the actual standalone host.
// Strict descriptors and commands only: no native allocation, WGSL or VRAM claim.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {host} from '../tests/helpers/gpu-host.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';

const available=['base','effects','frame','resize','quality','capture','reference'];
const args=process.argv.slice(2),flags=args.filter(a=>a.startsWith('--')),files=args.filter(a=>!a.startsWith('--'));
if(flags.includes('--help')){
  console.log('Usage: node tools/renderer-allocation-audit.mjs INPUT.html OUTPUT.json [--stages='+available.join(',')+']');
  console.log('The input is read once and held unchanged in memory. This is a descriptor mock, not a native GPU test.');
  process.exit(0);
}
assert.equal(files.length,2,'Provide explicit input HTML and output JSON paths; use --help for usage');
assert.ok(flags.length<=1&&flags.every(a=>a.startsWith('--stages=')),'Unknown or repeated option');
const stages=flags.length?flags[0].slice('--stages='.length).split(','):available;
assert.ok(stages.length&&new Set(stages).size===stages.length&&stages.every(s=>available.includes(s)),'Invalid or repeated stage');
const input=path.resolve(files[0]);
const helperURLs=['../tests/helpers/gpu-host.mjs','../tests/helpers/gpu-device.mjs','./diagnostic-output.mjs','./diagnostic-paths.mjs'].map(name=>new URL(name,import.meta.url));
const output=assertDiagnosticOutput(files[1],[input,new URL(import.meta.url),...helperURLs,new URL('../plasma-chamber-webgpu.html',import.meta.url)]);
const bytes=fs.readFileSync(input),sourceHTML=bytes.toString('utf8');
const sha=data=>createHash('sha256').update(data).digest('hex');
const identity=url=>{const file=fileURLToPath(url),data=fs.readFileSync(file);return {path:file,bytes:data.length,sha256:sha(data)};};
const report={schema:'prettyplasma.allocation-fault-audit/2',status:'running',pass:false,
  scope:'Actual standalone source with strict descriptor/command mocks. No browser, native allocation, WGSL execution, presentation or VRAM measurement.',
  input:{path:input,bytes:bytes.length,sha256:sha(bytes),policy:'Read once before all cases; the same immutable string is passed to every fresh host'},
  harness:identity(new URL(import.meta.url)),helpers:helperURLs.map(identity),
  runtime:{node:process.version,platform:process.platform,architecture:process.arch},
  startedAt:new Date().toISOString(),selectedStages:stages,stages:[],failures:[]};

function referenceSetup(h){
  // The strict host evaluates scene/model declarations, while this application
  // section owns the actual geometry caches called by the reference renderer.
  const begin=sourceHTML.indexOf('// plasma-reference-ui:start'),end=sourceHTML.indexOf('// plasma-reference-ui:end');
  assert.ok(begin>=0&&end>begin,'Missing actual reference UI source boundaries');
  vm.runInContext(sourceHTML.slice(begin,end),h.ctx);
  vm.runInContext(`teachingPresentation={layers:teachingMask(TEACHING_KEYS),orbit:sim.orbit.slice(),look:'inherit',physical:physicalReferenceDefault('rf-cycle')};
    teachingPresentation.physical.phase=45;`,h.ctx);
}

async function exercise(stage,index){
  const h=await host({initialize:false,sourceHTML}),allocations=[],writes=[];
  let injected=false,operationError=null,operationResult,cleanup;
  try{
    h.p.setMode(false,false);await h.drain();
    if(stage!=='base')await h.c.init({aborted:false});
    if(!['base','effects'].includes(stage)){await h.c.initEffects({aborted:false});h.c.refreshStack();}
    if(['resize','quality','capture','reference'].includes(stage)){await h.draw();h.compareLedger();}
    if(stage==='resize')h.ctx.viewport.clientWidth=1280;
    if(stage==='quality')h.sim.quality='high';
    if(stage==='reference')referenceSetup(h);
    const before=new Set(h.live),write=h.device.queue.writeBuffer;
    h.device.queue.writeBuffer=(buffer,offset,data,...rest)=>{
      // Current host uploads whole typed arrays. Reject a future unmodelled
      // overload rather than silently interpreting offset/size units wrongly.
      assert.equal(rest.length,0,'Audit needs explicit support for partial writeBuffer overloads');
      assert.ok(!buffer.destroyed,'writeBuffer targets a destroyed buffer');
      assert.ok(Number.isInteger(offset)&&offset>=0&&offset%4===0,'Aligned writeBuffer offset');
      assert.ok(Number.isInteger(data.byteLength)&&data.byteLength%4===0,'Aligned upload byte length');
      assert.ok(offset+data.byteLength<=buffer.desc.size,'Upload exceeds '+buffer.desc.label);
      if(ArrayBuffer.isView(data)&&data.BYTES_PER_ELEMENT===4)for(const value of data)assert.ok(Number.isFinite(value),'Nonfinite upload value');
      writes.push({label:buffer.desc.label,bytes:data.byteLength,capacity:buffer.desc.size});
      return write(buffer,offset,data);
    };
    h.fault.allocate=(desc,type)=>{
      allocations.push({label:desc.label??null,type});
      if(allocations.length-1===index){injected=true;return true;}
      return false;
    };
    try{
      if(stage==='base')await h.c.init({aborted:false});
      else if(stage==='effects')await h.c.initEffects({aborted:false});
      else if(stage==='capture')await h.c.draw(0,'capture',true);
      else await h.draw();
    }catch(error){operationError=error.message;}
    if(index>=0){
      assert.ok(injected,stage+' did not inject allocation '+index);
      assert.match(operationError??'',/Injected allocation failure/,'Injected allocation failure must reach the caller');
    }else assert.equal(operationError,null,stage+' baseline failed');
    if(stage==='effects'&&injected)assert.deepEqual(h.live,before,'Partial effects must preserve exactly the original base allocation set');
    if(stage==='reference'&&index<0){
      const initial={world:structuredClone(h.c.worldReferenceStats),scalar:structuredClone(h.c.scalarSectionStats)};
      assert.ok(initial.world.B>0&&initial.world.E>0&&initial.world.section>0&&initial.world.probe>0,'Actual reference geometry is active');
      assert.ok(initial.scalar.active&&initial.scalar.vertices>0,'Actual scalar sample geometry is active');
      const count=allocations.length,resources=new Set(h.live);
      const transitions=[{phase:90},{scalarKind:'E'},{phase:135},{scalarKind:'heat'},
        {phase:270,scalarScale:'fixed',scalarLog:true},{plane:'horizontal',offset:25},
        {worldFields:false},{worldFields:true,mode:'off'},{mode:'rf',phase:45,scalarKind:'B'}];
      for(const change of transitions){
        h.ctx.auditChange=change;vm.runInContext('Object.assign(teachingPresentation.physical,auditChange)',h.ctx);
        await h.draw();h.compareLedger();
        assert.equal(allocations.length,count,'Reference transitions allocate no additional fixed geometry buffers');
        assert.deepEqual(h.live,resources,'Reference transitions preserve the exact live allocation set');
      }
      delete h.ctx.auditChange;
      operationResult={initial,transitionCount:transitions.length,final:{world:structuredClone(h.c.worldReferenceStats),scalar:structuredClone(h.c.scalarSectionStats)}};
    }
  }finally{
    // Always dismantle the fixture before serializing a result, including an
    // assertion failure or a later report write failure such as ENOSPC.
    h.p.cancel();h.c.dispose();await h.drain();h.compareLedger();
    assert.equal(h.live.size,0,stage+' leaked native-mock resources');
    assert.equal(h.c.ownedResources.size,0,stage+' leaked owner entries');
    const ledger=h.p.resources();
    assert.equal(ledger.totalBytes,0);assert.equal(ledger.created,ledger.explicitlyDestroyed);
    h.c.dispose();h.compareLedger();assert.equal(h.live.size,0,'Second disposal must be harmless');
    cleanup={created:ledger.created,explicitlyDestroyed:ledger.explicitlyDestroyed,trackedLiveCount:ledger.trackedLiveCount,totalBytes:ledger.totalBytes};
  }
  const uploadSummary=[...new Set(writes.map(w=>w.label))].map(label=>{
    const rows=writes.filter(w=>w.label===label);return {label,writes:rows.length,maxBytes:Math.max(...rows.map(w=>w.bytes)),capacity:rows[0].capacity};
  });
  return {allocations,error:operationError,injected,cleanup,uploadSummary,...(operationResult?{reference:operationResult}:{})};
}

try{
  for(const stage of stages){
    const row={stage,status:'running',allocationSites:0,sites:[],cases:[]};report.stages.push(row);
    try{
      const baseline=await exercise(stage,-1);
      row.allocationSites=baseline.allocations.length;row.sites=baseline.allocations;row.baseline=baseline;
      for(let index=0;index<baseline.allocations.length;index++){
        try{
          const result=await exercise(stage,index);
          row.cases.push({index,label:baseline.allocations[index].label,injected:result.injected,error:result.error,cleanup:result.cleanup});
        }catch(error){report.failures.push({stage,index,label:baseline.allocations[index].label,error:error.stack});}
      }
      row.status=report.failures.some(f=>f.stage===stage)?'failed':'complete';
    }catch(error){row.status='failed';report.failures.push({stage,index:'baseline',error:error.stack});}
    writeDiagnosticJSON(output,report);
    console.log(stage+': '+row.allocationSites+' allocation sites, '+row.cases.length+' injected cases passed; '+row.status);
  }
  report.pass=report.failures.length===0;report.status=report.pass?'complete':'failed';
}catch(error){report.status='failed';report.failures.push({stage:'report',error:error.stack});}
finally{
  report.finishedAt=new Date().toISOString();
  report.injectedCases=report.stages.reduce((n,s)=>n+s.cases.length,0);
  writeDiagnosticJSON(output,report);
}
console.log(JSON.stringify({pass:report.pass,status:report.status,injectedCases:report.injectedCases,failures:report.failures.length,inputSHA256:report.input.sha256,output}));
if(!report.pass)process.exitCode=1;
