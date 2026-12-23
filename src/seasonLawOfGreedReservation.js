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
