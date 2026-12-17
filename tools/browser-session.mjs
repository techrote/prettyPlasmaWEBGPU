// Native-CDP driver for qualification tools. No runtime dependency.
import {spawn,spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
export function findChromium(){
  const windows=process.platform==='win32'?[process.env.PROGRAMFILES,process.env['PROGRAMFILES(X86)'],process.env.LOCALAPPDATA].filter(Boolean).flatMap(base=>[path.join(base,'Google','Chrome','Application','chrome.exe'),path.join(base,'Microsoft','Edge','Application','msedge.exe')]):[];
  return [process.env.CHROME_BIN,process.env.CHROMIUM_BIN,...windows,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean).find(bin=>process.platform==='win32'&&fs.existsSync(bin)||spawnSync(bin,['--version'],{encoding:'utf8',timeout:5000}).status===0);
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function launchBrowser({file,mode='canvas',width=1280,height=900,initScript=''}={}){
  const chrome=findChromium();
  if(!chrome)throw Error('No Chromium executable; set CHROME_BIN to a working browser.');
  if(!['canvas','swiftshader'].includes(mode))throw Error('Unknown qualification backend');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-browser-'));
  const args=['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+dir,'--window-size='+width+','+height,'--no-first-run','--no-default-browser-check','--disable-background-networking'];
  args.push(...(mode==='canvas'?['--disable-gpu']:['--enable-unsafe-webgpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-vulkan=swiftshader','--enable-features=Vulkan']));
  // An isolated process group lets cleanup reach a hung GPU child as well as
  // the browser parent. It never shares a profile/group with the user's browser.
  const child=spawn(chrome,[...args,'about:blank'],{stdio:['ignore','ignore','pipe'],detached:process.platform!=='win32'});
  let stderr='',ws,id=0,closed=false,sendCommand;const requests=new Map(),errors=[],events=[];
  const recordEvent=(method,params={})=>{events.push({at:new Date().toISOString(),method,params});if(events.length>32)events.shift();};
  child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-12000);});
  child.on('exit',(code,signal)=>recordEvent('Browser.processExit',{code,signal}));
  async function until(fn,timeout=15000){
    const deadline=Date.now()+timeout;
    while(Date.now()<deadline){const result=await fn();if(result)return result;if(child.exitCode!==null||child.signalCode!==null)throw Error('Browser exited: '+stderr);await sleep(30);}
    throw Error('Timed out waiting for browser witness: '+stderr.slice(-1000));
  }
  async function close(){
    if(closed)return;closed=true;
    if(ws?.readyState===WebSocket.OPEN&&sendCommand)try{await sendCommand('Browser.close',{},1000);}catch{}
    for(const request of requests.values()){clearTimeout(request.timer);request.reject(Error('Browser session closed'));}
    requests.clear();ws?.close();
    const stop=signal=>{try{if(process.platform!=='win32')process.kill(-child.pid,signal);else child.kill(signal);}catch{}};
    stop('SIGTERM');
    if(child.exitCode===null&&child.signalCode===null)await Promise.race([new Promise(resolve=>child.once('exit',resolve)),sleep(1000)]);
    stop('SIGKILL');await sleep(50);
    try{fs.rmSync(dir,{recursive:true,force:true});}catch{}
  }
  try{
    const active=await until(()=>{try{return fs.readFileSync(path.join(dir,'DevToolsActivePort'),'utf8');}catch{return null;}});
    const targets=await (await fetch('http://127.0.0.1:'+active.split('\n')[0]+'/json/list')).json();
    const page=targets.find(t=>t.type==='page');if(!page)throw Error('No browser page target');
    ws=new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
    ws.addEventListener('message',event=>{
      const message=JSON.parse(event.data),request=requests.get(message.id);
      if(request){requests.delete(message.id);clearTimeout(request.timer);message.error?request.reject(Error(JSON.stringify(message.error))):request.resolve(message.result);}
      if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description??message.params.exceptionDetails.text);
      if(['Inspector.targetCrashed','Inspector.targetReloadedAfterCrash','Inspector.detached','Target.targetCrashed','Target.targetDestroyed','Target.detachedFromTarget'].includes(message.method))recordEvent(message.method,message.params);
    });
    ws.addEventListener('close',message=>{recordEvent('CDP.connectionClosed',{code:message.code,reason:message.reason});for(const request of requests.values()){clearTimeout(request.timer);request.reject(Error('Browser connection closed'));}requests.clear();});
    ws.addEventListener('error',()=>recordEvent('CDP.connectionError'));
    function call(method,params={},timeout=20000){return new Promise((resolve,reject)=>{
      const n=++id,timer=setTimeout(()=>{requests.delete(n);reject(Error('CDP timeout '+method));},timeout);
      requests.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}));
    });}
    sendCommand=call;
    async function evaluate(expression){const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);return result.result.value;}
    await call('Runtime.enable');await call('Page.enable');await call('Inspector.enable');
    if(mode==='canvas')await call('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true});"});
    if(initScript)await call('Page.addScriptToEvaluateOnNewDocument',{source:initScript});
    const version=await call('Browser.getVersion');
    if(file){const nav=await call('Page.navigate',{url:pathToFileURL(path.resolve(file)).href});if(nav.errorText)throw Error('Offline navigation: '+nav.errorText);}
    return {call,evaluate,until,close,errors,version,chrome,mode,processId:child.pid,diagnostics:()=>({stderr,events:events.map(row=>structuredClone(row)),exitCode:child.exitCode,signalCode:child.signalCode})};
  }catch(error){await close();throw error;}
}
