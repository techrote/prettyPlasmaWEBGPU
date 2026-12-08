import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url));
const python=process.env.PYTHON_BIN||'python';
const hash=value=>createHash('sha256').update(value).digest('hex');
const run=(command,args,cwd=root)=>execFileSync(command,args,{cwd,encoding:'utf8',timeout:90000,maxBuffer:2*1024*1024});

test('offline evaluator is reproducible, rebuildable and rejects inconsistent inventories',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-package-test-'));
  const first=path.join(dir,'first'),second=path.join(dir,'second'),extracted=path.join(dir,'extracted');
  const archive=name=>path.join(name,'prettyPlasmaWEBGPU-evaluator.zip');
  const extract=()=>{
    fs.rmSync(extracted,{recursive:true,force:true});
    run(python,['-c','import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',archive(first),extracted]);
  };
  const verify=()=>spawnSync(python,[path.join(extracted,'verify-evaluator.py'),extracted],{encoding:'utf8',timeout:30000});
  const rejected=pattern=>{const result=verify();assert.equal(result.status,1,result.stdout+result.stderr);assert.match(result.stderr,pattern);};
  const editManifest=edit=>{const file=path.join(extracted,'manifest.json'),data=JSON.parse(fs.readFileSync(file));edit(data);fs.writeFileSync(file,JSON.stringify(data));};
  try{
    run(python,['tools/package-evaluator.py','--allow-dirty','--output',first]);
    run(python,['tools/package-evaluator.py','--allow-dirty','--output',second]);
    assert.deepEqual(fs.readFileSync(archive(first)),fs.readFileSync(archive(second)));
    extract();assert.equal(verify().status,0);
    run(process.execPath,['tools/build-standalone.mjs','--check'],extracted);
    const rebuilt=path.join(dir,'rebuilt.html');
    run(process.execPath,['tools/build-standalone.mjs','--output',rebuilt],extracted);
    assert.deepEqual(fs.readFileSync(rebuilt),fs.readFileSync(path.join(root,'plasma-chamber-webgpu.html')));

    await t.test('the evaluator preserves the complete frozen native failure evidence',()=>{
      const name='docs/native-runtime-failed-2026-12-08.json.gz';
      const record=JSON.parse(fs.readFileSync(path.join(extracted,'docs/NATIVE-RUNTIME-2026-12-08.json')));
      const bytes=fs.readFileSync(path.join(extracted,name));
      assert.deepEqual(bytes,fs.readFileSync(path.join(root,name)));
      assert.equal(bytes.length,record.archive.gzipBytes);
      assert.equal(hash(bytes),record.archive.gzipSHA256);
      assert.equal(record.status,'failed','packaging must not reinterpret the recorded outcome');
    });
    await t.test('changed application bytes fail verification',()=>{
      fs.appendFileSync(path.join(extracted,'plasma-chamber-webgpu.html'),'\n');rejected(/Content mismatch/);extract();
    });
    await t.test('changed canonical bytes fail verification',()=>{
      fs.appendFileSync(path.join(extracted,'models/process-kernel.js'),'\n');rejected(/Content mismatch/);extract();
    });
    await t.test('inventory must agree even when a manifest digest was edited',()=>{
      const name='models/process-kernel.js',file=path.join(extracted,name);fs.appendFileSync(file,'\n');
      const bytes=fs.readFileSync(file);editManifest(manifest=>Object.assign(manifest.files.find(row=>row.path===name),{bytes:bytes.length,sha256:hash(bytes)}));
      rejected(/Canonical source inventory mismatch/);extract();
    });
    await t.test('removing a canonical source from the manifest is rejected',()=>{
      editManifest(manifest=>manifest.files=manifest.files.filter(row=>row.path!=='src/scene.js'));
      rejected(/Canonical source inventory mismatch/);extract();
    });
    await t.test('path traversal and duplicate entries are rejected',()=>{
      editManifest(manifest=>manifest.files[0].path='../outside');rejected(/Unsafe or duplicate/);extract();
      editManifest(manifest=>manifest.files.push(manifest.files[0]));rejected(/Unsafe or duplicate/);extract();
      editManifest(manifest=>manifest.files[0].path=27);rejected(/path must be text/);extract();
    });
    await t.test('source record cannot identify a different application',()=>{
      editManifest(manifest=>manifest.source.applicationSHA256='0'.repeat(64));rejected(/Application identity mismatch/);
    });
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
