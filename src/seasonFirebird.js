import { FIREBIRD_BARRIER_BURST_SKILL_ID as skillId, FIREBIRD_NECKLACE_ITEM_ID as necklace, firebirdGrantLevel } from './skillRuntimeModel.js';
import { seasonEffectLevelBonus, seasonGearLevelBonus, seasonOverlevelDamageMultiplier, seasonRevelationLevelBonus } from './seasonSkillLevels.js';

// SS14 skill stone 1750 → graph 841792 → damage 481. P1 reads resource 23,
// written from Barrier (10) on gain by affix 322245. P2 is 75 on rows 1–20.
// Stone 1751 / damage 483 reads remaining Barrier and is a different skill.
const necklaceHash='6e5024681f98d5a5c975989325546ca721b8a424dd38958a391d4ba2f55c5927';
const card = Object.freeze({
  season:'SS14', sourceRecordKey:'Barrier_Burst', sourceUrl:'https://tlidb.com/en/Necklace_of_Firebird',
  sourcePageSha256:necklaceHash, descriptionUrl:'https://tlidb.com/ko/Barrier_Burst',
  graphSha256:'dd549656a1035f61a597817fd2e830042beb1b9e30e4f89324ef8e205242a06d',
  damageSha256:'ded62be13e6328d7f3c5ada1d752fa8b25c4504b0d4b7b511c0f8e7413f99490',
  stone:1750, graph:841792, damage:481, resource:23, percent:75, critical:500,
  tags:Object.freeze(['Spell','Fire','Area']), attributes:Object.freeze(['Strength','Intelligence']),
  detail:'주변 적에게 장벽 수치의 일정 비율만큼 주술 화염 대미지를 입힌다.',
});

export const FIREBIRD_FIELDS = Object.freeze({
  gained: { label:'획득 시 장벽 수치 (보정 후)', min:1, max:1e12 },
  rate: { label:'대상 1명에 실제 폭발 적중 횟수 / 초', min:0.000001, max:1000 },
});

export function validFirebirdObservation(input) {
  return input !== null && typeof input==='object' && !Array.isArray(input)
    && input.sourcePageSha256===necklaceHash && [20,25].includes(input.grant)
    && Object.keys(input).every(k=>{
      if(k==='sourcePageSha256'||k==='grant')return true;
      const def=FIREBIRD_FIELDS[k];
      return Object.hasOwn(FIREBIRD_FIELDS,k)&&Number.isFinite(input[k])&&input[k]>=def.min&&input[k]<=def.max;
    });
}

export function editFirebirdObservation(build,field,value) {
  const grant=firebirdGrantLevel(build);
  const inputs=build.ss14Inputs;
  if(!grant||inputs.gear?.[4]?.sourcePageSha256!==necklaceHash||!Object.hasOwn(FIREBIRD_FIELDS,field))
    throw new Error('제련된 새의 목걸이와 장벽 폭발 조건을 확인하세요.');
  const previous=inputs.dps?.firebird;
  const next=previous?.grant===grant ? {...previous} : {grant,sourcePageSha256:necklaceHash};
  if(value==='')delete next[field];else next[field]=value;
  if(!validFirebirdObservation(next))throw new Error('장벽 획득량과 적중 횟수의 표시 범위를 확인하세요.');
  inputs.dps??={version:1,enemy:{},skills:{}};
  if(next.gained===undefined&&next.rate===undefined)delete inputs.dps.firebird;
  else inputs.dps.firebird=next;
}

export function bindFirebirdGear(build,slotIndex,record,blockers) {
  if(slotIndex!==4||record.season!=='SS14'||record.sourcePageSha256!==necklaceHash)return null;
  const grant=firebirdGrantLevel(build);
  const trigger='When you have a Barrier , triggers the Main Skill upon taking damage, then removes Barrier';
  const replacement='Replaces the Main Skill with Lv. '+grant+' Barrier Burst';
  const lines=record.detail.split('\n');
  if(!grant||!lines.includes(trigger)||!lines.includes(replacement))return null;
  // Input is the final observed shield. Do not amplify it again on discharge.
  const shield=lines.find(line=>['+20 % additional Barrier Shield','+(30–40) % additional Barrier Shield'].includes(line));
  if(!shield)return null;
  return {grant,shield,blockers:blockers.filter(b=>![trigger,replacement,shield].includes(b.sourceText))};
}

