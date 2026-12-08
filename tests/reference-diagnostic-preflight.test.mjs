// Real entrypoint preflights run only against disposable input/helper copies.
// A preloader stops at the first process-discovery call, independently of any
// browser or Git executable installed on the host.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

const csvLabels=['population-current','population-zero-seed','slab-current','slab-scale-change','sheath-current','sheath-floating',
  'energy-manual','energy-zero-seed','energy-probe','energy-probe-phase-scale','energy-probe-off','energy-probe-restored'];
const cases=[
  {name:'reference-api-qualification.mjs',args:['fixture-baseline'],helpers:[],derived:[]},
  {name:'reference-browser-smoke.mjs',helpers:[],derived:['.png']},
  {name:'reference-exports-browser-smoke.mjs',helpers:['browser-session.mjs','reference-export-fixture.mjs'],derived:['.png',...csvLabels.map(label=>'.files/'+label+'.csv')]},
  {name:'reference-phase-browser-smoke.mjs',helpers:['browser-session.mjs','reference-export-fixture.mjs'],derived:['.gauss.png','.faraday.png']},
  {name:'reference-cache-browser-smoke.mjs',helpers:['browser-session.mjs'],derived:[]}
];
function fixture(spec){
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-reference-preflight-')),root=path.join(temporary,'real');
  const preload=path.join(temporary,'forbid-process.mjs'),marker=path.join(temporary,'process-attempt.json');
  fs.writeFileSync(preload,`import childProcess from 'node:child_process';import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';
    for(const kind of ['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork'])childProcess[kind]=(command)=>{
      fs.writeFileSync(new URL('./process-attempt.json',import.meta.url),JSON.stringify({kind,command:String(command)}));
      throw Error('Reference preflight process discovery sentinel: '+kind);
    };
    syncBuiltinESMExports();`);
  fs.mkdirSync(path.join(root,'tools'),{recursive:true});fs.mkdirSync(path.join(root,'empty-bin'));
  const helpers=[spec.name,'diagnostic-paths.mjs',...spec.helpers];
  for(const name of helpers)fs.copyFileSync(new URL('../tools/'+name,import.meta.url),path.join(root,'tools',name));
  fs.writeFileSync(path.join(root,'plasma-chamber-webgpu.html'),'<!doctype html><title>Immutable diagnostic fixture</title>');
  const inputs=['plasma-chamber-webgpu.html',...helpers.map(name=>'tools/'+name)];
  const originals=new Map(inputs.map(name=>[name,fs.readFileSync(path.join(root,name))]));
  return {temporary,root,inputs,preload,marker,unchanged(){for(const [name,bytes] of originals)assert.deepEqual(fs.readFileSync(path.join(root,name)),bytes,name+' must remain unchanged');}};
}
function invoke(f,spec,report){
  const missing=path.join(f.root,'empty-bin','missing-browser');
  const discoveryKeys=new Set(['path','programfiles','programfiles(x86)','localappdata','chrome_bin','chromium_bin']);
  fs.rmSync(f.marker,{force:true});assert.equal(fs.existsSync(missing),false);
  const result=spawnSync(process.execPath,['--import',pathToFileURL(f.preload).href,path.join(f.root,'tools',spec.name),...(spec.args||[]),report],{
    cwd:f.root,encoding:'utf8',timeout:5000,
    env:{...Object.fromEntries(Object.entries(process.env).filter(([key])=>!discoveryKeys.has(key.toLowerCase()))),
      PATH:path.join(f.root,'empty-bin'),PROGRAMFILES:'','PROGRAMFILES(X86)':'',LOCALAPPDATA:'',
      CHROME_BIN:missing,CHROMIUM_BIN:missing,REQUIRE_BROWSER:'1'}
  });
  result.processAttempt=fs.existsSync(f.marker)?JSON.parse(fs.readFileSync(f.marker,'utf8')):null;
  return result;
}
function rejected(result){
  assert.equal(result.error,undefined);assert.equal(result.signal,null);assert.notEqual(result.status,0);
  assert.match(result.stderr,/must not replace protected input|refer to the same file/);
  assert.doesNotMatch(result.stderr,/Reference preflight process discovery sentinel/,'guard must precede browser/Git discovery');
  assert.equal(result.processAttempt,null,'guard must reject before checking or launching any executable');
}

