import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';
import {teachingKeyboardFixture} from './teaching-keyboard-fixture.mjs';
if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP teaching keyboard browser smoke: set CHROME_BIN');process.exit(0);
}
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const browser=await launchBrowser({file}),run=browser.evaluate;
async function press(value){
  const parts=value.split('+'),name=parts.pop(),modifiers=(parts.includes('Shift')?8:0)|(parts.includes('Control')?2:0);
  const [key,code,vk,text]=({Enter:['Enter','Enter',13,'\r'],Tab:['Tab','Tab',9],Space:[' ','Space',32,' '],PageDown:['PageDown','PageDown',34],Escape:['Escape','Escape',27],s:[modifiers&8?'S':'s','KeyS',83]})[name];
  await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:vk,modifiers,...(text?{text}:{})});
  await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,modifiers});
}
try{
  await browser.until(()=>run("document.readyState==='complete'&&typeof teachingNavigate==='function'"));
  const evidence={scope:'Actual native Chromium keys and computed accessibility tree; Canvas fallback; no spoken screen-reader or GPU qualification',browser:browser.version.product,htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),workflow:await teachingKeyboardFixture({run,press,until:browser.until})};
  async function semantics(id){
    const object=await browser.call('Runtime.evaluate',{expression:'document.getElementById('+JSON.stringify(id)+')'});
    const tree=await browser.call('Accessibility.getPartialAXTree',{objectId:object.result.objectId,fetchRelatives:false});
    const node=tree.nodes.find(node=>!node.ignored);return {role:node.role.value,name:node.name?.value,properties:Object.fromEntries((node.properties??[]).map(p=>[p.name,p.value.value]))};
  }
  evidence.lectureAccessibility=await semantics('teachingPresentTitle');assert.equal(evidence.lectureAccessibility.role,'heading');assert.equal(evidence.lectureAccessibility.properties.live,'polite');assert.equal(evidence.lectureAccessibility.properties.atomic,true);
  await press('Escape');assert.equal(await run('document.activeElement.id'),'teachingPresentToggle');
  evidence.searchAccessibility=await semantics('teachingBrowseCount');assert.equal(evidence.searchAccessibility.role,'status');assert.equal(evidence.searchAccessibility.properties.live,'polite');
  evidence.errors=browser.errors;assert.deepEqual(evidence.errors,[]);
  fs.writeFileSync('plasma-teaching-keyboard-browser.json',JSON.stringify(evidence,null,2)+'\n');
  console.log('PASS teaching card/refresh/import focus, summary Tab order, search announcements, boundary reorder/delete/undo, recovery focus and visible lecture save rejections');
}finally{await browser.close();}