// Keep the stored primary out of buff/curse scans and of manual-cast budgets.
export function firebirdRuntime(build,components) {
  const gear=components.find(c=>c.id===necklace&&c.category==='gear');
  if(gear?.calculations?.length!==1||!gear.calculations[0].firebirdGear)return build;
  const [slot,...rest]=build.skills.active;
  const {dps}=build.ss14Inputs;
  return {...build,skills:{...build.skills,active:[{...slot,skillId},...rest]},
    ss14Inputs:{...build.ss14Inputs,dps:{...dps,skills:{...dps?.skills,0:{
      itemId:skillId,sourcePageSha256:card.sourcePageSha256,useShare:0,hitChance:100}}}}};
}

// Replace only the calculation row. The editable main, its rolls and all saved
// conditions remain in the document and resume as soon as the necklace is removed.
export function projectFirebird(build,components,projection) {
  const gear=components.find(c=>c.category==='gear'&&c.id===necklace);
  const source=gear?.calculations?.find(c=>c.slotIndex===4&&c.firebirdGear);
  if(!source||gear.calculations.length!==1)return;
  const {grant,shield}=source.firebirdGear;
  const levelBonus=seasonGearLevelBonus(components,card)+seasonEffectLevelBonus(projection.effects,card)
    +seasonRevelationLevelBonus(build,projection.rows,card);
  const level=grant+levelBonus;
  const input=build.ss14Inputs.dps?.firebird;
  const observation=input?.grant===grant&&validFirebirdObservation(input)?input:{};
  const {gained,rate}=observation;
  const blockers=[];
  if(!Number.isInteger(level)||level<1||level>40)blockers.push('장벽 폭발의 적용 레벨을 확인하세요.');
  if(!gained||!rate)blockers.push('제련된 새의 목걸이 · 일반 장벽 폭발 '+grant+'레벨의 획득 시 장벽 수치와 실제 적중 횟수를 입력하세요. 고급 장벽 폭발의 400%는 적용하지 않습니다.');
  if(rate>=10)blockers.push('장벽 제거 대기 중 재획득·동시 적중 순서는 미지원입니다.');
  const growth=level>=1&&level<=40?seasonOverlevelDamageMultiplier(level):null;
  const baseHit=gained&&growth?gained*card.percent/100*growth:null;
  const firebird={card,grant,shield,level,gained,rate,growth,baseHit};
  const effects=baseHit?[{stat:'spell-fire-damage',operation:'set',value:baseHit,unit:'flat',
    sourceText:'장벽 폭발 · 획득한 장벽의 75%',sourceUrl:card.sourceUrl}]:[];
  const entry={rowIndex:0,level,baseLevel:grant,levelBonus,firebird,blockers,receipt:card,
    effects,mechanics:[],values:{averageHit:baseHit,baseDps:baseHit&&rate?baseHit*rate:null},damageCapabilities:{hit:true,dot:false}};
  for(const c of components.filter(c=>c.category==='skills'&&c.calculations?.some(s=>s.rowIndex===0))){
    c.calculations=c.calculations.filter(s=>s.rowIndex!==0);
    if(!c.calculations.length)components.splice(components.indexOf(c),1);
    else {
      c.reasons=[...new Set(c.calculations.flatMap(s=>s.blockers))];
      c.status=c.reasons.length?'partial':'mapped';
    }
  }
  components.push({category:'skills',id:skillId,name:'장벽 폭발',label:'주력 스킬',paths:['skills.active.0.skillId'],
    status:blockers.length?'partial':'mapped',reasons:blockers,calculations:[entry]});
  projection.firebird=firebird;
}
