// Two actual same-origin pages, genuine storage events and late-writer guards.
// localhost is temporary so the standalone response bytes stay unchanged.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {findChromium,launchBrowser} from './browser-session.mjs';

if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP multi-tab recovery smoke: set CHROME_BIN');process.exit(0);
}
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const server=createServer((_request,response)=>{response.setHeader('Content-Type','text/html;charset=utf-8');response.end(html);});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
let browser;
try{
  browser=await launchBrowser();const run=browser.evaluate;
  await browser.call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
  await browser.until(()=>run("document.readyState==='complete'&&typeof teachingSetMode==='function'"));
  await run(`(()=>{
    teachingSetMode('teaching');const e=document.getElementById('teachingRecoveryEnabled');e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));teachingRecoveryFlush();
    window.recoveryPeer=window.open(location.href,'recovery-peer');if(!recoveryPeer)throw Error('Second browser page was blocked');
  })()`);
  await browser.until(()=>run("recoveryPeer.document.readyState==='complete'&&typeof recoveryPeer.teachingSetMode==='function'"));
  const evidence={scope:'Two actual same-origin Chromium pages and storage events; no GPU or cross-tab transaction claim',
    htmlSha256:createHash('sha256').update(html).digest('hex'),browser:browser.version.product};
  evidence.externalForget=await run(`(async()=>{
    const peer=recoveryPeer;window.peerErrors=[];peer.addEventListener('error',e=>peerErrors.push(e.message));peer.addEventListener('unhandledrejection',e=>peerErrors.push(String(e.reason)));
    peer.teachingSetMode('teaching');peer.document.getElementById('teachingRecoveryRestore').click();
    const title=peer.document.getElementById('teachingEditTitle');title.value='Queued peer draft';title.dispatchEvent(new peer.Event('input',{bubbles:true}));
    const queued=peer.eval('teachingRecoveryTimer!==null');document.getElementById('teachingRecoveryDelete').click();
    await new Promise(resolve=>setTimeout(resolve,100));
    const cancelled=peer.eval('teachingRecoveryTimer===null'),disabled=!peer.document.getElementById('teachingRecoveryEnabled').checked,preserved=title.value==='Queued peer draft';
    title.value='Changed after external forget';title.dispatchEvent(new peer.Event('input',{bubbles:true}));await new Promise(resolve=>setTimeout(resolve,900));
    return {queued,cancelled,disabled,preserved,notRecreated:localStorage.getItem(TEACHING_RECOVERY_KEY)===null,preferenceOff:localStorage.getItem(TEACHING_RECOVERY_PREF)===null};
  })()`);
  assert.ok(Object.values(evidence.externalForget).every(Boolean),JSON.stringify(evidence.externalForget));
  evidence.beforeEventFlush=await run(`(async()=>{
    const enabled=document.getElementById('teachingRecoveryEnabled'),peer=recoveryPeer,other=peer.document.getElementById('teachingRecoveryEnabled');
    enabled.checked=true;enabled.dispatchEvent(new Event('change'));teachingRecoveryFlush();await new Promise(resolve=>setTimeout(resolve,100));
    peer.document.getElementById('teachingRecoveryRestore').click();other.checked=true;other.dispatchEvent(new peer.Event('change'));
    const title=peer.document.getElementById('teachingEditTitle');title.value='Never overwrite after opt-out';title.dispatchEvent(new peer.Event('input',{bubbles:true}));
    const previous=localStorage.getItem(TEACHING_RECOVERY_KEY);enabled.checked=false;enabled.dispatchEvent(new Event('change'));
    // Same JS task: the other page has not received its storage event yet.
    peer.teachingRecoveryFlush();
    return {notOverwritten:localStorage.getItem(TEACHING_RECOVERY_KEY)===previous,disabled:!other.checked,timerCancelled:peer.eval('teachingRecoveryTimer===null'),draftPreserved:title.value==='Never overwrite after opt-out'};
  })()`);
  assert.ok(Object.values(evidence.beforeEventFlush).every(Boolean),JSON.stringify(evidence.beforeEventFlush));
  evidence.externalDeletion=await run(`(async()=>{
    const enabled=document.getElementById('teachingRecoveryEnabled'),peer=recoveryPeer,other=peer.document.getElementById('teachingRecoveryEnabled');
    enabled.checked=true;enabled.dispatchEvent(new Event('change'));teachingRecoveryFlush();await new Promise(resolve=>setTimeout(resolve,100));
    other.checked=true;other.dispatchEvent(new peer.Event('change'));localStorage.removeItem(TEACHING_RECOVERY_KEY);
    await new Promise(resolve=>setTimeout(resolve,900));const paused=!other.checked,notRecreated=localStorage.getItem(TEACHING_RECOVERY_KEY)===null;
    other.checked=true;other.dispatchEvent(new peer.Event('change'));peer.teachingRecoveryFlush();
    return {paused,notRecreated,resumedAfterExplicitEnable:localStorage.getItem(TEACHING_RECOVERY_KEY)!==null};
  })()`);
  assert.ok(Object.values(evidence.externalDeletion).every(Boolean),JSON.stringify(evidence.externalDeletion));
  evidence.errors=[...browser.errors,...await run('peerErrors')];assert.deepEqual(evidence.errors,[]);
  fs.writeFileSync('plasma-recovery-multitab-browser.json',JSON.stringify(evidence,null,2)+'\n');
  console.log('PASS real two-page recovery opt-out, queued-write cancellation, before-event flush guard, external deletion and explicit re-enable');
}finally{
  if(browser){try{await browser.evaluate('window.recoveryPeer?.close()');}catch{}await browser.close();}
  await new Promise(resolve=>server.close(resolve));
}
