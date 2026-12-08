// Actual-source Canvas witnesses: a tiny instantaneous signal must not become
// a full-scale bar/curve merely because a chart chooses new ordinate bounds.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseReferenceCSV} from '../tools/reference-export-fixture.mjs';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
const ui=html.slice(html.indexOf('// plasma-reference-ui:start'),html.indexOf('// plasma-reference-ui:end'));
const ids={gauss:'physicalRefGaussFaces',flux:'physicalRefFluxSweep',emf:'physicalRefEmfSweep'};
const close=(a,b,scale=Math.max(Math.abs(a),Math.abs(b),1e-300))=>assert.ok(Math.abs(a-b)<=scale*3e-13,`${a} versus ${b}`);

function harness(){
  const elements=new Map(),commands=new Map(),plots=new Map(),counts=new Map();
  const element=id=>{
    if(!elements.has(id)){
      const c={id,width:480,height:id===ids.gauss?196:170,open:true,textContent:'',classList:{toggle(){}}};
      const context=new Proxy({}, {
        get(target,key){
          if(key in target)return target[key];
          return (...args)=>{
            assert.ok(args.every(value=>typeof value!=='number'||Number.isFinite(value)),id+'.'+String(key));
            if(key==='fillRect'&&args[0]===0&&args[1]===0&&args[2]===c.width&&args[3]===c.height)commands.set(id,[]);
            if(!commands.has(id))commands.set(id,[]);commands.get(id).push({method:key,args});
          };
        },
        set(target,key,value){assert.ok(typeof value!=='number'||Number.isFinite(value));target[key]=value;return true;}
      });
      c.getContext=()=>context;elements.set(id,c);
    }
    return elements.get(id);
  };
  const api=new Function('element','record',scene+'\nconst teachEl=element;\n'+ui+`
    const original=refPlot;refPlot=(id,series,options)=>{original(id,series,options);record(id,series,options);};
    const p={...physicalReferenceDefault(''),enabled:true,B:true,E:true,gauss:true,faradaySweep:'radius'};
    return {
      set(values={}){Object.assign(p,values);referenceGaussRender(p);referenceFaradayRender(p);},
      state:()=>structuredClone(p),
      caches:()=>({gauss:referenceGauss,sweep:referenceDiskSweep,disk:referenceDisk}),
      builds:()=>({gauss:referenceGaussBuilds,sweep:referenceDiskSweepBuilds,disk:referenceFaradayBuilds}),
      csv:()=>({gauss:gaussCSV(p,referenceGaussBox(p)),sweep:faradaySweepCSV(p,referenceFaradaySweep(p))}),
      numeric:()=>({gauss:R.magneticBoxAt(referenceGaussBox(p),p.scale*.001,p.phase*Math.PI/180,p.polarity,p.mode),
        sweep:referenceFaradaySweep(p).rows.map(r=>R.inductionAt(r.disk,p.scale*.001,p.phase*Math.PI/180,p.polarity,p.mode))})
    };
  `)(element,(id,series,options)=>{plots.set(id,structuredClone({series,options}));counts.set(id,(counts.get(id)||0)+1);});
  api.set();
  return {...api,element,plots,counts,commands,
    bars:()=>commands.get(ids.gauss).filter(r=>r.method==='fillRect'&&r.args[3]===7).map(r=>r.args),
    labels:id=>commands.get(id).filter(r=>r.method==='fillText').map(r=>r.args[0])};
}

test('Gauss face bars follow cos phase through cardinal and real near-cardinal signals',()=>{
  const h=harness(),base=h.bars(),baseLabels=h.labels(ids.gauss),builds=h.builds();
  assert.equal(base.length,12);assert.ok(Math.max(...base.map(r=>r[2]))>190);
  for(const phase of [0,45,89.999999,90,90.000001,135,180,269.999999,270,270.000001,315,360]){
    h.set({phase});const gain=Math.cos(phase*Math.PI/180),bars=h.bars();
    assert.deepEqual(h.labels(ids.gauss),baseLabels,'axis must not rescale with phase');
    for(let i=0;i<bars.length;i++){
      close(bars[i][2],base[i][2]*Math.abs(gain));
      if(Math.abs(gain)>1e-12)assert.equal(Math.sign(bars[i][0]-266),gain>0?Math.sign(base[i][0]-266):base[i][0]<266?0:-1);
    }
    if(phase===90||phase===270)assert.ok(bars.every(r=>r[2]<1e-10));
    if(phase===89.999999||phase===90.000001)assert.ok(bars.some(r=>r[2]>1e-6),'real nearby signal remains proportional');
  }
  assert.deepEqual(h.builds(),builds,'phase changes reuse numerical geometry');
});

