import { FIREBIRD_BARRIER_BURST_SKILL_ID as skillId, FIREBIRD_NECKLACE_ITEM_ID as necklace, firebirdGrantLevel } from './skillRuntimeModel.js';
import { observedTimeList } from './seasonChargeTimeline.js';
import { BARRIER_CLOCK_FIELDS, FIREBIRD_COOLDOWN, barrierSourceGroups, barrierTimeline } from './seasonBarrierTimeline.js';
import { skillClockEffects } from './seasonMediumTriggers.js';
import { seasonEffectLevelBonus, seasonGearLevelBonus, seasonOverlevelDamageMultiplier, seasonOverlevelEffects, seasonRevelationLevelBonus } from './seasonSkillLevels.js';

// SS14 skill stone 1750 → graph 841792 → damage 481. P1 reads resource 23,
// written from Barrier (10) on gain by affix 322245. P2 is 75 on rows 1–20.
// Stone 1751 / damage 483 reads remaining Barrier and is a different skill.
const necklaceHash='6e5024681f98d5a5c975989325546ca721b8a424dd38958a391d4ba2f55c5927';
const card = Object.freeze({
  season:'SS14', sourceRecordKey:'Barrier_Burst', sourceUrl:'https://tlidb.com/en/Necklace_of_Firebird',
  sourcePageSha256:necklaceHash, descriptionUrl:'https://tlidb.com/ko/Barrier_Burst',
  graphSha256:'dd549656a1035f61a597817fd2e830042beb1b9e30e4f89324ef8e205242a06d',
  damageSha256:'ded62be13e6328d7f3c5ada1d752fa8b25c4504b0d4b7b511c0f8e7413f99490',
  stone:1750, graph:841792, damage:481, resource:23, percent:75, effectiveness:100, critical:500, cooldown:FIREBIRD_COOLDOWN,
  tags:Object.freeze(['Spell','Fire','Area']), attributes:Object.freeze(['Strength','Intelligence']),
  detail:'주변 적에게 장벽 수치의 일정 비율만큼 주술 화염 대미지를 입힌다.',
});

export const FIREBIRD_FIELDS = Object.freeze({
  ...BARRIER_CLOCK_FIELDS,
  gained: { label:'획득 시 장벽 수치 (보정 후)', min:1, max:1e12 },
  rate: { label:'대상 1명에 실제 폭발 적중 횟수 / 초', min:0.000001, max:1000 },
});

export function validFirebirdObservation(input) {
  const groups=barrierSourceGroups(input?.damageTimes);
  return input !== null && typeof input==='object' && !Array.isArray(input)
    && input.sourcePageSha256===necklaceHash && [20,25].includes(input.grant)
    && Object.keys(input).every(k=>{
      if(k==='sourcePageSha256'||k==='grant')return true;
      if(k.startsWith('attackersAt')){
        const group=groups.find(g=>g.key===k);
        return !!group&&Number.isInteger(input[k])&&input[k]>0&&input[k]<=group.n;
      }
      if(!Object.hasOwn(FIREBIRD_FIELDS,k))return false;
      const def=FIREBIRD_FIELDS[k],value=input[k];
      if(def.times)return !!observedTimeList(value,true,k==='damageTimes'||k==='impactTimes');
      return Number.isFinite(value)&&value>=def.min&&value<=def.max&&(!def.integer||Number.isInteger(value))
        &&(k!=='seconds'||Math.abs(value*1000-Math.round(value*1000))<1e-7);
    });
}

export function editFirebirdObservation(build,field,value) {
  const grant=firebirdGrantLevel(build);
  const inputs=build.ss14Inputs;
  const previous=inputs.dps?.firebird;
  const group=previous?.sameTick===3&&barrierSourceGroups(previous.damageTimes).find(g=>g.key===field);
  if(!grant||inputs.gear?.[4]?.sourcePageSha256!==necklaceHash||!group&&!Object.hasOwn(FIREBIRD_FIELDS,field))
    throw new Error('제련된 새의 목걸이와 장벽 폭발 조건을 확인하세요.');
  const next=previous?.grant===grant ? {...previous} : {grant,sourcePageSha256:necklaceHash};
  if(field==='damageTimes'&&value!==next.damageTimes){
    delete next.sameTick;
    for(const key of Object.keys(next))if(key.startsWith('attackersAt'))delete next[key];
  }
  if(group&&value!==''&&(!Number.isInteger(value)||value<1||value>group.n))
    throw new Error('공격자 수는 해당 시각의 피격 횟수 이하여야 합니다.');
  if(value==='')delete next[field];else next[field]=value;
  if(!validFirebirdObservation(next))throw new Error(FIREBIRD_FIELDS[field]?.times
    ?'0초부터 시각을 쉼표로 구분해 입력하세요. 소수 셋째 자리까지 가능하며 피격·적중 시각만 중복 입력할 수 있습니다.'
    :'장벽 조건의 입력 범위를 확인하세요. 시각은 소수 셋째 자리까지 입력할 수 있습니다.');
  inputs.dps??={version:1,enemy:{},skills:{}};
  if(!Object.keys(FIREBIRD_FIELDS).some(key=>next[key]!==undefined))delete inputs.dps.firebird;
  else inputs.dps.firebird=next;
}

