import {SS14_CARDS_EN} from './data/ss14Cards.en.generated.js';
import {GRANTED_FLAME,IMMOLATING_AMULET} from './seasonCurrentDatabase.js';
import {seasonOverlevelDamageMultiplier} from './seasonSkillLevels.js';
import {boundBlessingStacks} from './seasonBlessings.js';
import {logReviewRows} from './seasonLogReview.js';
import {FLAME,verifiedFlame} from './seasonImmolationSkill.js';
import {immolationSources} from './seasonImmolationSources.js';
import {linkedImmolation,immolationBuffs} from './seasonImmolationBuffs.js';
import {licoriceProfile,licoriceWindows,bottleBonuses,criticalRecharge} from './seasonLicoriceCycle.js';
import {basicMagi,magusRates,flameIgnite,burningRate,ignitionClock} from './seasonFlameSecondary.js';
import {validFlameFollower,followerClock,initialSkill,initialWindows,BLACK_HOLE} from './seasonFlameFollower.js';
import {flameEstimates,CHANT_MORE} from './seasonFlameEstimates.js';
import {activeAffliction,observedFlame,validFlamePanel} from './seasonFlamePanel.js';

const pct=n=>1+n/100;
const sum=xs=>xs.reduce((acc,x)=>acc+x,0);
const average=([lo,hi])=>(lo+hi)/2;
const clamp=n=>Math.min(1,Math.max(0,n));
const finite=Number.isFinite;
// A trigger is scheduled on the first whole simulation frame at or after
// its interval. The player's display refresh rate does not affect this.
const HZ=30;
export const immolationFrames=(interval,castSpeed)=>Math.max(1,Math.ceil(HZ*interval/castSpeed-1e-9));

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
  // 60103 shows global 6007. The 5000002 filter on 101010419 restricts
  // its bonus to the linked skill. Neither changes the amulet's cast timer.
  const globalRecovery=p.sum('cooldown_recovery_speed')+p.stat('recovery');
  const linkedRecovery=links.cooldown??0;
  const recovery=globalRecovery+linkedRecovery;
  const fullRecoveryAt=100/FLAME.returnPerRecovery;
  const returned=speed=>Math.min(100,Math.max(0,FLAME.returnPerRecovery*speed));
  const returnPct=returned(recovery),returnWithoutSupport=returned(globalRecovery);
  const [threshold,interval]=p.options('trigger')[0]??[FLAME.threshold,FLAME.interval];
  const ready=total>=threshold;
  // 403007 restores a fraction of each maximum after every cast. Round
  // each grant down separately. Never shrink the previous cast's grant.
  const grants=rate=>({Focus:Math.floor(caps.Focus*rate/100+1e-9),
    Tenacity:Math.floor(caps.Tenacity*rate/100+1e-9)});
  const restored=grants(returnPct),withoutSupport=grants(returnWithoutSupport);
  const applied=selected??restored;
  const invalid=Object.keys(build.ss14Inputs.blessings??{}).length>0&&!selected||Object.entries(applied).some(([k,v])=>v>caps[k])
    ||Object.values(caps).some(n=>!Number.isInteger(n)||n<0||n>100);
  const consumed=applied.Focus+applied.Tenacity;
  const verifiedTrigger=shared&&p.options('grant').length===1&&p.options('trigger').length===1;
  // A missing roll can itself be a recovery modifier. A fully decoded
  // earlier equipment record is usable, with the existing provenance warning.
  const unknownRecovery=returnPct<100&&(p.audit.unbound||p.audit.known!==p.audit.total||!p.audit.total);
  const shortfall=applied.Focus>restored.Focus||applied.Tenacity>restored.Tenacity;
  if(!verifiedTrigger)p.missing('목걸이의 실제 옵션과 침식 여부');
  if(!ready)p.missing('목걸이의 축복 최대치 발동 조건');
  if(unknownRecovery)p.missing('장비 옵션 누락으로 쿨타임 회복 속도 미확인');
  if(shortfall)p.missing('지정한 축복을 유지할 추가 획득 경로');
  if(invalid||!consumed)p.missing('소모할 축복 중첩을 확인하세요.');
  return {caps,total,threshold,interval,selected:!!selected,applied,consumed,returnPct,recovery,
    globalRecovery,linkedRecovery,returnWithoutSupport,fullRecoveryAt,restored,withoutSupport,unknownRecovery,shortfall,
    ready,verifiedTrigger,invalid:invalid||!consumed,canSustain:verifiedTrigger&&ready&&!invalid&&consumed>0&&!unknownRecovery&&!shortfall};
}