test('Faraday RF axes stay fixed while signed data follow cosine and sine independently',()=>{
  const h=harness(),flux0=h.plots.get(ids.flux);h.set({phase:90});const emf90=h.plots.get(ids.emf);
  const compare=(current,reference,gain)=>{
    close(current.options.ymax,reference.options.ymax);close(current.options.ymin,reference.options.ymin);
    for(let i=0;i<current.series.length;i++)for(let j=0;j<current.series[i].points.length;j++){
      const value=current.series[i].points[j][1],base=reference.series[i].points[j][1];
      if(base===null)assert.equal(value,null);else close(value,base*gain);
    }
  };
  for(const polarity of [1,-1])for(const phase of [0,45,89.999999,90,90.000001,179.999999,180,180.000001,270,360]){
    h.set({phase,polarity});const angle=phase*Math.PI/180;
    compare(h.plots.get(ids.flux),flux0,polarity*Math.cos(angle));
    compare(h.plots.get(ids.emf),emf90,polarity*Math.sin(angle));
    if(phase===90){
      const plot=h.plots.get(ids.flux),fractions=plot.series[0].points.filter(r=>r[1]!==null).map(r=>Math.abs(r[1])/plot.options.ymax);
      assert.ok(fractions.every(value=>value<1e-15),'quarter-cycle flux cannot fill the plot');
    }
    if(phase===180){
      const plot=h.plots.get(ids.emf),fractions=plot.series.flatMap(s=>s.points.filter(r=>r[1]!==null).map(r=>Math.abs(r[1])/plot.options.ymax));
      assert.ok(fractions.every(value=>value<1e-15),'half-cycle induction cannot fill the plot');
    }
  }
});

test('DC and off plots show only physical zero baselines and RF restoration uses current bounds',()=>{
  const h=harness();h.set({phase:45});const flux=h.plots.get(ids.flux),emf=h.plots.get(ids.emf);
  for(const mode of ['off','dc','rf','dc','off','rf']){
    h.set({mode});
    for(const [kind,zero] of [['flux',mode==='off'],['emf',mode!=='rf']]){
      const plot=h.plots.get(ids[kind]);
      if(zero){
        assert.deepEqual(plot.options.yticks,[0]);assert.match(plot.options.ylabel,mode==='dc'?/DC: zero induction/:/drive off: zero/);
        assert.ok(plot.series.every(s=>s.points.every(p=>p[1]===null||p[1]===0)));
        const labels=h.labels(ids[kind]);assert.ok(labels.includes('0.0'));assert.ok(!labels.some(text=>/^[-+]?\d.*e[+-]/.test(text)),'no stale nonzero ordinate labels');
      }else{assert.equal(plot.options.yticks,null);assert.match(plot.options.ylabel,/fixed reference peak/);}
    }
    if(mode==='off'){assert.ok(h.bars().every(r=>r[2]===0));assert.ok(h.labels(ids.gauss).includes('Drive off'));}
    if(mode==='rf'){assert.deepEqual(h.plots.get(ids.flux),flux);assert.deepEqual(h.plots.get(ids.emf),emf);}
  }
});

