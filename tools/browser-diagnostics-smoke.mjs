// Deliberately crash one disposable Canvas-only renderer and verify diagnostic
// event capture plus bounded owner cleanup. No application or GPU workload.
import assert from 'node:assert/strict';
import {launchBrowser} from './browser-session.mjs';

const browser=await launchBrowser({mode:'canvas'});
try{
  await browser.call('Page.crash',{},1500).catch(()=>{});
  await browser.until(()=>browser.diagnostics().events.some(row=>['Inspector.targetCrashed','Target.targetCrashed'].includes(row.method)),5000);
  const events=browser.diagnostics().events;
  assert.ok(events.length<=32);assert.ok(events.every(row=>Number.isFinite(Date.parse(row.at))));
}finally{await browser.close();}
const closed=browser.diagnostics();
assert.ok(closed.exitCode!==null||closed.signalCode!==null,'Owned browser did not exit after close');
assert.ok(closed.events.some(row=>row.method==='Browser.processExit'));
console.log('PASS disposable renderer crash is recorded and the owned browser exits during cleanup');
