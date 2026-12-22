import { selectedPrismStat } from './seasonPrismEffects.js';
import { SS14_CARDS_EN } from './data/ss14Cards.en.generated.js';
import { cardHelp } from './seasonLinkedHelp.js';
import { groupDamage } from './seasonImpactGroups.js';
import { hasObservedDarkGate } from './seasonMindInfusion.js';

// The same owner supplies Command to support previews and the minion calculation.
export const MANIACAL_ARMY_ID = "supports-tlidb-com-cn-maniacal-army";
export function seasonObservedCommandSlot(build) {
  const slots = [...(build?.skills?.active ?? []), ...(build?.skills?.passive ?? [])];
  const synthetic = slot => SS14_CARDS_EN.records[slot?.skillId]?.tags?.includes("Synthetic Troop");
  const army = slots.findIndex(slot=>synthetic(slot) && slot.supports?.some(s=>s?.supportId===MANIACAL_ARMY_ID||
    s?.supportId==='supports-ss14-current-synthetic-troop-force-field-magnificent'));
  const darkGate = hasObservedDarkGate(build);
  if (army<0 && !darkGate && (!slots.some(synthetic)||!selectedPrismStat(build,'command_per_second')))return -1;
  const guard = slots.findIndex(slot=>seasonMinionProfile(slot?.skillId)?.kind==="synthetic-troop");
  return guard >= 0 ? guard : army >= 0 ? army : slots.findIndex(synthetic);
}

export function seasonMinionProfile(id, cards = SS14_CARDS_EN) {
  const card = cards.records[id];
  if (card?.season !== "SS14" || card.status !== "collected-preview") return null;
  const detail = card.detail.split("Details\n")[1];
  const actions=summonActionProfile(card);
  if(actions)return actions;
  const basic={
    Summon_Rock_Magus:['Shattered_Stone','physical','Attack','Shattered Stone'],
    Summon_Thunder_Magus:['Lightning_Star','physical','Attack','Lightning Star.'],
    Summon_Fire_Magus:['Blazing_Dance','fire','Spell','Blazing Dance.'],
  }[card.sourceRecordKey];
  if(basic&&detail?.split('\n').includes('Base Skill: '+basic[3])
    &&(basic[0]!=='Lightning_Star'||detail.includes("Converts 100% of Spirit Magi's Physical Damage to Lightning Damage.")))
    return {card,kind:'spirit-magus',basicOnly:true,type:basic[1],damageForm:basic[2],
      skills:[{slug:basic[0],field:'minionBasicRate'}]};
  if (card.sourceRecordKey === "Summon_Frost_Magus" && detail === "Summon Frost Magus:\nSummons 1 Frost Magus\nThis skill summons up to 1 Minions\n+1 Max Frostbite Rating for the Minions summoned by this skill for every +1 Max Frostbite Rating\nSpirit Magi become undefeatable\nWhen Spirit Magi become undefeatable, they gain Reconjuring\nOrigin of Spirit Magus :\nGains Origin of Ice, restoring 3.825 % of Max Life and Max Energy Shield per second to the summoner\nFrost Magus:\nBase Skill: Glacier Ripples.\nEmpower Skill: Frost Release.\nEnhanced Skill: Permafrost Cast.\nUltimate: Ice Earthshaker.") return {
    card, kind: "spirit-magus", type: "cold", damageForm: "Spell", skills: [{ slug: "Glacier_Ripples", field: "minionBasicRate" },
      { slug: "Permafrost_Cast", field: "minionEnhancedRate" }, { slug: "Frost_Release", field: "minionEmpowerRate" }, { slug: "Ice_Earthshaker", field: "minionUltimateRate" }] };
  if (card.sourceRecordKey !== "Summon_Machine_Guard") return null;
  if (detail !== "Summon Machine Guard:\nSummons 1 Machine Guard\nThis skill summons up to 4 Minions\n0.5 % Skill Area for Minions summoned by this skill for every 1 Command") return null;
  return { card, kind: "synthetic-troop", type: "physical", damageForm: "Attack", skills: [{ slug: "Overpower", field: "minionBasicRate" }, { slug: "Onslaught_Punch", field: "minionSpecialRate" }] };
}

