// Exercise actual CLI preflight against disposable files. Process creation is
// disabled inside each child, so a regression cannot launch a real browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
const entries=['runtime-soak.mjs','gpu-memory-isolation.mjs','reference-phase-memory.mjs','startup-browser-smoke.mjs','canvas-backend-browser.mjs','gpu-diagnose.mjs','canvas-path-memory.mjs','optical-host-smoke.mjs','browser-process-cleanup-smoke.mjs'];
function fixture(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-entry-paths-'));
  const copies=[...entries.map(name=>'tools/'+name),...['browser-session.mjs','process-memory.mjs','diagnostic-output.mjs','diagnostic-paths.mjs','build-standalone.mjs'].map(name=>'tools/'+name),
    'src/profiling.js','src/vendor/xenofield.js','src/render/capture.js','tests/fixtures/optical-host.js','tests/fixtures/canvas-path-memory.html'];
  for(const name of copies){const target=path.join(dir,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,name),target);}
  const input=path.join(dir,'plasma-chamber-webgpu.html'),marker=path.join(dir,'process-attempted'),preload=path.join(dir,'forbid-process.mjs');
  fs.writeFileSync(input,'<!doctype html><title>Disposable path guard source</title>');
  fs.writeFileSync(preload,`import childProcess from 'node:child_process';import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';
    const stop=()=>{fs.writeFileSync(process.env.PATH_GUARD_MARKER,'attempted');throw Error('Browser/process launch forbidden in path preflight test');};
    childProcess.spawn=stop;childProcess.spawnSync=stop;syncBuiltinESMExports();`);
  const run=(name,args)=>{
    fs.rmSync(marker,{force:true});
    const result=spawnSync(process.execPath,['--import',pathToFileURL(preload).href,path.join(dir,'tools',name),...args],{encoding:'utf8',timeout:5000,env:{...process.env,PATH_GUARD_MARKER:marker}});
    assert.equal(result.error,undefined,name);assert.equal(result.status,1,name+' must reject the aliased output');
    assert.match(result.stderr,/must not replace protected input|refer to the same file/,name);
    assert.equal(fs.existsSync(marker),false,name+' must reject before checking/launching a browser');
  };
  return {dir,input,run,close:()=>fs.rmSync(dir,{recursive:true,force:true})};
}

test('positional diagnostics reject input and helper destinations before process launch',()=>{
  const f=fixture();
  try{
    const before=fs.readFileSync(f.input);
    for(const name of entries){
      if(name==='browser-process-cleanup-smoke.mjs'&&process.platform!=='linux')continue;
      const outputOnly=['canvas-path-memory.mjs','optical-host-smoke.mjs','browser-process-cleanup-smoke.mjs'].includes(name);
      const protectedInput=name==='canvas-path-memory.mjs'?path.join(f.dir,'tests/fixtures/canvas-path-memory.html'):
        name==='optical-host-smoke.mjs'?path.join(f.dir,'src/profiling.js'):f.input;
      const bytes=fs.readFileSync(protectedInput);
      f.run(name,outputOnly?[protectedInput]:[f.input,protectedInput]);
      assert.deepEqual(fs.readFileSync(protectedInput),bytes,name+' input preserved');
      const helper=path.join(f.dir,'tools/diagnostic-paths.mjs'),helperBytes=fs.readFileSync(helper);
      f.run(name,outputOnly?[helper]:[f.input,helper]);
      assert.deepEqual(fs.readFileSync(helper),helperBytes,name+' helper preserved');
    }
    assert.deepEqual(fs.readFileSync(f.input),before);
  }finally{f.close();}
});

test('derived screenshot aliases are rejected before browser launch',t=>{
  const f=fixture();
  try{
    const output=path.join(f.dir,'report.json');
    for(const [name,suffix] of [['gpu-diagnose.mjs','.lifecycle-recovered.png'],['canvas-backend-browser.mjs','.physicalRefPhasePlot-45.on.png'],['optical-host-smoke.mjs','.masked.png']]){
      const source=name==='optical-host-smoke.mjs'?path.join(f.dir,'src/profiling.js'):f.input,bytes=fs.readFileSync(source),image=output+suffix;
      try{fs.linkSync(source,image);}catch(error){if(['EPERM','ENOSYS','ENOTSUP'].includes(error.code)){t.skip('Hard links unavailable: '+error.code);return;}throw error;}
      f.run(name,name==='optical-host-smoke.mjs'?[output]:[f.input,output]);
      assert.deepEqual(fs.readFileSync(source),bytes);assert.deepEqual(fs.readFileSync(image),bytes);
      assert.equal(fs.existsSync(output),false,'Rejected report must not be written');fs.unlinkSync(image);
    }
  }finally{f.close();}
});