// Only the original cold pool gains cold modifiers. Converted damage also
// receives fire modifiers, but elemental, spell and generic bonuses apply once.
function hitPools(p,marks,links,buffs,level){
  const {morale=0,nightmare=0,reign=0}=p.eternal;
  const {Focus:focus,Tenacity:tenacity,Agility:agility}=marks.applied;
  const base=FLAME.perStack*marks.consumed;
  const conditional=p.options('intCold').filter(([min])=>p.int.contribution>=min);
  const coldAdds=conditional.map(([,lo,hi])=>[lo,hi]);
  if(links.added)coldAdds.push(links.added);
  const fireAdds=p.options('addedFire');
  const efficiency=FLAME.addedEffectiveness/100;
  // 403007 consumes one damage packet (row 1191, 100% effectiveness)
  // per blessing, then resolves one hit. Stacks never create extra crit,
  // recharge or ailment attempts. Keep both endpoints for roll inspection.
  const range=(flat,adds)=>[0,1].map(i=>(flat+efficiency*sum(adds.map(r=>r[i])))*marks.consumed);
  const coldRange=range(FLAME.perStack,coldAdds),fireRange=range(0,fireAdds);
  const addedCold=sum(coldAdds.map(average)),addedFire=sum(fireAdds.map(average));
  const fromCold=average(coldRange),fromFire=average(fireRange);
  const perTenacity=kind=>sum(p.options(kind).map(([amount,limit])=>amount*Math.min(limit,tenacity)));
  const coldMore=pct(p.stat('focusCold')*focus)*pct(perTenacity('tenacityCold'))*p.mult('cold_damage');
  const damageParts={...p.breakdown('damage','spell_damage','area_damage','hit_damage'),
    gear:p.stat('spell'),focus:focus?p.focusDamage:0,morale:4*morale};
  const genericIncrease=sum(Object.values(damageParts));
  const increase=genericIncrease+p.sum('elemental_damage','fire_damage')+perTenacity('tenacityFire');
  const coldIncrease=p.sum('cold_damage');
  const attributeBonus=sum([p.str,p.int].filter(a=>a.rate).map(a=>Number(a.rate)*Math.floor(a.contribution+1e-8)));
  const overlevel=seasonOverlevelDamageMultiplier(level);
  const overload=links.overload?links.overload[0]*Math.min(links.overload[1],focus):0;
  const commonBlessing=pct(5*focus)*pct(2*(agility??0))*pct(p.slate(12001300)||p.talent(12001300)?8*tenacity:0)
    *pct(overload);
  const blessing=commonBlessing*pct(focus*p.focusSpellPerStack);
  const equipment=p.options('tenacity').reduce((n,[,amount])=>amount===undefined?n:n*pct(amount),1);
  const genericMore=commonBlessing*equipment*1.1**reign;
  const skillMore=overlevel*pct(attributeBonus)*p.mult('damage','spell_damage','fire_damage','elemental_damage','area_damage','hit_damage')
    *pct(links.fire??0)*pct(links.weakness??0)*blessing*equipment*1.1**reign;
  const critBonus=p.sum('critical_strike_rating','spell_critical_strike_rating','fire_skill_critical_strike_rating')+p.stat('critPct')+2*nightmare;
  const critRating=(FLAME.criticalRating+(buffs.crit??0)+p.add('critical_strike_rating')+p.add('spell_critical_strike_rating'))*pct(critBonus);
  const critChance=clamp(critRating/10000);
  const critDamage=150+p.stat('critDmg')+p.sum('critical_strike_damage','spell_critical_strike_damage','fire_skill_critical_strike_damage')
    +focus*(p.stat('focusCrit')+p.focusCritPerStack)+nightmare;
  const doubleChance=clamp((p.stat('double')+p.sum('double_damage_chance'))/100);
  const criticalPart=critChance*critDamage/100*pct(links.critical??0);
  const critical=(1-critChance+criticalPart)*(1+doubleChance);
  const rateBonus=p.stat('cast')+p.sum('cast_speed','attack_and_cast_speed')+4*(agility??0)+(focus?p.focusCast:0)+morale;
  const rateMore=p.mult('cast_speed','attack_and_cast_speed')*pct(buffs.cast??0);
  const aura=pct(buffs.spell??0)*pct(buffs.damage??0)*pct(buffs.originFire??0);
  return {base,addedCold,addedFire,coldRange,fireRange,fromCold,fromFire,coldMore,increase,coldIncrease,attributeBonus,overlevel,
    skillMore,damageParts,genericIncrease,critBonus,critRating,critChance,critDamage,doubleChance,critical,criticalPart,rateBonus,rateMore,aura,blessing,genericMore};
}

