// Real offline Chromium controls and FileReader imports; Canvas only, no GPU claim.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';

if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP configuration browser smoke: set CHROME_BIN');process.exit(0);
}
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const browser=await launchBrowser({file});
const evidence={scope:'Actual Chromium Canvas, configuration controls and file imports; not GPU or hardware qualification',
  htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),browser:browser.version.product};
const run=browser.evaluate;
try{
  await browser.until(()=>run("document.readyState==='complete'&&typeof validateProject==='function'&&document.getElementById('status').textContent.includes('Canvas mode')"));
  async function importProject(settings){
    await run(`(()=>{
      const create=document.createElement;let picker;
      document.createElement=function(tag,...args){const el=create.call(this,tag,...args);if(tag==='input'){picker=el;el.click=()=>{};}return el;};
      try{document.getElementById('importProject').click();}finally{document.createElement=create;}
      const data=new DataTransfer();data.items.add(new File([${JSON.stringify(JSON.stringify({schema:'prettyplasma.project/1',sim:settings}))}],'configuration.json',{type:'application/json'}));
      document.getElementById('notification').textContent='';picker.files=data.files;picker.dispatchEvent(new Event('change'));
    })()`);
    const notice=await browser.until(()=>run("document.getElementById('notification').textContent"));
    assert.equal(notice,'PROJECT IMPORTED');
  }
  // Accepted project domains must remain visible at both ends of each paired control.
  const fields=['electrodeTemp','selectivity','exposure','gamma','lutContrast','lutSat','lutHue'];
  const ranges=await run('Object.fromEntries('+JSON.stringify(fields)+'.map(key=>[key,projectRanges[key]]))');
  evidence.importedBounds=[];
  for(const edge of [0,1]){
    const values=Object.fromEntries(fields.map(key=>[key,ranges[key][edge]]));await importProject(values);
    const rows=await run('('+JSON.stringify(fields)+').map(id=>({id,value:sim[id],number:document.getElementById(id).valueAsNumber,range:document.getElementById(id+"R").valueAsNumber}))');
    for(const row of rows){assert.equal(row.number,row.value,row.id+' number');assert.equal(row.range,row.value,row.id+' range');}
    evidence.importedBounds.push(rows);
  }
  // Import and URL state belong to the laboratory even while a lesson is active.
  await run("teachingSetMode('teaching');document.getElementById('teachingEditNotes').value='Keep my lesson view';true");
  const lesson=await run('JSON.stringify(teachingReadDraft())');
  await importProject({dimension:'2d',icpPower:800});
  assert.equal(await run('JSON.stringify(teachingReadDraft())'),lesson,'project import mutated the active teaching draft');
  assert.equal(await run('sim.dimension'),'2d');assert.equal(await run('sim.icpPower'),800);
  await run("location.hash='#look=classic-glow&view=2d&rf=off';true");
  await browser.until(()=>run("sim.fxPreset==='Classic glow'&&sim.dimension==='2d'"));
  assert.equal(await run('JSON.stringify(teachingReadDraft())'),lesson,'URL restore mutated the active teaching draft');
  evidence.presentationIsolation={projectImport:true,urlRestore:true};
  await run("teachingSetMode('laboratory');Object.assign(sim,structuredClone(initialSim));resetProcessTiming();syncUIFromSim();syncVisualUI();rememberLook();true");

  // Enumerate exposed configuration controls against the actual import validator.
  evidence.controlRoundTrips=await run(`(()=>{
    const failed=[],initial=structuredClone(initialSim);let tested=0;
    const restore=()=>{Object.assign(sim,structuredClone(initial));syncUIFromSim();syncVisualUI();};
    const check=label=>{tested++;try{validateProject({schema:PROJECT_SCHEMA,sim:structuredClone(sim)});}catch(error){failed.push({label,error:error.message});}};
    for(const control of document.querySelectorAll('.window input[type=number],.window input[type=range]')){
      if(control.disabled||control.readOnly||!control.id)continue;
      for(const [which,value] of [['minimum',control.min],['maximum',control.max],['fraction','3.7']]){
        if(value==='')continue;restore();control.value=value;
        control.dispatchEvent(new Event(control.type==='range'?'input':'change',{bubbles:true}));check(control.id+' '+which);
      }
    }
    for(const name of lookNames){restore();fxSelect.value=name;fxSelect.dispatchEvent(new Event('change',{bubbles:true}));check('look '+name);}
    restore();
    for(const bank of Object.keys(fxBanks)){
      bankSelect.value=bank;renderEffectBank();
      for(const input of document.querySelectorAll('#fxParams input,#fxParams select')){
        const values=input.tagName==='SELECT'?[...input.options].map(o=>o.value):input.type==='number'?[input.min,input.max,'3.7']:input.type==='checkbox'?[false,true]:['#ffffff','#000000'];
        for(const value of values){sim.fxOverrides={};if(input.type==='checkbox')input.checked=value;else input.value=value;
          input.dispatchEvent(new Event(input.type==='color'?'input':'change',{bubbles:true}));check('optical '+input.dataset.fx+' '+value);}
      }
    }
    restore();rememberLook();return {tested,failed};
  })()`);
  assert.ok(evidence.controlRoundTrips.tested>1000);assert.deepEqual(evidence.controlRoundTrips.failed,[]);
  evidence.turbulenceNumbers=await run(`(()=>{
    const rows=[];
    for(const range of document.querySelectorAll('#turbPanel input[type=range]')){
      Object.assign(sim,structuredClone(initialSim));syncVisualUI();
      const number=document.getElementById(range.id+'N'),before=sim[range.id];
      number.value='';number.dispatchEvent(new Event('change',{bubbles:true}));
      const restored=sim[range.id]===before&&number.valueAsNumber===before;
      const entered=Number(range.min)+(Number(range.max)-Number(range.min))*.317;
      number.value=String(entered);number.dispatchEvent(new Event('change',{bubbles:true}));
      const precise=number.valueAsNumber===sim[range.id],integer=!['turbRay','turbLight','turbShadow','turbCache','turbNoiseType','turbOctaves'].includes(range.id)||Number.isInteger(sim[range.id]);
      range.value=range.max;range.dispatchEvent(new Event('input',{bubbles:true}));
      rows.push({id:range.id,restored,precise,integer,rangeWorks:sim[range.id]===range.valueAsNumber&&number.valueAsNumber===sim[range.id]});
    }
    Object.assign(sim,structuredClone(initialSim));syncUIFromSim();syncVisualUI();return rows;
  })()`);
  assert.equal(evidence.turbulenceNumbers.length,19);
  assert.ok(evidence.turbulenceNumbers.every(row=>row.restored&&row.precise&&row.integer&&row.rangeWorks),JSON.stringify(evidence.turbulenceNumbers));
  evidence.presets=await run(`(()=>{
    const prompt=window.prompt,select=document.getElementById('preset-rf'),save=document.querySelector('[data-panel-save=rf]'),load=document.querySelector('[data-panel-load=rf]'),remove=document.querySelector('[data-panel-delete=rf]');
    const prototype=Object.getPrototypeOf(panelPresets.rf),rows=[];
    try{
      for(const name of ['Repeatable RF','__proto__','constructor']){
        window.prompt=()=> '  '+name+'  ';sim.icpPower=800;save.click();sim.icpPower=1600;save.click();
        const options=[...select.options].filter(o=>o.value===name).length;sim.icpPower=0;load.click();
        const loaded=sim.icpPower;remove.click();rows.push({name,options,loaded,removed:![...select.options].some(o=>o.value===name)&&!Object.hasOwn(panelPresets.rf,name)});
      }
      const count=select.options.length;window.prompt=()=> '   ';save.click();
      return {rows,prototypePreserved:Object.getPrototypeOf(panelPresets.rf)===prototype,blankIgnored:select.options.length===count};
    }finally{window.prompt=prompt;}
  })()`);
  assert.ok(evidence.presets.prototypePreserved&&evidence.presets.blankIgnored);
  assert.ok(evidence.presets.rows.every(row=>row.options===1&&row.loaded===1600&&row.removed),JSON.stringify(evidence.presets));
  evidence.errors=browser.errors;assert.deepEqual(evidence.errors,[]);
  fs.writeFileSync('plasma-configuration-browser.json',JSON.stringify(evidence,null,2)+'\n');
  console.log('PASS imported control bounds, laboratory/lesson isolation, '+evidence.controlRoundTrips.tested+' control round trips and repeatable named presets');
}finally{await browser.close();}
