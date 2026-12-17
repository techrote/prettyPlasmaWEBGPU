// Two actual same-origin pages, genuine storage events and late-writer guards.
// localhost is temporary so the standalone response bytes stay unchanged.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {findChromium,launchBrowser} from './browser-session.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';

if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP multi-tab recovery smoke: set CHROME_BIN');process.exit(0);
}
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const server=createServer((_request,response)=>{response.setHeader('Content-Type','text/html;charset=utf-8');response.end(html);});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
let browser;
const evidence={scope:'Two actual same-origin Chromium pages and storage events; no GPU or cross-tab transaction claim',
  htmlSha256:createHash('sha256').update(html).digest('hex'),stage:'startup',startedAt:new Date().toISOString()};
try{
  browser=await launchBrowser();const run=browser.evaluate;
  evidence.browser=browser.version.product;
  await browser.call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
  await browser.until(()=>run("document.readyState==='complete'&&typeof teachingSetMode==='function'"));
  await run(`(()=>{
    teachingSetMode('teaching');const e=document.getElementById('teachingRecoveryEnabled');e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));teachingRecoveryFlush();
    // Keep ordinary popup policy: opening the second page requires genuine
    // user activation in standard desktop Chrome, including hosted CI.
    const button=document.createElement('button');button.id='openRecoveryPeer';button.textContent='Open second qualification page';
    button.style.cssText='position:fixed;left:8px;top:8px;z-index:10001';
    button.onclick=()=>{window.recoveryActivation=navigator.userActivation?.isActive??null;window.recoveryPeer=window.open(location.href,'recovery-peer');};
    document.body.append(button);button.focus();
  })()`);
  evidence.stage='open second page with native keyboard activation';
  await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
  await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  evidence.activation=await run("({trustedActivation:recoveryActivation,opened:!!window.recoveryPeer})");
  assert.equal(evidence.activation.trustedActivation,true);assert.equal(evidence.activation.opened,true,'Second browser page was blocked after native activation');
  await browser.until(()=>run("recoveryPeer.document.readyState==='complete'&&typeof recoveryPeer.teachingSetMode==='function'"));
  await run("document.getElementById('openRecoveryPeer').remove();true");
  evidence.stage='external forget';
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
  evidence.stage='flush before storage event';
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
  evidence.stage='external deletion and re-enable';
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
  evidence.stage='complete';evidence.pass=true;
  console.log('PASS real two-page recovery opt-out, queued-write cancellation, before-event flush guard, external deletion and explicit re-enable');
}catch(error){evidence.pass=false;evidence.error=error.stack;throw error;
}finally{
  evidence.finishedAt=new Date().toISOString();
  try{writeDiagnosticJSON('plasma-recovery-multitab-browser.json',evidence);}
  finally{
    if(browser){try{await browser.evaluate('window.recoveryPeer?.close()');}catch{}await browser.close();}
    await new Promise(resolve=>server.close(resolve));
  }
}