function targetFactors(build,p,links,buffs){
  const enemy=build.ss14Inputs.dps?.enemy;
  const defense=finite(enemy?.armor)&&enemy.armor>=0&&finite(enemy?.fire);
  const armorPen=p.stat('armorPen')+p.sum('armor_damage_mitigation_penetration');
  const armorReduction=defense ? .6*Math.min(.8,enemy.armor/(.9*enemy.armor+30000)) : null;
  const armor=defense?1-armorReduction+armorPen/100:null;
  const magma=p.options('magma')[0];
  const effectParts={...p.breakdown('affliction_effect'),gear:p.stat('affliction')};
  const effectBonus=sum(Object.values(effectParts));
  // 13523221 refreshes buff 11730 for four seconds. Its 8665442 adds
  // field 2006467 once, not once per hit, and does not modify 5724.
  const idleGain=p.afflictionGain,recentGain=links.perSecond??0;
  const gain=idleGain+recentGain;
  const loss=magma?Math.floor(Math.max(0,effectBonus)/10)*magma[3]:0;
  const manual=finite(enemy?.affliction);
  const affliction=manual?Math.min(100,Math.max(0,enemy.affliction)):magma?.[0];
  if(!manual&&magma&&(gain+loss<0||affliction<100))p.missing('심화가 초기값에서 변하는 구간의 실측 중첩');
  // The penalty reads additive effect only. Additional effect multiplies
  // benefit per point, without increasing Magmaskull's loss per second.
  const effectMore=p.afflictionMore*pct(links.cataclysm??0);
  const effect=pct(effectBonus)*effectMore;
  const fraction=finite(affliction)?affliction/100*effect:null;
  // Affix 16021013 checks the affliction status, then scales by effect.
  // Only True Flame (863429) reads the number of affliction points.
  const taken=magma&&finite(fraction)?(affliction>0?Math.min(magma[2],magma[1]*effect):0):null;
  const trueFlame=p.talent(13001400)||p.slate(13001400);
  const conversion=trueFlame&&finite(fraction)?65*fraction:null;
  const resShift=affliction===100?8*(p.talent(52050200)+p.slate(52050200)):0;
  const resPen=p.sum('fire_penetration','elemental_resistance_penetration','spell_elemental_penetration','spell_elemental_resistance_penetration');
  const life=8*p.talent(62070200);
  const frail=p.talent(31070400)||p.slate(31070400)||buffs.prismExtra?15:0;
  if(!defense)p.missing('적 아머 또는 화염 저항');
  if(!finite(affliction)&&trueFlame)p.missing('대상의 심화 수치');
  return {defense,armor,armorReduction,armorPen,affliction,manual,gain,loss,effect,taken,conversion,resShift,resPen,life,frail,
    effectParts,effectBonus,effectMore,idleGain,recentGain,
    magma:magma?.slice(1,3),fire:enemy?.fire,enemyArmor:enemy?.armor,extra:magma&&affliction===100?p.options('cataclysm')[0]?.[1]:undefined};
}

const castMultiplier=(x,elixir)=>pct(x.rateBonus+elixir.cast)*x.rateMore;

function phaseHit(model,phase,{ignite=!!model.ignite,curse=false,frail=true}={}){
  const {profile,links,marks,pools:x,target:t,buffs}=model;
  const elixir=bottleBonuses(profile,phase,links.infiltration??0);
  const castSpeed=castMultiplier(x,elixir);
  const frames=immolationFrames(marks.interval,castSpeed),rate=HZ/frames;
  const cold=x.fromCold*pct(x.increase+x.coldIncrease+elixir.damage)*x.coldMore;
  const fire=x.fromFire*pct(x.increase+elixir.damage);
  const critical=(1-x.critChance+x.criticalPart*elixir.critical)*(1+x.doubleChance);
  const before=(cold+fire)*x.skillMore*x.aura*critical*pct(elixir.more)*elixir.extra;
  const resistance=t.defense?t.fire-t.resShift-t.resPen-elixir.penetration:null;
  // Manually repeating Scorch does not imply it was prepared by Smelling Salts.
  const curseLevel=curse?2:phase?.curse;
  const deepMult=pct(curseLevel===2?buffs.deep??0:0);
  const curseMult=curseLevel&&buffs.curse?pct(buffs.curse*pct(curse?elixir.curse:phase?.transfer??0))*deepMult:1;
  const taken=pct(t.taken??0)*pct(t.extra??0)*pct(ignite?t.conversion??0:0)*pct(elixir.infiltration)*pct(t.life)*curseMult*pct(elixir.spore);
  const hit=t.defense?before*t.armor*pct(-resistance)*taken*pct(frail?t.frail:0):null;
  return {rate,frames,castSpeed,before,hit,resistance,elixir,curseMult,deepMult,taken,critical,cold,fire,preDps:before*rate,dps:hit!==null?hit*rate:null};
}

