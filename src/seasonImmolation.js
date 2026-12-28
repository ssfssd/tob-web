import {SS14_CARDS_EN} from './data/ss14Cards.en.generated.js';
import {GRANTED_FLAME,IMMOLATING_AMULET} from './seasonCurrentDatabase.js';
import {seasonOverlevelDamageMultiplier} from './seasonSkillLevels.js';
import {boundBlessingStacks} from './seasonBlessings.js';
import {logReviewRows} from './seasonLogReview.js';
import {FLAME,verifiedFlame} from './seasonImmolationSkill.js';
import {immolationSources} from './seasonImmolationSources.js';
import {linkedImmolation,immolationBuffs} from './seasonImmolationBuffs.js';
import {licoriceProfile,licoriceWindows,bottleBonuses} from './seasonLicoriceCycle.js';

const pct=n=>1+n/100;
const sum=xs=>xs.reduce((acc,x)=>acc+x,0);
const average=([lo,hi])=>(lo+hi)/2;
const clamp=n=>Math.min(1,Math.max(0,n));
const finite=Number.isFinite;

function resolveBlessings(build,p,links){
  // Duplicated slate talent 10060300 is explicitly capped at one. When the
  // regular path rejects all copies, count one, never one per rejected row.
  const slate=p.slate(10060300);
  const included=p.rows.filter(r=>r.group==='divinity'&&r.receipt.sourceRecordKey==='data-id:10060300:regular')
    .some(r=>r.effects.some(e=>e.stat==='max_tenacity_blessing_stacks'));
  const tenacity=p.add('max_tenacity_blessing_stacks')+p.stat('tenacity')+(included?0:slate);
  const shared=p.options('sharedCap').length>0;
  const caps={Focus:4+p.add('max_focus_blessing_stacks')+(shared?tenacity:0),
    Tenacity:4+tenacity,Agility:4+p.add('max_agility_blessing_stacks')};
  const total=sum(Object.values(caps));
  const selected=boundBlessingStacks(build);
  const recovery=p.sum('cooldown_recovery_speed')+p.stat('recovery')+(links.cooldown??0);
  const returnPct=Math.min(100,Math.max(0,FLAME.returnPerRecovery*recovery));
  const [threshold,interval]=p.options('trigger')[0]??[FLAME.threshold,FLAME.interval];
  const ready=total>=threshold;
  const applied=selected??{Focus:caps.Focus,Tenacity:caps.Tenacity};
  const invalid=Object.keys(build.ss14Inputs.blessings??{}).length>0&&!selected||Object.entries(applied).some(([k,v])=>v>caps[k])
    ||Object.values(caps).some(n=>!Number.isInteger(n)||n<0||n>100);
  const consumed=applied.Focus+applied.Tenacity;
  const verifiedTrigger=shared&&p.options('grant').length===1&&p.options('trigger').length===1;
  if(!verifiedTrigger)p.missing('목걸이의 실제 옵션과 침식 여부');
  if(!ready)p.missing('목걸이의 축복 최대치 발동 조건');
  if(returnPct<100)p.missing('시전 후 부족한 축복의 추가 획득 경로');
  if(invalid||!consumed)p.missing('소모할 축복 중첩을 확인하세요.');
  return {caps,total,threshold,interval,selected:!!selected,applied,consumed,returnPct,recovery,
    ready,verifiedTrigger,invalid:invalid||!consumed,canSustain:verifiedTrigger&&ready&&!invalid&&consumed>0&&returnPct>=100};
}