test('physical length rescales integral axes and coordinates without changing normalized plot heights',()=>{
  const h=harness();h.set({phase:45});const bars=h.bars(),flux=h.plots.get(ids.flux),emf=h.plots.get(ids.emf),builds=h.builds();
  for(const scale of [.5,2,1]){
    h.set({scale});h.bars().forEach((bar,i)=>close(bar[2],bars[i][2]));
    for(const [id,reference] of [[ids.flux,flux],[ids.emf,emf]]){
      const plot=h.plots.get(id);close(plot.options.ymax,scale*reference.options.ymax);close(plot.options.xmax,scale*reference.options.xmax);
      plot.series.forEach((s,i)=>s.points.forEach((point,j)=>{
        close(point[0],scale*reference.series[i].points[j][0]);
        if(point[1]!==null)close(point[1],scale*reference.series[i].points[j][1]);
      }));
    }
  }
  assert.deepEqual(h.builds(),builds);
});

test('plot bounds do not change current numeric readouts or CSV, including nonzero roundoff',()=>{
  const h=harness();
  for(const phase of [45,90,90.000001,180,270])for(const mode of ['rf','dc','off']){
    h.set({phase,mode,scale:2,polarity:-1});const numeric=h.numeric(),csv=h.csv();
    const faces=parseReferenceCSV(csv.gauss).rows,sweep=parseReferenceCSV(csv.sweep).rows;
    faces.forEach((row,i)=>{assert.equal(Number(row.flux_Wb),numeric.gauss.faces[i].flux);assert.equal(Number(row.A_circulation_Wb),numeric.gauss.faces[i].contour);});
    sweep.forEach((row,i)=>{
      for(const [column,key,chart,index] of [['flux_Wb','flux',ids.flux,0],['minus_flux_rate_V','minusFluxRate',ids.emf,0],['emf_V','emf',ids.emf,1]]){
        const plotted=h.plots.get(chart).series[index].points[i][1];
        if(numeric.sweep[i]===null){assert.equal(row[column],'');assert.equal(plotted,null);}
        else{assert.equal(Number(row[column]),numeric.sweep[i][key]||0);assert.equal(plotted,numeric.sweep[i][key]);}
      }
    });
    if(mode==='rf'&&phase===90)assert.ok(sweep.some(row=>Number(row.flux_Wb)!==0),'small computed value is retained in CSV');
  }
});

test('Faraday intrinsic resize while hidden repaints on reopening without rebuilding geometry',()=>{
  const h=harness(),builds=h.builds(),count=h.counts.get(ids.flux);
  h.element('physicalRefFaraday').open=false;
  h.element(ids.flux).width+=40;h.element(ids.emf).height+=20;h.set();
  assert.equal(h.counts.get(ids.flux),count);
  h.element('physicalRefFaraday').open=true;h.set();
  assert.equal(h.counts.get(ids.flux),count+1);assert.deepEqual(h.builds(),builds);
  h.set();assert.equal(h.counts.get(ids.flux),count+1,'unchanged plot is retained');
});

test('excluded sweep disks remain gaps at every mode, while geometry changes replace axis bounds',()=>{
  const h=harness(),start=h.plots.get(ids.flux).options.ymax;
  h.set({faradayY:45});const next=h.plots.get(ids.flux);assert.notEqual(next.options.ymax,start);
  const mask=next.series[0].points.map(p=>p[1]===null);assert.ok(mask.some(Boolean),'fixture intersects conductor exclusion');
  for(const mode of ['off','dc','rf'])for(const phase of [0,90,180]){
    h.set({mode,phase});for(const id of [ids.flux,ids.emf])for(const series of h.plots.get(id).series)assert.deepEqual(series.points.map(p=>p[1]===null),mask);
  }
});

test('an entirely excluded sweep has unavailable axes and never a zero-data curve',()=>{
  const h=harness();
  for(const mode of ['rf','dc','off']){
    h.set({faradaySweep:'tilt',faradayRadius:110,faradayY:30,mode});
    for(const id of [ids.flux,ids.emf]){
      const plot=h.plots.get(id);assert.deepEqual(plot.options.yticks,[]);assert.match(plot.options.ylabel,/unavailable/);
      assert.ok(plot.series.every(s=>s.points.every(p=>p[1]===null)));
    }
    const rows=parseReferenceCSV(h.csv().sweep).rows;
    assert.equal(rows.length,7);assert.ok(rows.every(row=>row.valid==='0'&&row.flux_Wb===''&&row.emf_V===''));
  }
});
