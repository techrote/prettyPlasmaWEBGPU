// Explicit Canvas/offline smoke. NOT a WebGPU qualification or GPU benchmark.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const html=path.join(root,'plasma-chamber-webgpu.html');
assert.ok(fs.statSync(html).size>300000,'standalone distribution missing');
const candidates=[process.env.CHROME_BIN,process.env.CHROMIUM_BIN,
  'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean);
let chrome=null;
for(const bin of candidates){
  const check=spawnSync(bin,['--version'],{encoding:'utf8',timeout:5000});
  if(check.status===0){chrome=bin;break;}
}
if(!chrome){
  if(process.env.REQUIRE_BROWSER==='1')throw new Error('No Chromium/Chrome executable available');
  console.log('SKIP Canvas browser smoke: no Chromium/Chrome executable');process.exit(0);
}
const args=['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu',
  '--disable-software-rasterizer','--disable-features=WebGPU',
  '--virtual-time-budget=6000','--dump-dom',pathToFileURL(html).href];
const proc=spawnSync(chrome,args,{encoding:'utf8',timeout:40000,maxBuffer:8*1024*1024});
if(proc.error)throw proc.error;
assert.equal(proc.status,0,'browser failed: '+proc.stderr.slice(-2000));
const htmlOut=proc.stdout;
assert.match(htmlOut,/id="fallback"/,'Canvas fallback element absent');
assert.match(htmlOut,/id="viewport"/,'chamber viewport absent');
const status=htmlOut.match(/<div[^>]+id="status"[^>]*>([^<]*)<\/div>/)?.[1]||'';
assert.match(status,/Canvas mode|Canvas ready/,
  'startup script did not establish Canvas fallback: '+status);
assert.doesNotMatch(status,/WebGPU active/,
  'software/fallback smoke must not masquerade as WebGPU qualification');
console.log('PASS offline file:// Canvas smoke with '+chrome+': '+status);
