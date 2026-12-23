import { SS14_CARDS } from './data/ss14Cards.generated.js';
import { SS14_GEAR_EN } from './data/ss14Gear.en.generated.js';
import { corrosionOptions } from './seasonCorrosion.js';
import { validSeasonGearEffects } from './seasonGearEffects.js';

export const LAW_OF_GREED_ID = 'gear-tlidb-com-cn-law-of-greed';
const gearSlot = 4;

// The necklace seals Max Mana directly. Sealed Mana Compensation changes
// passive skill costs in seasonNetherModifiers, not this item modifier.
export function lawOfGreedReservation(build, components) {
  if (build.patchSnapshot?.season !== 'SS14') return null;
  const id = LAW_OF_GREED_ID;
  const slots = build.gear?.slots ?? [], bindings = build.ss14Inputs?.gear ?? {};
  const selected = build.selections?.gear ?? [];
  const positions = new Set();
  for (const source of [slots, bindings, selected]) {
    for (const [index, value] of Object.entries(source)) {
      if (value === id || value?.itemId === id) positions.add(index);
    }
  }
  if (!positions.size) return null;
  const slot = slots[gearSlot], binding = bindings[gearSlot];
  const card = SS14_GEAR_EN.records[id], ko = SS14_CARDS.records[id];
  const row = { gearSlot, name: ko?.koreanTextVerified ? ko.name : '', active: true };
  const entry = components.find(c => c.category === 'gear' && c.id === id)?.calculations
    ?.find(c => c.slotIndex === gearSlot);
  const option = corrosionOptions(id).find(o => o.base === '51528461');
  const invalid = positions.size !== 1 || slot?.itemId !== id || selected[gearSlot] !== id
    || binding?.itemId !== id || binding.sourcePageSha256 !== card?.sourcePageSha256
    || entry?.receipt?.sourcePageSha256 !== card?.sourcePageSha256 || !entry?.rawEffects
    || card?.season !== 'SS14' || !option || binding.logGear || build.customAffixes?.trim()
    || slot.corrupted || slot.legendaryDraft?.corrodedSlotIds?.length || slot.affixText?.trim();
  if (invalid) return { ...row, blocked: true, applied: null, missingMaxMana: true,
    reason: '탈법의 장착 위치와 SS14 옵션을 확인하세요. MP 봉인을 계산할 수 없습니다.' };

  const corroded = binding.corrosion?.selected.includes(option.base);
  const sealText = corroded ? option.replacement : option.original;
  const receipt = { ...entry.receipt, modifierId: corroded ? option.variant : option.base };
  const effects = validSeasonGearEffects(entry);
  const seals = effects.filter(e => e.stat === 'sealed_mana_percent' && e.sourceText === sealText);
  const percent = seals.length === 1 ? seals[0].value : null;
  // HP, MP and Energy Shield are one roll. Missing or inconsistent values
  // cannot be silently replaced by the base MP pool.
  const maxMana = effects.find(e => e.stat === 'max_mana' && e.operation === 'add_percent');
  const missingMaxMana = !maxMana || !['max_life','max_energy_shield'].every(stat =>
    effects.some(e => e.stat === stat && e.sourceText === maxMana.sourceText && e.value === maxMana.value));
  const reason = percent === null ? '탈법의 최대 MP 봉인 수치를 선택하세요.'
    : missingMaxMana ? '탈법의 최대 HP·MP·보호막 수치를 선택하세요.' : '';
  return { ...row, receipt, base: percent, applied: percent, blocked: percent === null, missingMaxMana, reason };
}

// SS14 affix 588396864 transfers only the additive player bonus (60011,
// modifier 3) into 63601. Local weapon rates, cast speed and "more" are
// different channels. The result must not feed back into its own source.
const scalingLines = new Map([
  ['damage', '51528431'], ['skill_area', '51528441'], ['projectile_speed', '51528451'],
]);

export function extractGreedScaling(itemId, record, effects) {
  if (itemId !== LAW_OF_GREED_ID || record.season !== 'SS14'
      || record.sourcePageSha256 !== SS14_GEAR_EN.records[itemId]?.sourcePageSha256) return null;
  const options = corrosionOptions(itemId);
  const perStack = [], other = [];
  for (const effect of effects) {
    const option = options.find(o => o.base === scalingLines.get(effect.stat));
    const cap = /^per stack of Max Spell Burst , up to \+(\d+) %$/u.exec(effect.condition ?? '');
    if (cap && option && effect.operation === 'add_percent' && effect.unit === 'percent'
        && (option.original === effect.sourceText || option.replacement === effect.sourceText)) {
      perStack.push({ effect, cap: Number(cap[1]) });
    } else other.push(effect);
  }
  return { perStack, other };
}

export function projectInsatiableGreed(build, components, projection) {
  const gear = components.filter(c => c.category === 'gear');
  const item = gear.find(c => c.id === LAW_OF_GREED_ID);
  if (!item) return;
  const entry = item.calculations?.find(c => c.slotIndex === gearSlot);
  const source = lawOfGreedReservation(build, components);
  if (!source?.receipt || !entry?.greedScaling || entry.greedScaling.length !== scalingLines.size) {
    projection.globalBlockers.push('탈법의 장착 칸과 SS14 옵션을 확인하세요.');
    return;
  }
  const global = [...projection.effects, ...gear.flatMap(c => c.calculations ?? []).flatMap(validSeasonGearEffects)];
  const bonus = global.filter(e => e.stat === 'attack_speed' && e.operation === 'add_percent'
    && !e.condition && !e.conditionRequirements && !e.per && !e.target);
  const stacks = global.filter(e => e.stat === 'max_spell_burst');
  const max = stacks.reduce((n,e) => n + e.value, 0);
  if (stacks.some(e => e.operation !== 'add' || !Number.isInteger(e.value)) || max < 0 || max > 100
      || bonus.some(e => !Number.isFinite(e.value))) {
    projection.globalBlockers.push('탈법의 매직 버스트 최대 중첩과 공격 속도 보너스를 확인하세요.');
    return;
  }
  const attack = bonus.reduce((n,e) => n + e.value, 0);
  const charge = attack * 1.5;
  const applied = [];
  for (const {effect, cap} of entry.greedScaling) {
    const {condition, roll, ...value} = effect;
    if (max && !Number.isFinite(effect.value)) {
      entry.rawEffects.push(effect);
      continue;
    }
    // Keep the input range on the control, not on the scaled aggregate.
    const total = max ? Math.min(cap, max * effect.value) : 0;
    entry.rawEffects.push({ ...value, value: total });
    applied.push({ stat: effect.stat, perStack: effect.value, cap, total });
  }
  entry.rawEffects.push({ stat: 'spell_burst_charge_speed', operation: 'add_percent', unit: 'percent',
    value: charge, sourceText: '끝없는 탐욕', sourceUrl: 'https://tlidb.com/ko/Insatiable_Greed' });
  entry.insatiableGreed = { attack, charge, max, applied };
}
