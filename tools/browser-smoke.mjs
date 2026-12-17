// Explicit offline Canvas smoke through the real browser API. Supports both
// full Chrome and headless-shell builds; --dump-dom may hang in the latter.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
assert.ok(fs.statSync(file).size>300000,'standalone distribution missing');
if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No browser executable');
  console.log('SKIP Canvas browser smoke: no Chromium');process.exit(0);
}
const browser=await launchBrowser({file});
try{
  await browser.until(()=>browser.evaluate("document.readyState==='complete'&&document.getElementById('status')?.textContent.includes('Canvas mode')"));
  const state=await browser.evaluate("({status:document.getElementById('status').textContent,fallback:!!document.getElementById('fallback'),viewport:!!document.getElementById('viewport'),frames:sim.frame})");
  assert.equal(state.fallback,true);assert.equal(state.viewport,true);assert.ok(state.frames>0);
  assert.doesNotMatch(state.status,/WebGPU active/);assert.deepEqual(browser.errors,[]);
  console.log('PASS offline file:// Canvas smoke with '+browser.version.product+': '+state.status);
}finally{await browser.close();}
