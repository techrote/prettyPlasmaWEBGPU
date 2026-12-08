// Optional offline Firefox qualification. Uses an already installed Playwright
// driver/browser; this script never downloads dependencies or enables WebGPU.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {teachingKeyboardFixture} from './teaching-keyboard-fixture.mjs';
import {teachingScrollFixture} from './teaching-scroll-fixture.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
const require=createRequire(import.meta.url);let driver;
for(const name of [process.env.PLAYWRIGHT_MODULE,'playwright-core','playwright'].filter(Boolean)){
  try{const candidate=require(name);if(candidate.firefox){driver=candidate;break;}}catch{}
}
const executable=process.env.FIREFOX_BIN??driver?.firefox.executablePath();
if(!driver||!executable||!fs.existsSync(executable)){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('Set PLAYWRIGHT_MODULE and FIREFOX_BIN to an installed Playwright driver and compatible Firefox executable');
  console.log('SKIP Firefox smoke: requires an already installed Playwright Firefox');process.exit(0);
}
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url)),downloads=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-firefox-downloads-'));
let browser;
const errors=[],evidence={scope:'Actual offline Firefox Canvas controls, native keyboard, file export/import and narrow layout; no WebGPU, throughput or spoken screen-reader qualification',executable,htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex')};
const persist=()=>writeDiagnosticJSON('plasma-firefox-browser.json',evidence);
try{
  browser=await driver.firefox.launch({executablePath:executable,headless:true,firefoxUserPrefs:{'dom.webgpu.enabled':false,'layers.acceleration.disabled':true,'gfx.webrender.software':true}});
  const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true});page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true}));
  await page.goto(pathToFileURL(file).href);await page.waitForFunction(()=>document.getElementById('status')?.textContent.includes('Canvas mode'));
  const run=expression=>page.evaluate(expression),press=key=>page.keyboard.press(key);
  const until=async fn=>{const end=Date.now()+15000;while(Date.now()<end){const value=await fn();if(value)return value;await new Promise(resolve=>setTimeout(resolve,30));}throw Error('Timed out waiting for Firefox workflow');};
  evidence.browser=browser.version();
  await page.locator('#icpPower').fill('9999');await press('Tab');
  assert.equal(await run('sim.icpPower'),3000);assert.equal(await page.locator('#icpPowerR').inputValue(),'3000');
  await page.locator('#icpPower').fill('1200');await press('Tab');await page.locator('#icpPower').fill('');await press('Tab');
  evidence.numeric=await run("({power:sim.icpPower,shown:document.getElementById('icpPower').value,bias:document.getElementById('biasFreq').value,slider:document.getElementById('biasFreqR').value})");
  assert.deepEqual(evidence.numeric,{power:1200,shown:'1200',bias:'13.56',slider:'13.56'});
  evidence.keyboard=await teachingKeyboardFixture({run,press,until});
  await press('Escape');assert.equal(await run('document.activeElement.id'),'teachingPresentToggle');
  await run("document.getElementById('teachingEditor').open=true;document.getElementById('teachingRecovery').open=true;true");
  await page.locator('#teachingEditTitle').fill('');await page.locator('#teachingEditNotes').fill('Firefox portable unfinished draft');
  const expected=await run('JSON.stringify(teachingSessionSnapshot())'),pendingDownload=page.waitForEvent('download');
  await page.locator('#teachingSessionExport').click();const download=await pendingDownload;
  const output=path.join(downloads,'session.json');await download.saveAs(output);const text=fs.readFileSync(output,'utf8');
  assert.equal(JSON.stringify(JSON.parse(text)),expected);
  await page.locator('#teachingEditNotes').fill('Replacement before reimport');
  await page.locator('#teachingSessionFile').setInputFiles({name:'same-firefox-backup.json',mimeType:'application/json',buffer:Buffer.from(text)});
  await page.waitForFunction(()=>document.getElementById('teachingRecoveryStatus').textContent.startsWith('Session backup imported'));
  evidence.session={filename:download.suggestedFilename(),bytes:Buffer.byteLength(text),sha256:createHash('sha256').update(text).digest('hex'),exactRoundTrip:await run('JSON.stringify(teachingSessionSnapshot())')===expected,emptyTitle:await page.locator('#teachingEditTitle').inputValue()===''};
  assert.ok(evidence.session.exactRoundTrip&&evidence.session.emptyTitle);
  evidence.scroll={};await teachingScrollFixture({run,press,until,resize:(width,height)=>page.setViewportSize({width,height})},evidence.scroll);
  await page.locator('#presentationMode').selectOption('laboratory');await page.setViewportSize({width:320,height:640});
  await run("document.getElementById('layoutReset').click();for(const id of windows)setWindowVisible(id,id==='processPanel');document.getElementById('processHistoryDetails').open=true;true");
  await page.locator('#recordProcessHistory').focus();await page.evaluate(()=>new Promise(requestAnimationFrame));
  evidence.narrow=await run("(()=>{const panel=document.getElementById('processPanel'),body=panel.querySelector('.window-body'),r=panel.getBoundingClientRect();return {left:r.left,right:r.right,bottom:r.bottom,rootScroll:scrollY,body:body.clientWidth,scroll:body.scrollWidth,focus:document.activeElement.id};})()");
  assert.ok(evidence.narrow.left>=4&&evidence.narrow.right<=316&&evidence.narrow.bottom<=636&&evidence.narrow.scroll<=evidence.narrow.body+1,JSON.stringify(evidence.narrow));assert.equal(evidence.narrow.rootScroll,0);assert.equal(evidence.narrow.focus,'recordProcessHistory');
  evidence.canvas=await run("(()=>{const c=document.getElementById('fallback'),data=c.getContext('2d').getImageData(0,0,c.width,c.height).data,colors=new Set();for(let i=0;i<data.length;i+=4)if(data[i+3])colors.add((data[i]<<16)|(data[i+1]<<8)|data[i+2]);return {width:c.width,height:c.height,colors:colors.size,status:document.getElementById('status').textContent};})()");
  assert.ok(evidence.canvas.width>0&&evidence.canvas.height>0&&evidence.canvas.colors>32);assert.match(evidence.canvas.status,/Canvas mode/);
  await page.screenshot({path:'plasma-firefox-browser.png'});evidence.errors=errors;assert.deepEqual(errors,[]);
  evidence.status='passed';persist();
  console.log('PASS Firefox '+browser.version()+': offline Canvas, numeric inputs, shared keyboard/focus workflow, real session download/reimport and 320px panel');
}catch(error){evidence.status='failed';evidence.error=error.stack;evidence.errors=errors;persist();throw error;}
finally{await browser?.close();fs.rmSync(downloads,{recursive:true,force:true});}
