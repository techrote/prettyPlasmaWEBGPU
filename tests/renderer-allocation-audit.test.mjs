// Path preflight only: these witnesses never construct a GPU descriptor host.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const tool=fileURLToPath(new URL('../tools/renderer-allocation-audit.mjs',import.meta.url));
const sentinel='<!doctype html><title>Do not replace this audit input</title>\n';
function invoke(input,output){return spawnSync(process.execPath,[tool,input,output,'--stages=base'],{encoding:'utf8',timeout:5000});}

test('allocation audit rejects the same input through a symlinked directory before writing',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-audit-alias-'));
  try{
    const real=path.join(dir,'real'),alias=path.join(dir,'alias');fs.mkdirSync(real);
    try{fs.symlinkSync(real,alias,process.platform==='win32'?'junction':'dir');}
    catch(error){if(['EPERM','ENOSYS','ENOTSUP'].includes(error.code)){t.skip('Directory aliases unavailable: '+error.code);return;}throw error;}
    const input=path.join(alias,'source.html'),output=path.join(real,'source.html');fs.writeFileSync(input,sentinel);
    const result=invoke(input,output);assert.notEqual(result.status,0);assert.equal(result.error,undefined);
    assert.equal(fs.readFileSync(input,'utf8'),sentinel,'The source bytes must survive alias rejection');
    assert.match(result.stderr,/report must not replace|same file/i);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('allocation audit rejects a hard-linked input before replacing either directory entry',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-audit-link-'));
  try{
    const input=path.join(dir,'source.html'),output=path.join(dir,'report.json');fs.writeFileSync(input,sentinel);
    try{fs.linkSync(input,output);}catch(error){if(['EPERM','ENOSYS','ENOTSUP'].includes(error.code)){t.skip('Hard links unavailable: '+error.code);return;}throw error;}
    const result=invoke(input,output);assert.notEqual(result.status,0);assert.equal(result.error,undefined);
    assert.equal(fs.readFileSync(input,'utf8'),sentinel);assert.equal(fs.readFileSync(output,'utf8'),sentinel);
    assert.equal(fs.statSync(input).ino,fs.statSync(output).ino,'The alias must not be replaced by a report');
    assert.match(result.stderr,/report must not replace|same file/i);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
