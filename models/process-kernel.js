// plasma-process-core:start
// Illustrative equilibrium relaxation and silicon etch proxy; no renderer or DOM.
const PlasmaProcess = (() => {
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
function advance(sim, dt) {
  if (!Number.isFinite(dt) || dt < 0) return;
  const flow=sim.flows.sf6+sim.flows.o2+sim.flows.ar+sim.flows.he+sim.flows.cl2+sim.flows.chf3;
  const active=sim.rfOn && sim.icpPower>0 && flow>0 && sim.pressure>0;
  if(!active){
    sim.ne=sim.ni=sim.Te=sim.ionEnergy=sim.dcBias=sim.sheathWidth=0;
    sim.etchRate=sim.plasmaPot=sim.floatPot=sim.uniformity=0;
    for(const key of Object.keys(sim.species)) sim.species[key]=0;
    if(sim.running) sim.processTime+=dt;
    return;
  }
  const sf6=sim.flows.sf6/flow,ar=sim.flows.ar/flow,o2=sim.flows.o2/flow;
  const power=clamp(sim.icpPower/1200,0,3),pressure=clamp(sim.pressure,.1,200);
  const mixture=.65+.25*sf6+.15*ar+.1*o2;
  const equilibrium=clamp(1.4e11*power*mixture*Math.sqrt(pressure/20)*
    Math.sqrt(flow/170),0,5e12);
  const startActivity=equilibrium>0?clamp(sim.ne/equilibrium,0,1):0;
  // tau=.25 s is a chosen visual response time, NOT a measured confinement time.
  const w=-Math.expm1(-dt/.25);
  sim.ne=clamp(sim.ne+(equilibrium-sim.ne)*w,0,5e12);
  sim.ni=clamp(sim.ne*(1+.5*sf6),0,7.5e12);
  sim.Te=clamp(2+3*power/(1+pressure/20),0,15);
  sim.dcBias=sim.biasPower>0?
    -80*Math.sqrt(sim.biasPower/100)*Math.sqrt(20/pressure):0;
  sim.sheathWidth=sim.dcBias?clamp(.5*Math.pow(Math.abs(sim.dcBias)/100,.75)*
    Math.sqrt(20/pressure),0,20):0;
  sim.ionEnergy=Math.abs(sim.dcBias)*.7+sim.Te*2;
  sim.plasmaPot=sim.Te*3;
  sim.floatPot=-.5*sim.Te*Math.log(Math.max(1,sim.ni/Math.max(1,sim.ne)));
  // Species are illustrative densities in cm^-3, with no extra 1e11 scale factor.
  sim.species.sf5=sim.ni*sf6*.7;
  sim.species.sf3=sim.ni*sf6*.2;
  sim.species.ar=sim.ni*ar;
  sim.species.f=sim.ne*sf6*.35;
  sim.species.o=sim.ne*o2*.35;
  sim.species.sif4=0;
  // No calibrated etch prediction; only a bounded SF6/silicon visual proxy.
  const siliconRecipe=['custom','si_deep','si_shallow'].includes(sim.recipeMode);
  const supported=siliconRecipe&&sf6>0&&sim.flows.cl2===0&&sim.flows.chf3===0;
  const chemistry=Math.max(0,pressure*sf6*2+
    Math.abs(sim.dcBias)/100*sf6*20-o2*10);
  const temperature=Math.exp(-Math.abs(sim.electrodeTemp-20)/100);
  const cooling=1+sim.heBack/20*.2;
  const activity=equilibrium>0?clamp(sim.ne/equilibrium,0,1):0;
  const fullRate=supported?clamp(chemistry*temperature*cooling,0,10000):0;
  sim.etchRate=fullRate*activity;
  sim.species.sif4=sim.etchRate*1e10;
  const anisotropy=Math.min(1,Math.abs(sim.dcBias)/200);
  sim.uniformity=clamp(95+5*anisotropy-o2*30,50,100);
  if(sim.running){
    const remaining=Math.max(0,sim.targetDepth-sim.etchDepth);
    const mask=Math.max(0,sim.maskRemain);
    const permitted=Math.min(remaining,mask*Math.max(1,sim.selectivity));
    // Integrate the same exponential discharge response exactly over this step.
    // Sampling only its right endpoint overestimated wear at slower display rates.
    const exposure=seconds=>Math.max(0,seconds-(1-startActivity)*.25*(-Math.expm1(-seconds/.25)));
    const available=fullRate*exposure(dt)/60000;
    const amount=Math.min(permitted,available);
    let processDt=dt;
    if(permitted<=0)processDt=0;
    else if(fullRate>0 && available>=permitted){
      // The endpoint can fall inside a tick; stop the process clock at that point.
      let lo=0,hi=dt;
      for(let i=0;i<48;i++){
        const mid=(lo+hi)/2;
        if(fullRate*exposure(mid)/60000<permitted)lo=mid;else hi=mid;
      }
      processDt=(lo+hi)/2;
    }
    sim.etchDepth+=amount;
    sim.maskRemain=Math.max(0,mask-amount/Math.max(1,sim.selectivity));
    sim.processTime+=processDt;
    if(permitted<=0||sim.etchDepth>=sim.targetDepth-1e-12||
      sim.maskRemain<=1e-12) sim.running=false;
  }
}
  return Object.freeze({advance});
})();
// plasma-process-core:end