function chargeFromHits(model){
  const {profile,pools}=model;
  if(!profile)return;
  const affected=profile.bottles.filter(b=>b.ingredients.some(r=>r.husk));
  if(!affected.length)return;
  const passive=new Map(affected.map(b=>[b,b.passiveCharge??=b.charge]));
  let rate=phaseHit(model).rate;
  for(let i=0;i<5;i++){
    for(const b of affected){
      const {husk}=b.ingredients.find(r=>r.husk);
      b.procs=criticalRecharge(rate,pools.critChance,husk.interval);
      b.charge=passive.get(b)+husk.value*b.procs;
      b.period=b.charge>0?Math.max(.5,b.netCost/b.charge):null;
    }
    const windows=licoriceWindows(profile);
    const updated=windows&&sum(windows.map(w=>phaseHit(model,w).rate*w.seconds))/60;
    if(!updated||Math.abs(rate-updated)<.00001)return;
    rate=updated;
  }
}

function snapshot(model,phase,flags){
  const hit=phaseHit(model,phase,flags);
  const perMagus=magusRates(model,hit),magusDps=sum(perMagus);
  const igniteDps=flags?.ignite===false?null:burningRate(model.ignite,hit);
  const directDps=hit.dps;
  const dps=finite(directDps)?directDps+magusDps+(igniteDps??0):null;
  return {...hit,dps,directDps,magusDps,perMagus,igniteDps};
}

// Schedule once per cast. A change in speed cannot restart an interval
// already in progress. A completed frame exactly at the end still counts.
function scheduledHits(model,windows){
  const hits=[];
  let frame=0,end=0;
  for(const w of windows){
    end+=w.seconds;
    const speed=castMultiplier(model.pools,bottleBonuses(model.profile,w,0));
    const frames=immolationFrames(model.marks.interval,speed);
    if(!frame)frame=frames;
    while(frame/HZ<end-1e-9||w===windows.at(-1)&&frame/HZ<=end+1e-9){
      hits.push(frame/HZ);
      frame+=frames;
    }
  }
  return hits;
}

function timedWindows(model,seconds,repeat,events,profile=model.profile){
  const options={...events,ordered:true};
  if(options.hits===undefined&&profile?.bottles.some(b=>b.infiltration)){
    // Infiltration changes damage, never cast speed. Resolve the trigger
    // clock first, then use the same on-hit rule as a supplied timeline.
    const initial=licoriceWindows(profile,seconds,repeat,{...options,hits:[]});
    if(!initial)return null;
    options.hits=scheduledHits(model,initial).filter(at=>at<seconds);
  }
  return licoriceWindows(profile,seconds,repeat,options);
}

