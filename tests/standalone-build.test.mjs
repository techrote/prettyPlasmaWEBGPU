import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {buildStandalone,assertInlineSource} from '../tools/build-standalone.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));

test('canonical source rebuild preserves every standalone byte and inline script',()=>{
  const actual=fs.readFileSync(path.join(root,'plasma-chamber-webgpu.html'));
  const first=buildStandalone(),second=buildStandalone();
  assert.deepEqual(Buffer.from(first.html),actual);assert.deepEqual(first,second);
  assert.equal(first.manifest.applicationSHA256,createHash('sha256').update(actual).digest('hex'));
  assert.equal(first.manifest.sources.length,19);
  for(const row of first.manifest.sources){const bytes=fs.readFileSync(path.join(root,row.path));assert.equal(row.bytes,bytes.length);assert.equal(row.sha256,createHash('sha256').update(bytes).digest('hex'));}
  const scripts=[...first.html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length,5);for(const script of scripts)new vm.Script(script[1]);
  assert.doesNotMatch(first.html,/<script[^>]+src\s*=/i);
});

test('HTML parser boundaries reject attributed and self-closing script/style end tags',()=>{
  for(const name of ['src/app.js','models/kernel.js'])for(const end of ['</script>','</script data-review>','</script/>','</ScRiPt >','</script\nfoo>','</script\ffoo>'])assert.throws(()=>assertInlineSource('const value="'+end+'";',name),/Unsafe closing/);
  for(const end of ['</style>','</style media=x>','</style/>'])assert.throws(()=>assertInlineSource('body:after{content:"'+end+'"}', 'src/workbench.css'),/Unsafe closing/);
  assert.doesNotThrow(()=>assertInlineSource('const text="</scripting>";', 'src/app.js'));
  assert.doesNotThrow(()=>assertInlineSource('const text="<\\/script>";', 'src/app.js'));
});

function fixture(run){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-build-'));
  const write=(name,value)=>{const file=path.join(dir,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,value);};
  try{return run({dir,write});}finally{fs.rmSync(dir,{recursive:true,force:true});}
}
test('source graph rejects cycles, repeated globals, traversal and malformed encodings',()=>fixture(({dir,write})=>{
  write('src/standalone.html','<script>/* @include src/app.js */</script>');
  write('src/app.js','const answer=42;');assert.equal(buildStandalone(dir).html,'<script>const answer=42;</script>');
  write('src/app.js','/* @include src/app.js */');assert.throws(()=>buildStandalone(dir),/cycle/);
  write('src/app.js','/* @include src/../outside.js */');assert.throws(()=>buildStandalone(dir),/Invalid source/);
  write('src/app.js',Buffer.from([0xff,0xfe]));assert.throws(()=>buildStandalone(dir),/UTF-8/);
  write('src/app.js','const n=1;\r\n');assert.throws(()=>buildStandalone(dir),/LF line/);
  write('src/app.js','const n=1;');write('src/standalone.html','/* @include src/app.js *//* @include src/app.js */');assert.throws(()=>buildStandalone(dir),/more than once/);
}));
test('expansion enforces its byte budget while combining valid-sized inputs',()=>fixture(({dir,write})=>{
  write('src/a.js','//'+ 'a'.repeat(2*1024*1024-4)+'\n');
  write('src/b.js','//'+ 'b'.repeat(2*1024*1024-4)+'\n');
  write('src/standalone.html','<script>/* @include src/a.js *//* @include src/b.js */</script>');
  assert.throws(()=>buildStandalone(dir),/Expanded source exceeds/);
}));