export function bindFirebirdGear(build,slotIndex,record,blockers,rolled=[]) {
  if(slotIndex!==4||record.season!=='SS14'||record.sourcePageSha256!==necklaceHash)return null;
  const grant=firebirdGrantLevel(build);
  const trigger='When you have a Barrier , triggers the Main Skill upon taking damage, then removes Barrier';
  const replacement='Replaces the Main Skill with Lv. '+grant+' Barrier Burst';
  const lines=record.detail.split('\n');
  if(!grant||!lines.includes(trigger)||!lines.includes(replacement))return null;
  const shield=lines.find(line=>['+20 % additional Barrier Shield','+(30–40) % additional Barrier Shield'].includes(line));
  if(!shield)return null;
  const bonus=rolled.find(e=>e.stat==='firebird_barrier_shield'&&e.sourceText===shield&&e.roll?.min===30&&e.roll.max===40);
  const shieldMore=shield.startsWith('+20 ')?20:
    Number.isFinite(bonus?.value)&&bonus.value>=30&&bonus.value<=40?bonus.value:null;
  return {grant,shield,shieldMore,shieldKey:bonus?.roll.key,
    blockers:blockers.filter(b=>![trigger,replacement,shield].includes(b.sourceText))};
}

// SS14 Webbed Arcane Headscarf: 711722112 is the standing interval,
// 985442 is the conditional break, 11470 modifies absorption (6226–6230),
// not the gained size (6225). Do not assume it supplies a general defense
// model, or apply the same rules to similar lines on another item.
export function bindBarrierHeadgear(build,slot,record,blockers,rolled){
  if(slot!==2||!firebirdGrantLevel(build)||build.ss14Inputs?.gear?.[4]?.sourcePageSha256!==necklaceHash
    ||record.season!=='SS14'||record.sourcePageSha256!=='b4282d19693f84e2be7f491f57fb1721cc1d1ed3c1219d23e6cd20118af82634')return null;
  const lines=record.detail.split('\n');
  const source=lines.find(l=>/^Gains Barrier while standing still\. Interval: 0\.[35] s\.$/u.test(l));
  const absorption=lines.find(l=>/^When Max Life is higher than \(1500–2000\) , creates a Barrier that aborbs \((60–65|66–75)\) % damage$/u.test(l));
  const limit=rolled.find(e=>e.stat==='webbed_shield_limit'),count=rolled.find(e=>e.stat==='webbed_break_hits');
  if(!source||!absorption||!limit||!count||limit.sourceText!==count.sourceText)return null;
  return {interval:source.includes('0.3 s') ? 0.3 : 0.5,limit,count,
    blockers:blockers.filter(b=>b.sourceConflict||![source,absorption,limit.sourceText].includes(b.sourceText))};
}

// Keep the stored primary out of buff/curse scans and of manual-cast budgets.
export function firebirdRuntime(build,components) {
  const gear=components.find(c=>c.id===necklace&&c.category==='gear');
  if(gear?.calculations?.length!==1||!gear.calculations[0].firebirdGear)return build;
  // Suppress the stored primary before resolving utility skills and resources.
  for(const c of components.filter(c=>c.category==='skills'&&c.calculations?.some(s=>s.rowIndex===0))){
    c.calculations=c.calculations.filter(s=>s.rowIndex!==0);
    if(!c.calculations.length)components.splice(components.indexOf(c),1);
    else {
      c.reasons=[...new Set(c.calculations.flatMap(s=>s.blockers))];
      c.status=c.reasons.length?'partial':'mapped';
    }
  }
  const [slot,...rest]=build.skills.active;
  const {dps}=build.ss14Inputs;
  return {...build,skills:{...build.skills,active:[{...slot,skillId},...rest]},
    ss14Inputs:{...build.ss14Inputs,dps:{...dps,skills:{...dps?.skills,0:{
      itemId:skillId,sourcePageSha256:card.sourcePageSha256,useShare:0,hitChance:100}}}}};
}

