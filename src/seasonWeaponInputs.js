import { SS14_CARDS_EN } from "./data/ss14Cards.en.generated.js";
import { seasonWeaponProfile } from './seasonWeaponProfile.js';
import { findItemById } from './catalog.js';

export const DUAL_WIELD_ATTACK_SOURCE = 'https://tlidb.com/en/Attack';

const singleHitAlternatingSkills = new Set([
  'Blade_of_Glory', 'Earthshatter', 'Kinetic_Thrust', 'Overpower', 'Ravaging_Slash',
]);
const singlePhysicalHitDetail = /\nSimple\n(?:Casts this skill to attack in a (?:fan-shaped|square) area in front|Casts the skill and pummels the ground in front), dealing Attack Physical Damage equal to ([\d.]+)%(?: of)? Base Damage on hit\.\nDetails\n[^\n]+:\nDeals Attack Physical Damage equal to \1%(?: of)? Base Damage$/u;

const types = { physical: "물리", fire: "화염", cold: "냉기", lightning: "번개", erosion: "부식" };
export const WEAPON_FIELDS = Object.fromEntries([
  ["weaponSpeed", { label: "보정 전 무기 초당 공격 횟수", min: .01, max: 20 }],
  ...Object.entries(types).flatMap(([type, label]) => ["Min", "Max"].map(side => [`weapon${type}${side}`, {
    label: `무기 자체 ${label} ${side === "Min" ? "최소" : "최대"} 대미지 (없으면 0)`, min: 0, max: 1e9,
  }])),
]);
export const ADDED_FIELDS = Object.fromEntries(["Min", "Max"].map(side => [`addedLightning${side}`, {
  label: `스킬 효과 적용 전 추가 번개 ${side === "Min" ? "최소" : "최대"} 대미지 (없으면 0)`, min: 0, max: 1e9,
}]));
export const ADDED_LIGHTNING_RANGE_ISSUE = '추가 번개 대미지의 최소·최대 값을 모두 확인하세요.';

// Absent input is optional. A partially entered or inverted range is unresolved.
export function manualAddedLightningRange(binding) {
  const min = binding?.addedLightningMin;
  const max = binding?.addedLightningMax;
  if (min === undefined && max === undefined) return undefined;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max > ADDED_FIELDS.addedLightningMax.max || min > max) return null;
  return { min, max };
}

export function seasonDamageContext(build, index, id, projection) {
  const stored = build?.ss14Inputs?.dps?.skills?.[index];
  const b = stored?.itemId === id && stored.sourcePageSha256 === SS14_CARDS_EN.records[id]?.sourcePageSha256 ? stored : {};
  const attack = SS14_CARDS_EN.records[id]?.tags?.includes('Attack');
  const weapon = attack ? seasonWeaponProfile(build) : null;
  const offhandTags = findItemById(build?.gear?.slots?.[1]?.itemId)?.tags;
  const card = SS14_CARDS_EN.records[id];
  // No hand-order assumption for two thrusts. Both hands must give the same
  // damage, base speed and critical rating before the shared hand path is safe.
  const thrusts=card?.sourceRecordKey==='Double_Thrusts'&&card.detail.includes('thrusts forward twice');
  // SS14 manual rule 1001010121. The attack belongs to one weapon per cast.
  const usesAlternation = thrusts || ['Moon_Strike','Leap_Attack','Frost_Impact'].includes(card?.sourceRecordKey) || singleHitAlternatingSkills.has(card?.sourceRecordKey)
    && singlePhysicalHitDetail.test(card.detail);
  const sources=projection?.rows?.filter(r=>r.status==='mapped'&&!r.blockers.length
    &&r.mechanics?.some(m=>m.kind==='joined-force'))??[];
  const joined=sources.length>0;
  const useBothProfiles = weapon?.enabled && (usesAlternation||joined)
    && card.sourceSeasonEvidence?.actualSeason === 14 && card.sourceSeasonEvidence.verificationComplete
    && offhandTags?.includes('mainHand') && !offhandTags.includes('twoHand');
  const hands = useBothProfiles ? [0,1].map(slotIndex => seasonWeaponProfile(build,slotIndex,{individual:true})) : [];
  const paired = hands.length === 2 && hands.every(hand=>hand.supported)
    && (joined||!thrusts||hands[0].weaponSpeedBase===hands[1].weaponSpeedBase
      &&Object.keys(hands[0].values).every(k=>hands[0].values[k]===hands[1].values[k]));
  const values = paired ? hands[0].values : weapon?.enabled ? weapon.supported ? weapon.values : {} : b;
  const valid = key => Number.isFinite(values[key]) && values[key] >= 0 && values[key] <= 1e9;
  const context = {};
  // Once a weapon is selected its own evidence or roll requirements take
  // precedence over a generic request for a weapon or manual base damage.
  if(weapon?.itemId&&weapon.blockers.length)context.weaponInputIssues=weapon.blockers;
  if (attack && Object.keys(types).every(type => valid(`weapon${type}Min`) && valid(`weapon${type}Max`) && values[`weapon${type}Min`] <= values[`weapon${type}Max`])
    && Number.isFinite(values.weaponSpeed) && values.weaponSpeed > 0 && values.weaponSpeed <= 20) {
    const weaponDamage = stats => Object.fromEntries(Object.keys(types)
      .filter(type => !weapon?.enabled || type === 'physical' || stats[`weapon${type}Max`] > 0)
      .map(type => [type, { min: stats[`weapon${type}Min`], max: stats[`weapon${type}Max`] }]));
    context.weaponDamage = weaponDamage(values);
    if(paired&&joined){
      // Field 2006261 is evaluated after each weapon's local modifiers, before
      // skill effectiveness, added damage, conversion and the main hand crit.
      const percent=sources.reduce((n,r)=>n+r.mechanics.find(m=>m.kind==='joined-force').value,0);
      const transferred={};
      for(const [type,range] of Object.entries(weaponDamage(hands[1].values))){
        const value=context.weaponDamage[type]??={min:0,max:0};
        transferred[type]={min:range.min*percent/100,max:range.max*percent/100};
        value.min+=transferred[type].min;
        value.max+=transferred[type].max;
      }
      context.joinedForce={percent,transferred,sources:sources.map(r=>r.group),
        receipts:[...sources.map(r=>r.receipt),...hands.flatMap(h=>h.receipts)]};
    }
    context.attackSpeed = paired&&!joined ? (hands[0].values.weaponSpeed+hands[1].values.weaponSpeed)/2 : values.weaponSpeed;
    context.attackTime = 1 / context.attackSpeed;
    if (paired&&!joined) context.weaponHands = hands.map(hand=>({ slotIndex:hand.slotIndex, weaponDamage:weaponDamage(hand.values),
      weaponSpeedBase:hand.weaponSpeedBase, weaponSpeed:hand.values.weaponSpeed,
      baseCriticalRating:hand.values.baseCriticalRating, receipts:hand.receipts }));
  }
  const lightning = manualAddedLightningRange(b);
  if (lightning) context.addedDamage = { lightning };
  return context;
}
