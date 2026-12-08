import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

// Exercise the actual runner's finalizer with injected browser events. The fake
// clock skips sampling; this is not application or native-runtime qualification.
function runFinalizer(scenario){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-soak-finalizer-'));
  const inputRecord=path.join(root,'copied-input');
  try{
    for(const name of ['runtime-soak.mjs','diagnostic-output.mjs','diagnostic-paths.mjs'])
      fs.copyFileSync(new URL('../tools/'+name,import.meta.url),path.join(root,name));
    fs.writeFileSync(path.join(root,'input.html'),'<!doctype html><title>Finalizer fixture</title>');
    fs.writeFileSync(path.join(root,'process-memory.mjs'),'export const sampleProcessMemory=()=>({fixture:true});');
    fs.writeFileSync(path.join(root,'browser-session.mjs'),`
      import fs from 'node:fs';
      let ticks=0;
      Object.defineProperty(globalThis,'performance',{value:{now:()=>++ticks===1?1000:32001},configurable:true});
      export async function launchBrowser({file}){
        fs.writeFileSync(process.env.FIXTURE_INPUT,file);
        const errors=[],scenario=process.env.FIXTURE_SCENARIO;
        return {errors,version:{fixture:true},
          call:async()=>({result:{value:{fixture:true}}}),
          until:async fn=>{if(!await fn())throw Error('Unexpected fixture wait');},
          evaluate:async expression=>{
            if(expression.startsWith("typeof referenceStop")){
              if(scenario==='teardown-event')errors.push('Injected teardown exception');
              if(scenario==='teardown-and-close-event')throw Error('Original teardown failure');
            }
            if(expression.startsWith('({current:'))return {current:null,closed:[]};
            return true;
          },
          diagnostics:()=>{if(scenario==='diagnostics-failure')throw Error('Injected diagnostics failure');return {fixture:true};},
          close:async()=>{
            await Promise.resolve();
            fs.writeFileSync(process.env.FIXTURE_CLOSED,'closed');
            if(scenario==='close-event'||scenario==='teardown-and-close-event')errors.push('Injected close-flight exception');
            if(scenario==='close-failure')throw Error('Injected close failure');
          }
        };
      }
    `);
    const output=path.join(root,'report.json'),closed=path.join(root,'closed');
    const result=spawnSync(process.execPath,[path.join(root,'runtime-soak.mjs'),path.join(root,'input.html'),output],{
      encoding:'utf8',timeout:10000,env:{...process.env,SOAK_SECONDS:'30',SOAK_INTERVAL:'1',SOAK_BACKEND:'canvas',SOAK_REFERENCE:'0',
        FIXTURE_SCENARIO:scenario,FIXTURE_INPUT:inputRecord,FIXTURE_CLOSED:closed}
    });
    assert.equal(result.signal,null,result.stderr);
    assert.ok(fs.existsSync(closed),'Browser close must be attempted: '+result.stderr);
    const copied=fs.readFileSync(inputRecord,'utf8');
    assert.equal(fs.existsSync(path.dirname(copied)),false,'Frozen input temporary directory must be removed');
    assert.ok(fs.existsSync(output),'Failure report must survive: '+result.stderr);
    return {result,report:JSON.parse(fs.readFileSync(output,'utf8'))};
  }finally{
    // Also contain scratch left by a deliberately tested pre-fix finalizer.
    if(fs.existsSync(inputRecord))fs.rmSync(path.dirname(fs.readFileSync(inputRecord,'utf8')),{recursive:true,force:true});
    fs.rmSync(root,{recursive:true,force:true});
  }
}

test('runtime finalizer preserves a clean successful teardown',()=>{
  const {result,report}=runFinalizer('clean');
  assert.equal(result.status,0,result.stderr);assert.equal(report.status,'pass');assert.deepEqual(report.errors,[]);
});
for(const scenario of ['teardown-event','close-event','diagnostics-failure','close-failure','teardown-and-close-event']){
  test('runtime finalizer rejects '+scenario+' and still cleans up',()=>{
    const {result,report}=runFinalizer(scenario);
    assert.equal(result.status,1,result.stderr);assert.equal(report.status,'failed');
    if(scenario==='teardown-event')assert.deepEqual(report.errors,['Injected teardown exception']);
    if(scenario==='close-event')assert.deepEqual(report.errors,['Injected close-flight exception']);
    if(scenario==='diagnostics-failure')assert.match(report.finalDiagnosticsError,/Injected diagnostics failure/);
    if(scenario==='close-failure')assert.match(report.browserCloseError,/Injected close failure/);
    if(scenario==='teardown-and-close-event'){
      assert.equal(report.failure,'Final teardown: Original teardown failure');
      assert.deepEqual(report.errors,['Injected close-flight exception']);
    }
  });
}