// Only the direct hit consumes a trigger. Ailment and minion rates integrate
// over wall time, including short intervals with no player hits.
function weighted(model,windows,{ignite=true,hits,events,excludeFollower=false}={}){
  if(!windows)return null;
  const seconds=sum(windows.map(w=>w.seconds));
  const clock=ignite&&model.ignite?ignitionClock(model.ignite):null;
  const useFollower=model.follower&&!excludeFollower;
  const initial=useFollower?initialSkill(model.estimates):0;
  const follower=useFollower?followerClock(model.follower,seconds,events,model.estimates?.chant,initial):null;
  if(useFollower&&!follower)return null;
  const perMagus=model.magi.map(()=>0);
  const automatic=hits===undefined;
  hits??=scheduledHits(model,windows);
  const phases=initialWindows(windows,follower?.holes,initial);
  const active=initial?activeAffliction(model):model;
  const stacks={spread:0,beam:0,capped:0};
  let end=0,count=0,pre=0,damage=0,dot=0,burning=0,boosted=0;
  for(const w of phases){
    end+=w.seconds;
    const phase=w.blackHole?active:model;
    const incoming=w.paralyzed?pct(BLACK_HOLE.taken):1;
    const h=phaseHit(phase,w,{ignite:false,frail:false});
    magusRates(phase,h).forEach((rate,index)=>{perMagus[index]+=rate*incoming*w.seconds/seconds;});
    let at=hits[count];
    let area=0;
    while(at<end-1e-9||automatic&&w===phases.at(-1)&&at<=seconds+1e-9){
      if(clock)area+=clock.advance(at);
      const prior=clock?clock.strike():0;
      boosted+=prior;
      const effect=follower?.(at,stacks);
      const spell=effect?.spell??1;
      // Frail is inflicted by spell damage. The opening hit has not applied it yet.
      damage+=h.hit*pct(prior*(phase.target.conversion??0))*spell*(effect?.beam??1)*pct(count?phase.target.frail:0)*incoming;
      pre+=h.before*spell;
      count++;
      at=hits[count];
    }
    if(clock){
      area+=clock.advance(end);
      burning+=area;
      dot+=area*burningRate(phase.ignite,h)*incoming;
    }
  }
  if(count!==hits.length||!count)return null;
  const directDps=model.target.defense?damage/seconds:null;
  const igniteDps=clock&&finite(model.ignite.damage)?dot/seconds:null;
  const magusDps=sum(perMagus);
  const dps=finite(directDps)?directDps+magusDps+(igniteDps??0):null;
  const portion=test=>sum(windows.filter(test).map(w=>w.seconds))/seconds;
  const coverage=key=>clamp(sum(phases.filter(w=>w[key]).map(w=>w.seconds))/seconds);
  return {seconds,rate:count/seconds,dps,directDps,igniteDps,perMagus,magusDps,preDps:pre/seconds,
    ...(follower?{spreadStacks:stacks.spread/count,beamStacks:stacks.beam/count}:{}),
    ...(follower?.spreadCapAt!==undefined?{spreadCapAt:follower.spreadCapAt,spreadCapHits:stacks.capped/count}:{}),
    ...(follower?.bursts?{burstCount:follower.bursts.length}:{}),
    ...(initial?{blackHoleUptime:coverage('blackHole'),paralysisUptime:coverage('paralyzed'),blackHoleCasts:follower.holes.length}:{}),
    hit:finite(directDps)?damage/count:null,ignited:clock?burning/seconds:null,ignitedHits:clock?boosted/count:null,
    uptime:portion(w=>w.active.length),
    both:portion(w=>w.active.length===2),aroma:portion(w=>w.aroma),activeAroma:portion(w=>w.aroma&&w.active.length),
    infiltration:portion(w=>w.infiltrated),scorch:portion(w=>w.curse>0),deep:portion(w=>w.curse===2)};
}

const bare=seconds=>[{start:0,seconds,active:[],recent:0,aroma:false,infiltrated:false,curse:0}];

function withoutChant(model){
  if(!model.estimates?.chant)return model;
  const pools={...model.pools,...model.beforeChant};
  const profile=model.profile?{...model.profile,bottles:model.profile.bottles.map(b=>({...b}))}:null;
  const target={...model.target};
  delete target.activeEffect;
  const copy={...model,pools,profile,target,estimates:{...model.estimates,chant:false}};
  chargeFromHits(copy);
  return copy;
}

export function forecastImmolation(model,seconds=60,scenario='normal',events){
  if(!finite(model?.dps)||!finite(seconds)||seconds<1||seconds>300)return null;
  if(scenario==='noFollower')model=withoutChant(model);
  if(events?.panel!==undefined){
    const observed=observedFlame(model,events.panel);
    if(!observed)return null;
    if(observed!==model)chargeFromHits(observed);
    model=observed;
  }
  const timeline=model.timed?model.profile:null;
  if(scenario==='scorch'&&!model.repeated||scenario==='unignited'&&!model.unignited||
     scenario==='noFollower'&&!model.follower||!['normal','unignited','scorch','noCurse','off','noFollower'].includes(scenario))return null;
  const repeat=scenario==='scorch'?model.buffs:scenario==='noCurse'||scenario==='off'?null:model.prepare;
  // Observed timing is a diagnostic. No measured damage enters the forecast.
  const hits=events?.hits;
  if(hits!==undefined&&(!Array.isArray(hits)||!hits.length||hits.length>seconds*30
    ||hits.some((t,i)=>!finite(t)||t<0||t>=seconds||i>0&&t<=hits[i-1])))return null;
  const windows=scenario!=='off'&&(timeline||repeat)?timedWindows(model,seconds,repeat,events,timeline):bare(seconds);
  return weighted(model,windows,{ignite:scenario!=='unignited',hits,events,excludeFollower:scenario==='noFollower'});
}

