/* Original procedural foley. Sound events and voices use the same 1-based frame clock. */
(() => {
  'use strict';

  // Resonance in Hz, brightness, and the material layered over movement.
  const profiles = {
    ryu:[126,.89,'pulse'], luke:[138,1.04,'crack'], kimberly:[182,1.35,'spray'],
    chunli:[175,1.28,'silk'], manon:[155,1.16,'silk'], zangief:[76,.69,'heavy'],
    jp:[108,1.25,'glass'], dhalsim:[125,.91,'fire'], cammy:[167,1.22,'blade'],
    ken:[134,1.13,'fire'], deejay:[148,1.11,'drum'], lily:[184,1.24,'wind'],
    aki:[216,1.35,'venom'], rashid:[141,1.12,'wind'], blanka:[105,.92,'electric'],
    juri:[164,1.19,'glass'], marisa:[85,.72,'heavy'], guile:[119,1.12,'blade'],
    ed:[132,1.03,'pulse'], honda:[91,.77,'drum'], jamie:[159,1.17,'silk'],
    akuma:[86,.82,'fire'], sagat:[95,.84,'heavy'], dictator:[98,.97,'pulse'],
    terry:[115,.98,'fire'], mai:[189,1.25,'fire'], elena:[172,1.14,'drum'],
    viper:[162,1.23,'electric'], alex:[102,.83,'crack'], ingrid:[208,1.41,'glass'],
    yasmine:[176,1.29,'blade'], arjun:[88,.76,'heavy']
  };
  const rate=24000, tau=2*Math.PI;
  const cache=new Map();

  function render(context, move, length, fps){
    const events=window.soundEvents[move.id]?.filter(([f])=>f<=length);
    if(!events?.length)return null;
    // Cap by the final event even if a large custom target frame was entered.
    const samples=Math.ceil(rate*Math.min(length/fps,(events.at(-1)[0]-1)/fps+.56));
    const key=move.id+'/'+samples+'/'+fps;
    if(cache.has(key))return cache.get(key);
    const buffer=context.createBuffer(1,samples,rate);
    const out=buffer.getChannelData(0);
    const [base,bright,material]=profiles[move.slug];
    const name=move.en;
    const strength=/\bOD\b/.test(name)?1.19:/\bH\b/.test(name)?1.11:/\bL\b/.test(name)?.91:1;
    const spin=/Spin|Rolling|Whirl|Spiral|Cyclone|Mixer|Ryuuenbu|Spire/.test(name);
    const kick=/Kick|Smash|Knee|Dégagé|Sobat|Hazanshu|Slicer|Heel|Shoot/.test(name);
    let color=material;
    if(/Burn|Flame/.test(name))color='fire';
    if(/Thunder|Lightning/.test(name))color='electric';
    if(/Chop|Axe|Lash|Slash/.test(name))color='blade';
    if(/Shadow Slide|Sprint|Silent Step/.test(name))color='silk';
    if(name.includes('Rolling') && !name.includes('Lightning'))color='wind';

    // Keep timbre stable on repeat trials. Changing the action or sound ID
    // changes the grain, pitch spread and transient, never the event time.
    let seed=17;
    for(const letter of move.id)seed=Math.imul(seed^letter.charCodeAt(0),16777619);
    function random(){
      seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
      return (seed>>>0)/4294967296;
    }
    let start=0;
    function tone(delay,seconds,from,to,gain,decay=5){
      const first=start+Math.round(delay*rate), count=Math.round(rate*seconds);
      const end=Math.min(count,samples-first);
      let phase=0;
      for(let i=0;i<end;i++){
        const u=i/count, tail=1-u;
        phase+=tau/rate*(to+(from-to)*tail**5);
        out[first+i]+=gain*Math.sin(phase)*Math.min(i/35,1)*Math.exp(-decay*u)*Math.min(tail*10,1);
      }
    }
    // Two moving low-pass filters leave a band of textured air. Attack is
    // a fraction of the envelope. Flutter gives rotating moves distinct beats.
    function air(delay,seconds,from,to,gain,attack,flutter=0){
      const first=start+Math.round(delay*rate), count=Math.round(rate*seconds);
      const end=Math.min(count,samples-first);
      let high=0,low=0;
      for(let i=0;i<end;i++){
        const u=i/count, k=Math.min(.98,(from+(to-from)*u)*4/rate);
        const env=u<attack?u/attack:((1-u)/(1-attack))**2;
        const wave=flutter?.7+.3*Math.cos(tau*flutter*u):1;
        const x=random()*2-1;
        high+=k*(x-high);
        low+=k*.22*(x-low);
        out[first+i]+=gain*env*wave*(high-low);
      }
    }
    for(const [frame,id] of events){
      start=Math.round((frame-1)*rate/fps);
      const pitch=base/strength*(.93+.12*random()+.01*(id%9));
      const b=bright*(.92+.18*random());
      if(id<4){
        const hard=id>=2;
        tone(0,.095,pitch*1.85,pitch*.69,hard?.074:.047,6);
        air(.001,.08,2300*b,480,.21,.045);
        continue;
      }
      if(id<400 || id>=500 && id<1000 || id>=1000 && id%1000>=900){
        const gear=id>=500;
        air(0,gear?.106:.145,gear?6200*b:2350*b,790,gear?.118:.22,.18);
        if(!gear)tone(.008,.106,pitch*1.6,pitch*.56,.054);
        continue;
      }
      if(id===435){
        // A dry tearing sound with a second, lower resonance for Drive Impact.
        air(0,.245,5600*b,360,.46,.042,3);
        air(.019,.275,900,2800*b,.31,.32);
        tone(0,.26,pitch*3.4,pitch*.46,.17);
        tone(.036,.22,pitch*1.77,pitch*.68,.09);
        continue;
      }
      const sweep=kick||id===412;
      const windup=(/Charged|Perfect|Gladius|Knuckle|Hashogeki|Wind/.test(name) &&
        frame+10<(move.hit||0));
      const seconds=(spin?.34:sweep?.234:.175)*strength;
      const amp=strength*(windup?.68:1);
      air(0,seconds,(sweep?4550:3200)*b,440,.46*amp,sweep?.21:.1,spin?3:0);
      tone(.003,seconds,pitch*(sweep?2.4:1.85),pitch*.48,.116*amp,4);
      if(windup){
        const span=Math.min(.52,(move.hit-frame-3)/fps);
        air(.008,span,320,3700*b,.28,.78);
        tone(0,span,pitch*.68,pitch*1.8,.053,1.6);
      }
      switch(color){
        case 'electric':
          for(let i=0;i<12;i++){
            const delay=i*.015+random()*.007;
            air(delay,.014,7500,1800,.24,.085);
            tone(delay,.024,pitch*(4+random()*11),pitch*2,.067);
          }
          break;
        case 'fire':
          air(.014,.37,1450,280,.55,.11,4);
          for(let i=0;i<9;i++)air(.04+random()*.19,.022,4900,530,.19,.07);
          break;
        case 'wind': case 'silk':
          air(.022,color==='wind'?.42:.23,820,5100*b,.35,.43,spin?3:1);
          if(color==='wind')tone(.028,.26,pitch*4.1,pitch*1.88,.044,3);
          break;
        case 'heavy': case 'drum': case 'crack':
          tone(.011,.31,pitch*2.55,pitch*.57,.17,6);
          air(.009,.062,color==='crack'?6100:2700,600,.51,.032);
          if(color==='drum')tone(.051,.17,pitch*1.56,pitch*1.33,.073);
          if(color==='heavy')air(.037,.3,920,285,.48,.058);
          break;
        case 'blade': case 'glass':
          for(const ratio of [4.7,7.15,10.82]){
            tone(.003,.245,pitch*ratio*1.25,pitch*ratio,.038,4);
          }
          if(color==='blade')air(.027,.12,6300,1100,.26,.12);
          else tone(.065,.29,pitch*2.36,pitch*2.42,.052);
          break;
        case 'venom': case 'spray':
          air(.007,.26,7800,3900,.18,.11,3);
          for(let i=0;i<6;i++)tone(.014+i*.021,.039,pitch*(.9+random()),pitch*3.25,.04);
          break;
        case 'pulse':
          tone(.006,.34,pitch*4.2,pitch*.45,.088,4);
          tone(.03,.31,pitch*3.6,pitch*.73,.078,3.6);
          break;
      }
    }
    // Soft saturation leaves headroom for the simultaneous voice and chime.
    for(let i=0;i<samples;i++){
      out[i]=.42*Math.tanh(2.95*out[i])*Math.min(1,(samples-i-1)/128);
    }
    if(cache.size>=32)cache.delete(cache.keys().next().value);
    cache.set(key,buffer);
    return buffer;
  }
  window.moveSounds={render};
})();
