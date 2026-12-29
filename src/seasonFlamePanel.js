// Explicitly pinned observations are restricted to two skill attributes.
// Measurements, event times and other temporary comparison fields stay local
// to the comparison form. No total DPS is ever a source of a multiplier.
const pct=v=>1+v/100;
export function validFlamePanel(value){
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length>0&&
    Object.entries(value).every(([key,n])=>Number.isFinite(n)&&(
      key==='damage'&&n>=0&&n<=10000||key==='affliction'&&n>0&&n<=100));
}

// Keep the component sum independent of pinned values. Compare panels
// at the same Elixir state, accounting for Focus lost between fights.
export function flameDamageSources(m){
  const x=m.pools,focus=x.damageParts.focus,active=m.timed?m.profile.extraDamage:0;
  const automatic=Object.values(x.damageParts).reduce((sum,n)=>sum+n,0)+active;
  const applied=x.genericIncrease+active;
  return {focus,active,automatic,applied,delta:applied-automatic};
}

export function flamePanelStats(m){
  const x=m.pools;
  return {
    damage:x.genericIncrease+(m.timed?m.profile.extraDamage:0),
    ...(m.buffs.fireScale||m.buffs.thunderScale?{origin:100*(m.buffs.originScale-1)}:{}),
    crit:x.critChance*100,castMore:100*(x.rateMore-1),
    ...(m.target.conversion!=null||m.target.magma?{affliction:m.target.activeEffect??m.target.effect}:{})
  };
}

// Apply an absolute per-point value to copies. Both a measured panel and
// an active Black Hole replace the base term, never each other twice.
function setAffliction(t,ignite,value){
  if(ignite?.damage)ignite.damage*=pct(t.affliction*value)/pct(t.affliction*t.effect);
  t.effect=value;
  delete t.activeEffect;
  if(t.taken!=null)t.taken=t.affliction>0?Math.min(t.magma[1],t.magma[0]*value):0;
  if(t.conversion!=null)t.conversion=65*t.affliction/100*value;
}

export function activeAffliction(m){
  if(m.target.activeEffect===undefined)return m;
  const target={...m.target},ignite=m.ignite?{...m.ignite}:null;
  setAffliction(target,ignite,target.activeEffect);
  return {...m,target,ignite};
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
  if(panel.damage!==undefined){
    const delta=panel.damage-stats.damage;
    x.increase+=delta;
    x.genericIncrease+=delta;
  }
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
  if(panel.affliction!==undefined)setAffliction(t,ignite,panel.affliction);
  const profile=m.profile?{...m.profile,bottles:m.profile.bottles.map(z=>({...z}))}:null;
  return {...m,pools:x,target:t,profile,ignite,magi};
}
