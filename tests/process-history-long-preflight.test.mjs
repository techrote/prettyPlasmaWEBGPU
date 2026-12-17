// Only disposable miniature checkouts are used. Sentinel numerical modules
// prevent this preflight regression from running the optional six-hour audit.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {buildStandalone} from '../tools/build-standalone.mjs';
const sentinel='throw new Error("FIXTURE_NUMERICAL_SENTINEL");\n';
const helpers=['process-history-long-check.mjs','build-standalone.mjs','diagnostic-output.mjs','diagnostic-paths.mjs'];
function fixture(){
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-history-preflight-')),root=path.join(temporary,'real');
  for(const directory of ['src','models','tools'])fs.mkdirSync(path.join(root,directory),{recursive:true});
  for(const name of helpers)fs.copyFileSync(new URL('../tools/'+name,import.meta.url),path.join(root,'tools',name));
  const numerical=['models/process-kernel.js','models/process-history.js','src/process-clock.js','src/application.js'];
  for(const name of numerical)fs.writeFileSync(path.join(root,name),sentinel);
  fs.writeFileSync(path.join(root,'src','unrelated.css'),'body{color:#123456}\n');
  const canonical=[...numerical,'src/unrelated.css'];
  fs.writeFileSync(path.join(root,'src','standalone.html'),'<!doctype html><title>Immutable fixture</title>\n'+canonical.map(name=>'/* @include '+name+' */').join('\n'));
  fs.writeFileSync(path.join(root,'plasma-chamber-webgpu.html'),buildStandalone(root).html);
  const files=['src/standalone.html',...canonical,'plasma-chamber-webgpu.html',...helpers.map(name=>'tools/'+name)];
  const originals=new Map(files.map(name=>[name,fs.readFileSync(path.join(root,name))]));
  return {temporary,root,files,unchanged(){for(const [name,bytes] of originals)assert.deepEqual(fs.readFileSync(path.join(root,name)),bytes,name+' must remain unchanged');}};
}
function invoke(root,output){
  return spawnSync(process.execPath,[path.join(root,'tools','process-history-long-check.mjs'),output],{cwd:root,encoding:'utf8',timeout:5000});
}
function rejected(result){
  assert.equal(result.error,undefined);assert.equal(result.signal,null);assert.notEqual(result.status,0);
  assert.match(result.stderr,/must not replace protected input|refer to the same file/);
  assert.doesNotMatch(result.stderr,/Error: FIXTURE_NUMERICAL_SENTINEL/,'rejection must precede numerical execution');
}

test('long numerical audit protects every loaded canonical source, standalone, tool and helper before execution',()=>{
  const f=fixture();
  try{
    for(const name of f.files){rejected(invoke(f.root,name));f.unchanged();}
  }finally{fs.rmSync(f.temporary,{recursive:true,force:true});}
});

test('long numerical audit rejects output aliases through a symlinked parent without altering the fixture',t=>{
  const f=fixture();
  try{
    const alias=path.join(f.temporary,'alias');
    try{fs.symlinkSync(f.root,alias,process.platform==='win32'?'junction':'dir');}
    catch(error){if(['EPERM','ENOSYS','ENOTSUP'].includes(error.code)){t.skip('Directory aliases unavailable: '+error.code);return;}throw error;}
    rejected(invoke(f.root,path.join(alias,'src','process-clock.js')));f.unchanged();
  }finally{fs.rmSync(f.temporary,{recursive:true,force:true});}
});

test('long numerical audit rejects a hard-linked helper before replacing either entry',t=>{
  const f=fixture();
  try{
    const input=path.join(f.root,'tools','diagnostic-output.mjs'),output=path.join(f.root,'report.json');
    try{fs.linkSync(input,output);}catch(error){if(['EPERM','ENOSYS','ENOTSUP'].includes(error.code)){t.skip('Hard links unavailable: '+error.code);return;}throw error;}
    rejected(invoke(f.root,output));f.unchanged();assert.equal(fs.statSync(input).ino,fs.statSync(output).ino);
    assert.deepEqual(fs.readFileSync(output),fs.readFileSync(input));
  }finally{fs.rmSync(f.temporary,{recursive:true,force:true});}
});

test('a distinct new report path passes preflight without creating it before the sentinel model is reached',()=>{
  const f=fixture();
  try{
    const output=path.join(f.root,'new','nested','report.json'),result=invoke(f.root,output);
    assert.equal(result.error,undefined);assert.equal(result.signal,null);assert.notEqual(result.status,0);assert.match(result.stderr,/Error: FIXTURE_NUMERICAL_SENTINEL/);
    assert.equal(fs.existsSync(path.join(f.root,'new')),false);f.unchanged();
  }finally{fs.rmSync(f.temporary,{recursive:true,force:true});}
});