const count=(label,min,max)=>({label,min,max,integer:true});
const rate=label=>({label,min:0,max:1000});
const toggle=label=>({...count(label,0,1),choices:[[0,'아니요'],[1,'예']]});
export const summonFields = {
  tankOverlap:toggle('블레이드 샷 한 발사에서 여러 투사체가 같은 적에 적중'),
  beamContacts:count('고성능 광속 한 번에 같은 대상에 닿는 광선 수',1,100),
  cannonRate:rate('한 마리당 파멸의 페이저 시전 횟수 (초당, 매직 버스트 제외)'),
  cannonBeams:count('파멸의 페이저 시전당 광선 수',1,100),
  erosionEmpower:toggle('몰락의 귀환 지속 중'),
  erosionTriggered:rate('피격으로 몰락의 귀환이 대상에게 발동한 횟수 (초당)'),
  erosionEnhancedShare:{label:'자극 중 자동 발동에서 시든 풀무리의 최종 비율 (%)',min:0,max:100},
  erosionEnhanced:rate('시든 풀무리 직접 사용 횟수 (초당, 자동 발동 제외)'),
  erosionContacts:count('시든 풀무리 가시와 폭발 중 대상에 닿는 횟수',1,2),
  erosionStacks:count('적중 직전 2초 내 시든 풀무리의 받는 부식 대미지 중첩',0,4),
  bloomActive:toggle('마령이 만개 상태 (궁극기 직접 사용 시)'),
  thornsHits:count('가시밭길 시전당 같은 대상에 닿는 가시밭 수',1,10),
};

// Resolve each attack against its own SS14 card. The summoning skill has
// neither the damage pool nor the coefficients of these separate attacks.
const profiles={
  Summon_Spider_Tank:{
    kind:'synthetic-troop',type:'physical',damageForm:'Attack',fields:['command','tankOverlap'],
    names:['Aimed_Shot'], lines:['Minion Skill: Aimed Shot',
      '+3 % additional Spider Tank Damage for every Spider Tank summoned by this skill',
      'The max amount of Projectiles that can be fired by Minions summoned by this skill are 5'],
  },
  Summon_Grim_Phantom:{
    kind:'synthetic-troop',type:'physical',damageForm:'Spell',fields:['command','beamContacts','cannonRate','cannonBeams'],
    names:['High_Energy_Beam','Destructive_Light_Cannon'],
    lines:['Minion Skill: High Energy Beam , Destructive Light Cannon',
      '+5 % additional damage for Minions summoned by this skill for every 20 Command',
      'Converts 100 % of Physical Damage dealt by the Minions summoned by this skill to Lightning Damage'],
  },
  Summon_Erosion_Magus:{
    kind:'spirit-magus',type:'erosion',damageForm:'Spell',
    fields:['growth','erosionEmpower','erosionTriggered','erosionEnhancedShare','erosionEnhanced','erosionContacts',
      'erosionStacks','bloomActive','minionUltimateRate','thornsHits'],
    names:['Scattered_Mud','Bleak_Grass','World_of_Thorns','Withering_Payback'],
    lines:['Minion Skill: Scattered Mud , Withering Payback , Bleak Grass , World of Thorns',
      'Converts 100% of Physical Damage to Erosion Damage for Spirit Magi'],
  },
};
export function summonActionProfile(card){
  const profile=profiles[card.sourceRecordKey];
  if(!profile||!profile.lines.every(line=>card.detail.split('\n').includes(line)))return null;
  return {...profile,card,skills:profile.names.map(slug=>({slug}))};
}

