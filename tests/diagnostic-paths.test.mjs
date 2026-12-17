import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {assertDiagnosticOutput} from '../tools/diagnostic-paths.mjs';

test('diagnostic output guard accepts a distinct new target without creating directories',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-diagnostic-path-'));
  try{
    const input=path.join(dir,'input.js'),output=path.join(dir,'new','nested','report.json');fs.writeFileSync(input,'source');
    assert.equal(assertDiagnosticOutput(pathToFileURL(output),[pathToFileURL(input)]),output);
    assert.equal(fs.existsSync(path.dirname(output)),false);assert.equal(fs.readFileSync(input,'utf8'),'source');
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('diagnostic output guard protects each explicitly supplied source and helper',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-diagnostic-protected-'));
  try{
    const files=['source.js','tool.mjs','helper.mjs'].map(name=>path.join(dir,name));
    for(const file of files)fs.writeFileSync(file,file);
    for(const target of files){
      assert.throws(()=>assertDiagnosticOutput(target,files),/must not replace protected input/);
      assert.equal(fs.readFileSync(target,'utf8'),target);
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