// Only the original cold pool gains cold modifiers. Converted damage also
// receives fire modifiers, but elemental, spell and generic bonuses apply once.
function hitPools(p,marks,links,buffs,level){
  const {Focus:focus,Tenacity:tenacity,Agility:agility}=marks.applied;
  const base=FLAME.perStack*marks.consumed;
  const conditional=p.options('intCold').filter(([min])=>p.int.contribution>=min);
  const addedCold=sum(conditional.map(([,lo,hi])=>average([lo,hi])))+(links.added?average(links.added):0);
  const addedFire=sum(p.options('addedFire').map(average));
  const efficiency=FLAME.addedEffectiveness/100;
  const fromCold=base+efficiency*addedCold,fromFire=efficiency*addedFire;
  const perTenacity=kind=>sum(p.options(kind).map(([amount,limit])=>amount*Math.min(limit,tenacity)));
  const coldMore=pct(p.stat('focusCold')*focus)*pct(perTenacity('tenacityCold'))*p.mult('cold_damage');
  const increase=p.sum('damage','spell_damage','elemental_damage','fire_damage','area_damage','hit_damage')
    +p.stat('spell')+perTenacity('tenacityFire')+(focus?10*p.talent(30060400):0);
  const coldIncrease=p.sum('cold_damage');
  const attributeBonus=sum([p.str,p.int].filter(a=>a.rate).map(a=>Number(a.rate)*a.contribution));
  const overlevel=seasonOverlevelDamageMultiplier(level);
  const overload=links.overload?links.overload[0]*Math.min(links.overload[1],focus):0;
  const blessing=pct(5*focus)*pct(2*(agility??0))*pct(p.slate(12001300)?8*tenacity:0)
    *pct(3*focus*p.talent(31001100))*pct(overload);
  const equipment=p.options('tenacity').reduce((n,[,amount])=>amount===undefined?n:n*pct(amount),1);
  const skillMore=overlevel*pct(attributeBonus)*p.mult('damage','spell_damage','fire_damage','elemental_damage','area_damage','hit_damage')
    *pct(links.fire??0)*pct(links.weakness??0)*blessing*equipment;
  const critRating=(FLAME.criticalRating+(buffs.crit??0)+p.add('critical_strike_rating')+p.add('spell_critical_strike_rating'))
    *pct(p.sum('critical_strike_rating','spell_critical_strike_rating','fire_skill_critical_strike_rating')+p.stat('critPct'));
  const critChance=clamp(critRating/10000);
  const critDamage=150+p.stat('critDmg')+p.sum('critical_strike_damage','spell_critical_strike_damage','fire_skill_critical_strike_damage')
    +focus*(p.stat('focusCrit')+5*(p.talent(31070200)+p.slate(31070200)));
  const doubleChance=clamp((p.stat('double')+p.sum('double_damage_chance'))/100);
  const critical=(1-critChance+critChance*critDamage/100*pct(links.critical??0))*(1+doubleChance);
  const rateBonus=p.stat('cast')+p.sum('cast_speed','attack_and_cast_speed')+4*(agility??0)+(focus?4*p.talent(31060200):0);
  const rateMore=p.mult('cast_speed','attack_and_cast_speed')*pct(buffs.cast??0);
  const aura=pct(buffs.spell??0)*pct(buffs.damage??0)*pct(buffs.originFire??0);
  return {base,addedCold,addedFire,fromCold,fromFire,coldMore,increase,coldIncrease,attributeBonus,overlevel,
    skillMore,critRating,critChance,critDamage,doubleChance,critical,rateBonus,rateMore,aura,blessing};
}

function targetFactors(build,p,links){
  const enemy=build.ss14Inputs.dps?.enemy;
  const defense=finite(enemy?.armor)&&enemy.armor>=0&&finite(enemy?.fire);
  const armorPen=p.stat('armorPen')+p.sum('armor_damage_mitigation_penetration');
  const armor=defense?1-.6*Math.min(.8,enemy.armor/(.9*enemy.armor+30000))+armorPen/100:null;
  const magma=p.options('magma')[0];
  const affliction=finite(enemy?.affliction)?Math.min(100,Math.max(0,enemy.affliction)):magma?.[0];
  const effect=pct(p.sum('affliction_effect')+p.stat('affliction'))*pct(links.cataclysm??0);
  const fraction=finite(affliction)?affliction/100*effect:null;
  const taken=magma&&finite(fraction)?Math.min(magma[2],magma[1]*fraction):null;
  const conversion=p.talent(13001400)&&finite(fraction)?65*fraction:null;
  const resShift=affliction===100?8*p.slate(52050200):0;
  const resPen=p.sum('fire_penetration','elemental_resistance_penetration','spell_elemental_penetration','spell_elemental_resistance_penetration');
  const life=8*p.talent(62070200);
  if(!defense)p.missing('적 아머 또는 화염 저항');
  if(!finite(affliction)&&p.talent(13001400))p.missing('대상의 심화 수치');
  return {defense,armor,armorPen,affliction,effect,taken,conversion,resShift,resPen,life,
    fire:enemy?.fire,enemyArmor:enemy?.armor,extra:magma&&affliction===100?p.options('cataclysm')[0]?.[1]:undefined};
}

function phaseHit(model,phase,{ignite=true,curse=false}={}){
  const {profile,links,marks,pools:x,target:t,buffs}=model;
  const elixir=bottleBonuses(profile,phase,links.infiltration??0);
  const rate=Math.min(30,pct(x.rateBonus+elixir.cast)*x.rateMore/marks.interval);
  const cold=x.fromCold*pct(x.increase+x.coldIncrease+elixir.damage)*x.coldMore;
  const fire=x.fromFire*pct(x.increase+elixir.damage);
  const before=(cold+fire)*x.skillMore*x.aura*x.critical*pct(elixir.more);
  const resistance=t.defense?t.fire-t.resShift-t.resPen-elixir.penetration:null;
  // Manually repeating Scorch does not imply it was prepared by Smelling Salts.
  const curseLevel=curse?2:phase?.curse;
  const curseMult=curseLevel&&buffs.curse?pct(buffs.curse*pct(curse?elixir.curse:0))
    *pct(curseLevel===2?buffs.deep??0:0):1;
  const taken=pct(t.taken??0)*pct(t.extra??0)*pct(ignite?t.conversion??0:0)*pct(elixir.infiltration)*pct(t.life)*curseMult;
  const hit=t.defense?before*t.armor*pct(-resistance)*taken:null;
  return {rate,before,hit,resistance,elixir,curseMult,taken,preDps:before*rate,dps:hit!==null?hit*rate:null};
}

