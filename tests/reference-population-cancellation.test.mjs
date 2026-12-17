// Independent feed-only analytic limits of the actual split-flow kernel.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../models/plasma-reference.js',import.meta.url),'utf8');
const P=new Function(source+'\nreturn createPlasmaReference({tube:1},()=>{});')();
// 1-exp(-x), expanded independently of the kernel's expm1 half steps.
// For 0<x<=6e-8, the omitted absolute term is <=x^5/120<6.5e-39.
const feedSeries=x=>x*(1-x*(.5-x*(1/6-x/24)));
const ratios=[1e-300,1e-100,1e-20,1e-18,1e-16,2e-16,3e-16,1e-15,1e-14,1e-12,1e-10,1e-8,2.5e-8];
const near=(actual,expected,tolerance=8*Number.EPSILON)=>{
  assert.ok(expected>0&&Number.isFinite(expected));assert.ok(actual>0&&Number.isFinite(actual));
  assert.ok(Math.abs(actual/expected-1)<=tolerance,actual+' versus '+expected);
};

test('a representable population feed increment is not erased when the exponential rounds to one',()=>{
  for(const [dt,tauG] of [[1e-9,1e9],[1e-10,1e6],[.025,1e16],[1e-20,2]]){
    const state=P.populationStep({g:0,p:0},dt,{k:0,loss:1,tauG});
    near(state.g,feedSeries(dt/tauG));assert.equal(state.p,0);
  }
});

test('the neighboring small nonzero feed increments follow the analytic series',()=>{
  for(const ratio of ratios){
    const dt=ratio*2,state=P.populationStep({g:0,p:0},dt,{k:4,loss:2,tauG:2});
    near(state.g,feedSeries(ratio));assert.equal(state.p,0,'an exact zero pair seed remains zero');
  }
});

test('feed-only subdivision agrees with an independently evaluated complete interval',()=>{
  for(const ratio of ratios)for(const divisions of [1,2,4,16,64]){
    const dt=ratio*2/divisions,q={k:0,loss:1,tauG:2};let state={g:0,p:0};
    for(let i=0;i<divisions;i++)state=P.populationStep(state,dt,q);
    near(state.g,feedSeries(ratio),Math.max(8,divisions)*Number.EPSILON);assert.equal(state.p,0);
  }
});

test('the transition to ordinary feed arithmetic remains within its cancellation error scale',()=>{
  for(const ratio of [2.9e-8,2.98e-8,3e-8,3.1e-8,6e-8]){
    const state=P.populationStep({g:0,p:0},ratio*2,{k:0,loss:1,tauG:2});
    near(state.g,feedSeries(ratio),Math.sqrt(Number.EPSILON));assert.equal(state.p,0);
  }
});

test('existing neutrals and independent wall losses retain the feed-only analytic limit',()=>{
  const dt=1e-9,tauG=1e9,ratio=dt/tauG,p=.2;
  for(const g of [1e-30,1e-20,.25,1,2]){
    const state=P.populationStep({g,p},dt,{k:0,loss:1,tauG});
    near(state.g,g+(1-g)*feedSeries(ratio));near(state.p,p*Math.exp(-dt));
  }
  const state={g:-0,p:0};assert.deepEqual(P.populationStep(state,0,{k:0,loss:1,tauG:2}),state);
});