export function summonActions(profile,b,command,links,base,blockers,receipts,build){
  const get=kind=>links.find(m=>m.kind===kind)?.value;
  const attacks=[];
  const pages={};
  for(const {slug} of profile.skills){
    const card=SS14_CARDS_EN.records['skills-tlidb-com-cn-'+slug.toLowerCase().replaceAll('_','-')];
    if(card?.sourceRecordKey!==slug||card.season!=='SS14'||card.status!=='collected-preview'||
      card.sourceSeasonEvidence?.actualSeason!==14||!card.sourceSeasonEvidence.verificationComplete){
      blockers.push('SS14 소환체 공격의 시즌 원문 미확인');
      return [];
    }
    pages[slug]=card.detail.split('\nDetails\n').at(-1);
    receipts.push(card);
  }
  if(!b)return [];
  const hit=(slug,coefficient,frequency,multiplier=1)=>{
    if(!Number.isFinite(coefficient)||!Number.isFinite(frequency)||!Number.isFinite(multiplier)){
      blockers.push('소환체별 대미지 계수와 공격 횟수를 확인하세요.');
      return;
    }
    const dps=base*coefficient/100*frequency*multiplier*b.minionCount*b.minionUptime/100;
    attacks.push({slug,coefficient,frequency,multiplier,dps});
  };
  const cmd=Math.max(0,command);
  if(pages.Aimed_Shot){
    const shot=Number(pages.Aimed_Shot.match(/^Deals Attack Physical Damage equal to ([\d.]+)% Base Damage$/mu)?.[1]);
    if(b.tankOverlap)blockers.push('블레이드 샷의 투사체 중복 적중 감쇠 미확인');
    const bonus=(1+.03*b.minionCount)*(1+(get('tank-damage')??0)*Math.min(cmd,get('tank-cap')??0)/100);
    const speed=(get('tank-egg-speed')??0)+(get('tank-attack-speed')??0)*Math.min(cmd,get('tank-speed-cap')??0);
    const frequency=b.minionBasicRate*(1+speed/100);
    hit('Aimed_Shot',shot,frequency,bonus);
    // One continuous target, full cycles. The 13th hit is the trigger.
    // Pulses never feed back into the counter and do not roll accuracy twice.
    if(get('spider-pulse-period')){
      hit('Pulse',shot*get('spider-pulse')/100,frequency*get('spider-pulse-share')/100,bonus);
    }
  }else if(pages.High_Energy_Beam){
    const beam=Number(pages.High_Energy_Beam.match(/^Deals Spell Physical Damage equal to ([\d.]+)% Base Damage\.$/mu)?.[1]);
    const cannon=Number(pages.Destructive_Light_Cannon.match(/^Deals Spell Physical Damage equal to ([\d.]+)% Base Damage\.$/mu)?.[1]);
    const per=Number(pages.Destructive_Light_Cannon.match(/For every 1 Beam\(s\), this skill ([\d.]+) % additional damage/u)?.[1]);
    const falloff=Number(pages.High_Energy_Beam.match(/Shotgun Effect falloff coefficient is ([\d.]+)%/u)?.[1]);
    const bonus=1+.05*Math.floor(cmd/20);
    const every=get('phantom-nth');
    const cycle=every?1+Math.min(cmd,get('phantom-cap'))*get('phantom-rate')/100*get('phantom-share')/100:1;
    // 410950 and 506259 share damage row 880 and the same 30% retention.
    const volley=get('phantom-volley');
    const rays=volley?get('phantom-rays'):b.beamContacts;
    hit(volley?'Volley':'High_Energy_Beam',beam,b.minionBasicRate,
      bonus*cycle*groupDamage(rays,falloff-(volley??0),b.hitChance,blockers));
    const cannonBonus=bonus*(1+per*b.cannonBeams/100)*(cmd>=get('phantom-threshold')?1+get('phantom-more')/100:1);
    const cannonRate=b.cannonRate*(cmd>=get('phantom-speed-threshold')?1+get('phantom-speed')/100:1);
    hit('Destructive_Light_Cannon',cannon,cannonRate,cannonBonus);
    if(get('phantom-burst')){
      if(!b.cannonRate)blockers.push('파멸의 페이저를 시전하지 않고 매직 버스트만 발동할 수 없습니다.');
      hit('Destructive_Light_Cannon_Burst',cannon,get('phantom-burst'),cannonBonus);
    }
  }else{
    const coeff=key=>Number(pages[key].match(/Deals Spell Erosion Damage equal to ([\d.]+)% of Base Damage/u)?.[1]);
    const payback=pages.Withering_Payback;
    const buff=Number(payback.match(/\+([\d.]+) % additional Erosion Damage/u)?.[1]);
    const duration=Number(payback.match(/Lasts for ([\d.]+) s/u)?.[1]);
    const high=Number(payback.match(/Stage 4 or higher, \+([\d.]+) % additional Ultimate Damage/u)?.[1]);
    const delay=Number(payback.match(/Interval for the same enemy: ([\d.]+) s/u)?.[1]);
    const falloff=Number(pages.World_of_Thorns.match(/Shotgun Effect falloff coefficient is ([\d.]+)%/u)?.[1]);
    const active=b.erosionEmpower===1;
    const replace=get('erosion-replace');
    const quake=get('erosion-quake')??0;
    const triggered=b.erosionTriggered;
    if(!Number.isFinite(delay)||!pages.Bleak_Grass.includes('Spike Explosion:\nDeals Spell Erosion Damage equal to '+coeff('Bleak_Grass')+'% of Base Damage'))
      blockers.push('시든 풀무리 또는 몰락의 귀환 원문 미확인');
    if(!active&&triggered>0)blockers.push('몰락의 귀환이 꺼져 있어 피격 발동을 적용할 수 없습니다.');
    if(get('magus-basic-only')&&(active||b.erosionEnhanced||b.minionUltimateRate))
      blockers.push('기본 스킬만 사용하는 상태와 자극·강화·궁극기 사용이 충돌합니다.');
    if(active&&replace&&quake)blockers.push('두 자동 발동이 함께 궁극기를 대체할 때의 간격은 미지원입니다.');
    // Malady alters the actual interval. Use the observed post-speed rate,
    // without deriving a cooldown from cast speed or applying it a second time.
    if(get('erosion-speed')===undefined&&triggered>1/(delay+(replace??0))+1e-9)
      blockers.push('몰락의 귀환 피격 발동 횟수가 대상별 발동 간격을 초과합니다.');
    if(active&&quake&&get('erosion-speed')!==undefined)
      blockers.push('시전 속도에 따른 주기 발동 간격 변환식 미확인');
    const auto=active&&!replace?triggered+quake:0;
    const enhanced=b.erosionEnhanced*(1+(get('enhanced-direct-speed')??0)/100)+auto*b.erosionEnhancedShare/100;
    const ult=b.minionUltimateRate+(replace?triggered:0);
    if(b.growth<200&&enhanced)blockers.push('성장 2단계부터 시든 풀무리를 사용할 수 있습니다.');
    if(b.growth<300&&b.erosionStacks)blockers.push('성장 3단계부터 받는 부식 대미지 중첩이 생깁니다.');
    // Full Bloom controls normal casts. Malignant explicitly replaces
    // Payback's trigger during Empower and does not grant Full Bloom.
    if(b.minionUltimateRate&&(!b.bloomActive||!/growing-breeze/u.test(build.hero?.branchId??'')))
      blockers.push('가시밭길 직접 사용은 만개 상태에서만 계산합니다.');
    const cooldown=Number(receipts.find(r=>r.sourceRecordKey==='World_of_Thorns')?.detail?.match(/Cooldown\n([\d.]+) s/u)?.[1]);
    if(ult&&(!(cooldown>0)||ult*cooldown>1+1e-8))
      blockers.push('가시밭길의 기본 쿨타임을 넘는 발동은 재사용 규칙 미확인');
    if(replace&&triggered&&b.minionUltimateRate)
      blockers.push('가시밭길의 직접 사용과 대체 발동이 겹치는 순서 미확인');
    if(enhanced&&b.erosionContacts>1&&b.growth>=300&&b.erosionStacks<4)
      blockers.push('가시와 폭발 도중 받는 부식 대미지 중첩이 바뀌는 순서는 미지원입니다.');
    const bonus=active?1+buff/100:1;
    hit('Scattered_Mud',coeff('Scattered_Mud'),b.minionBasicRate+auto*(1-b.erosionEnhancedShare/100),bonus);
    attacks[0].empowerSeconds=duration*(1+(get('erosion-time')??0)/100);
    hit('Bleak_Grass',coeff('Bleak_Grass'),enhanced*b.erosionContacts,bonus);
    hit('World_of_Thorns',coeff('World_of_Thorns'),ult,bonus*(active&&b.growth>=400?1+high/100:1)
      *groupDamage(b.thornsHits,falloff,b.hitChance,blockers));
  }
  const destruct=get('destruct-rate')??0,landing=get('landing-rate')??0;
  if(destruct||landing){
    const protocol=cardHelp(639);
    receipts.push(protocol);
    const hostBonus=pages.Aimed_Shot?(1+.03*b.minionCount)*(1+(get('tank-damage')??0)*Math.min(cmd,get('tank-cap')??0)/100)
      :1+.05*Math.floor(cmd/20);
    if(get('spider-pulse-period'))blockers.push('자폭과 파동이 겹친 경우 다음 적중의 순서 미확인');
    if(destruct)hit('Self-Destruct_Protocol',protocol.coefficient,destruct,hostBonus*(1+(get('destruct-more')??0)/100));
    if(landing)hit('Spider_Egg',protocol.coefficient,landing,hostBonus*(1+get('landing-more')/100));
  }
  return attacks;
}