for(const spec of cases)test(spec.name+' rejects direct input/helper outputs before discovery or execution',()=>{
  const f=fixture(spec);
  try{for(const input of f.inputs){rejected(invoke(f,spec,input));f.unchanged();}}
  finally{fs.rmSync(f.temporary,{recursive:true,force:true});}
});

test('reference entrypoints reject symlink-parent and hard-link report aliases without altering inputs',t=>{
  for(const spec of cases){
    const f=fixture(spec);
    try{
      const alias=path.join(f.temporary,'alias'),hard=path.join(f.root,'report.json');
      try{fs.symlinkSync(f.root,alias,process.platform==='win32'?'junction':'dir');fs.linkSync(path.join(f.root,'tools','diagnostic-paths.mjs'),hard);}
      catch(error){if(['EPERM','ENOSYS','ENOTSUP'].includes(error.code)){t.skip('Filesystem aliases unavailable: '+error.code);return;}throw error;}
      rejected(invoke(f,spec,path.join(alias,'plasma-chamber-webgpu.html')));
      rejected(invoke(f,spec,hard));f.unchanged();
    }finally{fs.rmSync(f.temporary,{recursive:true,force:true});}
  }
});

test('every derived reference screenshot and downloaded CSV is guarded before browser discovery',t=>{
  for(const spec of cases.filter(spec=>spec.derived.length)){
    const f=fixture(spec),report=path.join(f.root,'report.json');
    try{
      for(const suffix of spec.derived){
        const output=report+suffix;fs.mkdirSync(path.dirname(output),{recursive:true});
        try{fs.linkSync(path.join(f.root,'plasma-chamber-webgpu.html'),output);}
        catch(error){if(['EPERM','ENOSYS','ENOTSUP'].includes(error.code)){t.skip('Hard links unavailable: '+error.code);return;}throw error;}
        rejected(invoke(f,spec,report));f.unchanged();assert.equal(fs.existsSync(report),false);
        fs.unlinkSync(output);
      }
    }finally{fs.rmSync(f.temporary,{recursive:true,force:true});}
  }
});

test('reference export artifact directory cannot itself alias a protected file',t=>{
  const spec=cases.find(spec=>spec.name==='reference-exports-browser-smoke.mjs'),f=fixture(spec),report=path.join(f.root,'report.json');
  try{
    try{fs.symlinkSync(path.join(f.root,'plasma-chamber-webgpu.html'),report+'.files');}
    catch(error){if(['EPERM','ENOSYS','ENOTSUP'].includes(error.code)){t.skip('File aliases unavailable: '+error.code);return;}throw error;}
    rejected(invoke(f,spec,report));f.unchanged();assert.equal(fs.existsSync(report),false);
  }finally{fs.rmSync(f.temporary,{recursive:true,force:true});}
});

test('distinct nested output paths pass preflight without creating files or starting a browser',()=>{
  for(const spec of cases){
    const f=fixture(spec),report=path.join(f.root,'new','nested','report.json');
    try{
      const result=invoke(f,spec,report);assert.equal(result.error,undefined);assert.equal(result.signal,null);assert.notEqual(result.status,0);
      assert.match(result.stderr,/Reference preflight process discovery sentinel/);
      assert.deepEqual(result.processAttempt,spec.args?{kind:'execFileSync',command:'git'}:
        {kind:'spawnSync',command:path.join(f.root,'empty-bin','missing-browser')},spec.name+' reaches only its first discovery call');
      assert.doesNotMatch(result.stderr,/must not replace protected input|refer to the same file/);
      assert.equal(fs.existsSync(path.join(f.root,'new')),false);f.unchanged();
    }finally{fs.rmSync(f.temporary,{recursive:true,force:true});}
  }
});