export function compareImmolationMeasurement(model,measured,seconds=60,scenario='normal',events){
  if(!(measured>0&&finite(measured)))return null;
  const forecast=forecastImmolation(model,seconds,scenario,events);
  if(!finite(forecast?.dps))return null;
  return {measured,seconds,estimate:forecast.dps,difference:forecast.dps-measured,rate:forecast.rate,hit:forecast.hit,
    ...(forecast.spreadCapAt!==undefined?{spreadCapAt:forecast.spreadCapAt,spreadStacks:forecast.spreadStacks,
      spreadCapHits:forecast.spreadCapHits,burstCount:forecast.burstCount}:{}),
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
  if(marks.invalid||!Number.isInteger(level)||level<20||level>60)return {...head,dps:null,gaps:[...p.gaps,'축복 수와 계산 레벨을 확인하세요.']};
  const estimates=flameEstimates(build);
  const buffs=immolationBuffs(p,estimates);
  const pools=hitPools(p,marks,links,buffs,level);
  const target=targetFactors(build,p,links,buffs);
  const profile=licoriceProfile(build,p);
  const model={...head,buffs,pools,target,profile,estimates,gearAudit:p.audit,limits:p.limits,eternal:p.eternal};
  if(validFlameFollower(input.flameFollower))model.follower=input.flameFollower;
  if(estimates.chant){
    if(initialSkill(estimates))target.activeEffect=target.effect*pct(BLACK_HOLE.more);
    model.beforeChant={rateMore:pools.rateMore,skillMore:pools.skillMore};
    pools.rateMore*=pct(CHANT_MORE);
    pools.skillMore*=pct(CHANT_MORE);
  }
  model.magi=basicMagi(build,p,model);
  model.ignite=flameIgnite(p,model);
  chargeFromHits(model);
  const prepare=profile?.prepare&&profile.transfer&&buffs.soleScorch&&buffs.curse&&buffs.duration
    &&profile.bottles.some(b=>b.index===1)?{cycle:profile.prepare,duration:buffs.duration,prepared:true}:null;
  const windows=profile&&timedWindows(model,60,prepare);
  if(validFlamePanel(input.flamePanel)){
    const adjusted=observedFlame({...model,timed:!!windows},input.flamePanel);
    if(adjusted){
      model.panel={...input.flamePanel};
      model.pools=adjusted.pools;
      model.target=adjusted.target;
      model.ignite=adjusted.ignite;
    }else p.missing('현재 빌드와 일치하지 않는 정보창 항목');
  }
  const off={...phaseHit(model),...weighted(model,bare(60))};
  const timed=weighted(model,windows);
  const plain=model.follower?withoutChant(model):null;
  const plainWindows=plain&&plain!==model&&timed?timedWindows(plain,60,prepare):windows;
  const withoutFollower=plain?weighted(plain,plainWindows??bare(60),{excludeFollower:true}):null;
  const noCurse=prepare&&timed?weighted(model,timedWindows(model,60,null)):null;
  const repeated=buffs.cycle&&buffs.duration&&buffs.curse?
    weighted(model,timedWindows(model,60,buffs,undefined,timed?profile:null)):null;
  const peak=windows?.filter(z=>z.active.length).sort((a,b)=>Number(b.aroma)-Number(a.aroma)
    ||b.active.length-a.active.length||b.recent-a.recent||Number(b.infiltrated)-Number(a.infiltrated))[0]??{active:profile?.bottles??[]};
  const on=profile?snapshot(model,{...peak,curse:0}):null;
  const cursed=buffs.curse?snapshot(model,peak,{curse:true}):null;
  const unignited=model.ignite?weighted(model,windows??bare(60),{ignite:false}):null;
  const result=timed??off;
  const groups=logReviewRows(build).filter(g=>!g.confirmed).map(g=>g.label);
  return {...model,off,on,cursed,repeated,timed,noCurse,withoutFollower,prepare:timed?prepare:null,unignited,groups,gaps:[...p.gaps],
    effectCount:p.effectCount,optionCount:p.gear.length,
    dps:marks.canSustain&&finite(result.dps)&&result.dps>0?result.dps:null,
    preDps:marks.canSustain&&finite(result.preDps)&&result.preDps>0?result.preDps:null,
    supported:true};
}
