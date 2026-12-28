// A panel is an optional combat observation, never a saved build or a
// multiplier fitted to a measured DPS. Replace the matching attribute once.
const pct=v=>1+v/100;
export function flamePanelStats(m){
  const x=m.pools;
  return {
    damage:x.genericIncrease+(m.timed?m.profile.extraDamage:0),
    ...(m.buffs.fireScale||m.buffs.thunderScale?{origin:100*(m.buffs.originScale-1)}:{}),
    crit:x.critChance*100,castMore:100*(x.rateMore-1),
    ...(m.target.conversion!=null||m.target.magma?{affliction:m.target.effect}:{})
  };
}

export function observedFlame(m,panel){
  if(!panel||typeof panel!=='object'||Array.isArray(panel))return null;
  const stats=flamePanelStats(m);
  if(Object.entries(panel).some(([key,v])=>!Object.hasOwn(stats,key)||!Number.isFinite(v)||v<0||
    v>(key==='crit'||key==='affliction'?100:10000)))return null;
  if(!Object.keys(panel).length)return m;
  const x={...m.pools},b=m.buffs,t={...m.target};
  const ignite=m.ignite?{...m.ignite}:null;
  const magi=m.magi.map(z=>({...z}));
  if(panel.damage!==undefined)x.increase+=panel.damage-stats.damage;
  if(panel.origin!==undefined){
    // The displayed common origin already includes the additional-effect
    // multiplier. Each linked Magus retains its own support bonuses.
    const delta=pct(panel.origin)-b.originScale;
    const fire=b.fireScale?1+delta/b.fireScale:1;
    const thunder=b.thunderScale?1+delta/b.thunderScale:1;
    const change=(v,scale)=>pct((v??0)*scale)/pct(v??0);
    const fireRatio=change(b.originFire,fire);
    const common=change(b.damage,thunder)*fireRatio;
    x.aura*=common;
    x.critRating+=(b.crit??0)*(fire-1)*pct(x.critBonus);
    x.rateMore*=change(b.cast,thunder);
    if(ignite?.damage)ignite.damage*=common;
    for(const magus of magi)if(magus.type==='fire')magus.damage*=fireRatio;
  }
  x.critChance=panel.crit===undefined?Math.min(1,Math.max(0,x.critRating/10000)):panel.crit/100;
  x.criticalPart=x.critChance*x.critDamage/100*pct(m.links.critical??0);
  if(panel.castMore!==undefined)x.rateMore=pct(panel.castMore);
  if(panel.affliction!==undefined){
    if(ignite?.damage)ignite.damage*=pct(t.affliction*panel.affliction)/pct(t.affliction*t.effect);
    t.effect=panel.affliction;
    if(t.taken!==null)t.taken=t.affliction>0?Math.min(t.magma[1],t.magma[0]*t.effect):0;
    if(t.conversion!==null)t.conversion=65*t.affliction/100*t.effect;
  }
  const profile=m.profile?{...m.profile,bottles:m.profile.bottles.map(z=>({...z}))}:null;
  return {...m,pools:x,target:t,profile,ignite,magi};
}