function weighted(model,windows,flags){
  if(!windows)return null;
  const values=windows.map(phase=>({phase,hit:phaseHit(model,phase,flags)}));
  const seconds=sum(windows.map(w=>w.seconds));
  const mean=key=>values.every(x=>finite(x.hit[key]))?sum(values.map(x=>x.hit[key]*x.phase.seconds))/seconds:null;
  const portion=test=>sum(windows.filter(test).map(w=>w.seconds))/seconds;
  return {seconds,rate:mean('rate'),dps:mean('dps'),preDps:mean('preDps'),uptime:portion(w=>w.active.length),
    both:portion(w=>w.active.length===2),aroma:portion(w=>w.aroma),activeAroma:portion(w=>w.aroma&&w.active.length),
    infiltration:portion(w=>w.infiltrated),scorch:portion(w=>w.curse>0),deep:portion(w=>w.curse===2)};
}

export function compareImmolationMeasurement(model,measured,seconds=60,scenario='normal'){
  if(!finite(model?.dps)||!(measured>0&&finite(measured))||!finite(seconds)||seconds<1||seconds>300)return null;
  const timeline=model.timed?model.profile:null;
  let forecast;
  if(scenario==='scorch'&&model.repeated)forecast=weighted(model,licoriceWindows(timeline,seconds,model.buffs));
  else if(scenario==='unignited'&&model.unignited)
    forecast=weighted(model,licoriceWindows(timeline,seconds),{ignite:false})??model.unignited;
  else if(scenario==='off')forecast=model.off;
  else if(scenario==='normal')forecast=timeline?weighted(model,licoriceWindows(timeline,seconds)):model.off;
  if(!finite(forecast?.dps))return null;
  return {measured,seconds,estimate:forecast.dps,difference:forecast.dps-measured,
    percent:(forecast.dps-measured)*100/measured};
}

export function calculateImmolation(build,report){
  const slot=build.skills?.active?.[0],input=build.ss14Inputs;
  const card=SS14_CARDS_EN.records[GRANTED_FLAME];
  if(slot?.skillId!==GRANTED_FLAME||slot.level!==FLAME.baseLevel||build.patchSnapshot?.season!=='SS14'||
     build.gear?.slots?.[4]?.itemId!==IMMOLATING_AMULET||input?.skills?.[0]?.itemId!==GRANTED_FLAME||
     input.skills[0].sourcePageSha256!==FLAME.sourcePageSha256||!verifiedFlame(card)||
     input.gear?.[4]?.itemId!==IMMOLATING_AMULET||input.gear[4].sourcePageSha256!==FLAME.sourcePageSha256)return null;
  const p=immolationSources(build,report);
  const level=slot.level+p.skillLevel(card,0);
  const links=linkedImmolation(p);
  const marks=resolveBlessings(build,p,links);
  const head={level,marks,links,scope:'immolation-hit',supported:false,perStack:FLAME.perStack};
  if(marks.invalid||!Number.isInteger(level)||level<20||level>60)return {...head,gaps:[...p.gaps,'축복 수와 계산 레벨을 확인하세요.']};
  const buffs=immolationBuffs(p);
  const pools=hitPools(p,marks,links,buffs,level);
  const target=targetFactors(build,p,links);
  const profile=licoriceProfile(build,p);
  const model={...head,buffs,pools,target,profile};
  const off=phaseHit(model);
  const windows=licoriceWindows(profile);
  const timed=weighted(model,windows);
  const repeated=buffs.cycle&&buffs.duration&&buffs.curse?
    weighted(model,licoriceWindows(timed?profile:null,60,buffs)):null;
  const peak=windows?.filter(z=>z.active.length).sort((a,b)=>Number(b.aroma)-Number(a.aroma)
    ||b.active.length-a.active.length||b.recent-a.recent)[0]??{active:profile?.bottles??[]};
  const on=profile?phaseHit(model,peak):null;
  const cursed=buffs.curse?phaseHit(model,peak,{curse:true}):null;
  const unignited=target.conversion?(weighted(model,windows,{ignite:false})??phaseHit(model,null,{ignite:false})):null;
  const result=timed??off;
  const groups=logReviewRows(build).filter(g=>!g.confirmed).map(g=>g.label);
  return {...model,off,on,cursed,repeated,timed,unignited,groups,gaps:[...p.gaps],
    effectCount:p.effectCount,optionCount:p.gear.length,
    dps:marks.canSustain&&finite(result.dps)&&result.dps>0?result.dps:null,
    preDps:marks.canSustain&&finite(result.preDps)&&result.preDps>0?result.preDps:null,
    supported:true};
}