// Replace only the calculation row. The editable main, its rolls and all saved
// conditions remain in the document and resume as soon as the necklace is removed.
export function projectFirebird(build,components,projection,resources) {
  const gear=components.find(c=>c.category==='gear'&&c.id===necklace);
  const source=gear?.calculations?.find(c=>c.slotIndex===4&&c.firebirdGear);
  if(!source||gear.calculations.length!==1)return;
  const {grant,shield,shieldMore,shieldKey}=source.firebirdGear;
  const levelBonus=seasonGearLevelBonus(components,card)+seasonEffectLevelBonus(projection.effects,card)
    +seasonRevelationLevelBonus(build,projection.rows,card);
  const level=grant+levelBonus;
  const input=build.ss14Inputs.dps?.firebird;
  const observation=input?.grant===grant&&validFirebirdObservation(input)?input:{};
  // SS14 buff 350, action 1010: split HP and ES terms. Other shield modifiers
  // require their own binding. A measured final snapshot is never scaled twice.
  const {life,shield:energyShield}=resources??{};
  const baseShield=life>0&&Number.isFinite(energyShield)&&energyShield>=0?(life+energyShield)*.2:null;
  const calculated=baseShield&&Number.isFinite(shieldMore)?baseShield*(1+shieldMore/100):null;
  const gained=observation.gained??calculated;
  const headgear=components.find(c=>c.category==='gear'&&c.calculations?.some(e=>e.barrierHeadgear))
    ?.calculations.find(e=>e.barrierHeadgear)?.barrierHeadgear;
  const links=components.filter(c=>c.category==='supports').flatMap(c=>c.calculations??[]).filter(c=>c.rowIndex===0);
  const timeline=observation.mode?barrierTimeline(observation,headgear,energyShield,
    skillClockEffects(projection,components,links).recovery):null;
  const rate=timeline?timeline.rate:observation.rate;
  const blockers=[];
  if(!Number.isInteger(level)||level<1||level>40)blockers.push('장벽 폭발의 적용 레벨을 확인하세요.');
  if(!gained)blockers.push(shieldMore===null&&shieldKey?'일반 장벽 폭발 · 목걸이의 장벽 방어막 비율을 선택하세요.'
    :'일반 장벽 폭발 · 최대 HP와 최대 보호막을 확인하거나 획득 시 장벽 수치를 입력하세요.');
  // Wait(0.1) delays removal. It is not a cap on observed, successful hits.
  if(timeline?.problem)blockers.push(timeline.problem);
  else if(!Number.isFinite(rate))blockers.push('제련된 새의 목걸이 · 일반 장벽 폭발의 초당 적중 횟수를 입력하거나 피격 시각을 선택하세요.');
  const growth=level>=1&&level<=40?seasonOverlevelDamageMultiplier(level):null;
  const baseHit=gained&&growth?gained*card.percent/100*growth:null;
  const firebird={card,grant,shield,shieldMore,shieldKey,life,energyShield,baseShield,calculated,
    measured:observation.gained!==undefined,level,gained,rate,growth,baseHit,timeline,observation,headgear};
  // Effectiveness belongs to the damage row, not the resource term. Overlevel
  // scaling applies to the combined spell hit once, including added damage.
  const installedSource={graph:card.graph,damageId:card.damage,level:Math.min(20,level),patch:6158164,sha256:card.damageSha256};
  const effects=baseHit?[{stat:'spell-fire-damage',operation:'set',value:gained*card.percent/100,unit:'flat',
    sourceText:'장벽 폭발 · 획득한 장벽의 75%',sourceUrl:card.sourceUrl,installedSource},
    {stat:'added-damage-effectiveness',operation:'set',value:card.effectiveness,unit:'percent',
      sourceText:'장벽 폭발 · 추가 대미지 효율 100%',installedSource},
    ...seasonOverlevelEffects(level)]:[];
  const entry={rowIndex:0,level,baseLevel:grant,levelBonus,firebird,blockers,receipt:card,
    effects,mechanics:[],values:{averageHit:baseHit,baseDps:baseHit&&Number.isFinite(rate)?baseHit*rate:null},damageCapabilities:{hit:true,dot:false}};
  components.push({category:'skills',id:skillId,name:'장벽 폭발',label:'주력 스킬',paths:['skills.active.0.skillId'],
    status:blockers.length?'partial':'mapped',reasons:blockers,calculations:[entry]});
  projection.firebird=firebird;
}
