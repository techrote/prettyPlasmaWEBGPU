import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {writeDiagnosticJSON} from '../tools/diagnostic-output.mjs';

test('an incomplete diagnostic write preserves the previous complete checkpoint and removes its partial file',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-output-test-')),file=path.join(dir,'report.json');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  writeDiagnosticJSON(file,{samples:[1,2],status:'running'});const original=fs.readFileSync(file,'utf8');
  const write=fs.writeFileSync;
  t.mock.method(fs,'writeFileSync',(temporary,...args)=>{
    if(String(temporary).includes('.tmp-')){write(temporary,'partial',{flag:'wx'});throw Object.assign(new Error('injected disk exhaustion'),{code:'ENOSPC'});}
    return write(temporary,...args);
  });
  assert.throws(()=>writeDiagnosticJSON(file,{samples:[1,2,3],status:'complete'}),{code:'ENOSPC'});
  assert.equal(fs.readFileSync(file,'utf8'),original);
  assert.deepEqual(fs.readdirSync(dir),['report.json']);
  t.mock.restoreAll();
  writeDiagnosticJSON(file,{samples:[1,2,3],status:'complete'});
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),{samples:[1,2,3],status:'complete'});
});
