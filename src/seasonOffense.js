import {cardHelp} from './seasonLinkedHelp.js';
import {missingAttributeReason} from './seasonCharacter.js';
import {observedStrikeFields} from './seasonObservedStrikes.js';
import { SS14_RULES } from "./data/ss14Rules.generated.js";
import { mechanicPage } from './seasonMechanicInputs.js';
import { SS14_OFFENSE_RULES } from "./data/ss14OffenseRules.generated.js";
import { SS14_HIT_RULES } from "./data/ss14HitRules.generated.js";
import { validGameCriticalBinding } from "./seasonGameData.js";
import { seasonWeaponProfile } from './seasonWeaponProfile.js';
import { DUAL_WIELD_ATTACK_SOURCE } from './seasonWeaponInputs.js';

const finite = Number.isFinite;
const round = (n) => finite(n) ? Math.round(n * 1e5) / 1e5 : null;
const attributes = { Strength: "strength", Dexterity: "dexterity", Intelligence: "intelligence" };
export const seasonOffenseRulePins = () => Object.fromEntries([...Object.values(SS14_OFFENSE_RULES.pages), ...Object.values(SS14_HIT_RULES.pages)]
  .filter((p) => p.locale === "en").map((p) => [p.sourceUrl, p.sourcePageSha256]));
export const validBaseCriticalRating = (n) => typeof n === "number" && finite(n) && n >= 0 && n <= 100000;
export const MISSING_BASE_CRITICAL = "해당 스킬의 보정 전 기본 크리티컬 수치를 직접 입력하세요. 미입력을 0으로 계산하지 않습니다.";

export function readSkillMainStats(record) {
  if ((String(record?.detail ?? "").match(/^Main Stat:/gmu) ?? []).length !== 1) return null;
  const headings = String(record?.detail ?? "").match(/^Main Stat:\n([^\n]+)\n/mu);
  if (!headings) return null;
  const names = headings[1].split(/,\s*/u);
  return names.length && new Set(names).size === names.length && names.every((n) => attributes[n]) ? names : null;
}

// A separate, source-bound hit projection. Do not multiply a mixed hit/DoT or
// proc result by critical chance, and do not manufacture a skill's base rating.
export function calculateSeasonOffense(build, components, skills, projection, character, direct,
  { rules = SS14_RULES, offenseRules = SS14_OFFENSE_RULES, hitRules = SS14_HIT_RULES } = {}) {
  const criticalPage = offenseRules.pages["en/Critical_Strike"];
  const luckyPage = offenseRules.pages["en/Lucky"];
  const doublePage = hitRules.pages["en/Double_Damage"];
  const bound = (page, pins) => page?.season === "SS14" && /^[a-f0-9]{64}$/u.test(page.sourcePageSha256)
    && pins?.[page.sourceUrl] === page.sourcePageSha256;
  const effects = [...projection.effects, ...components.filter((r) => r.category === "gear")
    .flatMap((r) => r.calculations ?? []).filter((r) => r.status === "mapped").flatMap((r) => r.rawEffects ?? [])];
  const rows = direct.rows.map((row) => {
    const record = row.firebird?.card ?? skills.records?.[row.id];
    const mainStats = row.firebird ? record.attributes : record?.detail && !record.detail.includes("Main Stat:") ? [] : readSkillMainStats(record);
    const blockers = []; const criticalBlockers = []; const receipts = [...row.receipts];
    if(row.flameExplosion)return {id:row.id,rowIndex:row.rowIndex,supported:row.supported,values:{},receipts,blockers:row.blockers};
    const basis = row.offenseBasis;
    if (!row.supported && row.blockers.length) blockers.push(...row.blockers);
    else if (!row.supported || !basis || basis.hitDps < 0 || basis.otherExpectation
      || basis.dotDps > 0 && !basis.dotPools?.length
      || basis && Math.abs(basis.hitDps + basis.dotDps - row.values.dps) > .0001
      || record?.tags?.some((t) => ["Summon", "Synthetic Troop", "Spirit Magus"].includes(t))) {
      blockers.push("명중·지속 대미지를 원문 계수와 분리할 수 없습니다. 소환·추가 확률 효과는 별도 계산이 필요합니다.");
    }
    if (!mainStats) blockers.push("SS14 스킬 카드의 주 속성을 확인할 수 없습니다.");
    let attributeBonus = 0;
    for (const name of mainStats ?? []) {
      const page = rules.pages[`en/${name}`];
      const rate = page?.body.match(new RegExp(`Every point of ${name} additionally increases the damage of skills that have ${name} as a main stat by ([\\d.]+)%`))?.[1];
      const value = character.values[attributes[name]];
      if (!bound(page, build.ss14Inputs?.ruleReceipts) || !rate
        || !page.body.includes("the bonuses of the main stats are added together before calculating the final damage bonus")) {
        blockers.push("SS14 주 속성 합산 공식 원문 미확보 또는 변경");
      } else if (!finite(value)) {
        blockers.push(build.ss14Inputs?.character?.[attributes[name]]===undefined
          ? missingAttributeReason(attributes[name]) : "주 속성 수치 계산을 확인하세요.");
      } else { attributeBonus += value * Number(rate); receipts.push(page); }
    }
    for(const support of components.filter(c=>c.category==='supports'))
      for(const link of support.calculations??[])if(link.rowIndex===row.rowIndex)
        for(const m of link.mechanics??[])if(m.kind==='attribute-ratio')attributeBonus*=1+m.value/100;
    const attributeMultiplier = blockers.length ? null : 1 + attributeBonus / 100;
    const attributedDps = blockers.length ? null : basis.hitDps * attributeMultiplier;
    const capability = !basis && components.find(c => c.category === "skills" && c.id === row.id)
      ?.calculations?.find(entry => entry.rowIndex === row.rowIndex)?.damageCapabilities;
    if (basis?.hitDps === 0 && basis?.dotPools?.length || capability?.dot && !capability.hit) {
      const known = blockers.length === 0;
      return { id: row.id, rowIndex: row.rowIndex, mainStats: mainStats?.map(n => attributes[n]) ?? [],
        supported: known, values: { attributeMultiplier, attributedDps: known ? 0 : null, expectedDps: known ? 0 : null, hitMultiplier: known ? 1 : null },
        blockers, receipts, assumption: "지속 대미지에는 크리티컬·더블 대미지를 적용하지 않습니다." };
    }
    const weapon = record?.tags?.includes('Attack') ? seasonWeaponProfile(build,0,{individual:!!basis?.joinedForce}) : null;
    const hands = basis?.weaponHands;
    const melting=row.meltingStrike?cardHelp(387):null;
    if(melting)receipts.push(melting);
    const grant = row.firebird?.card ?? melting;
    const offensePins = weapon?.enabled||grant ? seasonOffenseRulePins() : build.ss14Inputs?.offenseRuleReceipts;
    const input = grant?{itemId:row.id,sourcePageSha256:record.sourcePageSha256,baseCriticalRating:grant.critical}:
      weapon?.enabled ? weapon.supported ? { itemId: row.id, sourcePageSha256: record?.sourcePageSha256,
      baseCriticalRating: weapon.values.baseCriticalRating } : null : build.ss14Inputs?.offense?.[row.rowIndex];
    if (hands) receipts.push({season:'SS14',sourceUrl:DUAL_WIELD_ATTACK_SOURCE},...hands.flatMap(hand=>hand.receipts));
    else if(basis?.joinedForce) receipts.push(...basis.joinedForce.receipts);
    else if (weapon?.enabled) { criticalBlockers.push(...weapon.blockers); receipts.push(...weapon.receipts); }
    const hasBaseRating = input?.itemId === row.id && input.sourcePageSha256 === record?.sourcePageSha256
      && validBaseCriticalRating(input.baseCriticalRating) && validGameCriticalBinding(input);
    if (!hasBaseRating) {
      if (!weapon?.enabled) criticalBlockers.push(MISSING_BASE_CRITICAL);
    }
    // The editor only records the formula receipt when the first rating is
    // entered. Check the available source separately from an existing pin.
    const criticalPins=!input&&!offensePins?seasonOffenseRulePins():offensePins;
    if (!bound(criticalPage, criticalPins)
      || !criticalPage.body.includes("Final Critical Strike Rating = The sum of Base Critical Strike Rating x (1 + all non-additional bonus percentages)")
      || !criticalPage.body.includes("Critical Hit Chance = Final Critical Strike Rating/100.")
      || !criticalPage.body.includes("All units have 150% Critical Strike Damage by default.")) {
      criticalBlockers.push("SS14 크리티컬 공식 근거가 없거나 변경되었습니다. 입력을 다시 확인하세요.");
    }
    const tags = new Set((record?.tags ?? []).map((t) => t.toLowerCase()));
    const applies = (e) => !e.stat.startsWith("attack_") || tags.has("attack");
    const criticalEffects = effects.filter((e) => /^(?:(?:attack|spell|projectile|melee|(?:fire|cold|lightning|erosion|physical)_skill)_)?critical_strike_(?:rating|damage|lucky|unlucky|very_lucky)$/u.test(e.stat))
      .filter(applies).filter((e) => !e.stat.startsWith("spell_") || tags.has("spell"))
      .filter(e=>!e.stat.startsWith('melee_')||tags.has('melee'))
      .filter((e) => !e.stat.startsWith("projectile_") || tags.has("projectile"))
      .filter((e) => !e.stat.includes("_skill_") || tags.has(e.stat.split("_")[0]));
    for (const c of (projection.rows ?? []).flatMap((r) => r.conditionControls ?? [])) {
      if (c.value === "" && /Critical Strike|Double Damage/u.test(c.expression)) criticalBlockers.push("크리티컬·더블 대미지 효과의 조건을 직접 확인하세요.");
    }
    for (const e of basis?.criticalEffects ?? []) {
      const match = e.stat.match(/^(?:skill|supported-skill)-critical-strike-(rating|damage)$/u);
      if (!match) { criticalBlockers.push("보조·스킬의 특수 크리티컬 효과는 아직 결합하지 않습니다."); continue; }
      criticalEffects.push({ ...e, stat: `critical_strike_${match[1]}`,
        operation: e.operation === "add" && e.unit !== "flat" ? "add_percent" : e.operation });
    }
    if(record?.sourceRecordKey==='Gale_Slash'&&record.detail.includes('1.5 % additional Critical Strike Rating for this skill for each stack of buff')){
      // https://tlidb.com/en/Wind_Wake — stable stacks across the observed cycle.
      const stacks=build.ss14Inputs?.dps?.skills?.[row.rowIndex]?.galeWake;
      if(Number.isInteger(stacks)&&stacks>=0&&stacks<=20)
        criticalEffects.push({stat:'critical_strike_rating',operation:'more',value:1.5*stacks,receipt:record});
    }
    if(record?.sourceRecordKey==='Focused_Shot'){
      const page=mechanicPage(build,'Fighting_Will');
      const state=build.ss14Inputs?.dps?.skills?.[row.rowIndex];
      if(!page?.body.includes('+2% Critical Strike Rating for every point of Fervor Rating.')){
        criticalBlockers.push('전의 수치와 SS14 크리티컬 근거를 확인하세요.');
      }else if(!Number.isInteger(state?.shotFervor)||!Number.isFinite(state?.fervorBonus)){
        if(!Number.isInteger(state?.shotFervor))criticalBlockers.push(observedStrikeFields.shotFervor.label+' 미입력');
        if(!Number.isFinite(state?.fervorBonus))criticalBlockers.push(observedStrikeFields.fervorBonus.label+' 미입력');
      }else{
        criticalEffects.push({stat:'critical_strike_rating',operation:'add_percent',value:2*state.shotFervor*(1+state.fervorBonus/100),receipt:page});
        const links=components.filter(c=>c.category==='supports').flatMap(c=>c.calculations??[])
          .filter(c=>c.rowIndex===row.rowIndex).flatMap(c=>c.mechanics??[]);
        const aim=links.find(m=>m.kind==='shot-aim-crit');
        const power=links.find(m=>m.kind==='fervor-critical-more');
        if(power&&state.shotFervor>0)criticalEffects.push({stat:'critical_strike_damage',operation:'more',
          value:power.value*(1+state.fervorBonus/100)*(1+(links.find(m=>m.kind==='shot-fervor-more')?.value??0)/100)});
        if(aim?.value){
          if(state.distantShot!==1)criticalBlockers.push('조준 중 거리별 크리티컬 보간은 미지원입니다.');
          else criticalEffects.push({stat:'critical_strike_rating',operation:'add_percent',value:aim.value});
        }
      }
    }
    let flat = 0; let increase = 0; let more = 1; let damage = 150; let damageMore = 1;
    let lucky = false; let veryLucky = false; let unlucky = false;
    for (const e of criticalEffects) {
      if (e.condition || e.conditionRequirements || e.per || e.target) { criticalBlockers.push("크리티컬 조건·대상 계산 미지원"); continue; }
      if (e.stat.endsWith("lucky") && e.operation === "set" && [true, 1].includes(e.value)) {
        if (e.stat.endsWith("unlucky")) unlucky = true;
        else if (e.stat.endsWith("very_lucky")) veryLucky = true;
        else lucky = true;
      } else if (!finite(e.value)) criticalBlockers.push("크리티컬 수치 미확인");
      else if (e.stat.endsWith("rating") && e.operation === "add") flat += e.value;
      else if (e.stat.endsWith("rating") && e.operation === "add_percent") increase += e.value;
      else if (e.stat.endsWith("rating") && e.operation === "more" && e.value >= -100) more *= 1 + e.value / 100;
      else if (e.stat.endsWith("damage") && ["add", "add_percent"].includes(e.operation)) damage += e.value;
      else if (e.stat.endsWith("damage") && e.operation === "more" && e.value >= -100) damageMore *= 1 + e.value / 100;
      else criticalBlockers.push("크리티컬 고정·특수 연산 미지원");
      if (e.receipt) receipts.push(e.receipt);
    }
    damage *= damageMore;
    let doubleChance = 0;
    const doubleEffects = effects.filter((e) => /^(?:(?:attack|spell)_)?double_damage_chance$/u.test(e.stat))
      .filter(applies).filter((e) => !e.stat.startsWith("spell_") || tags.has("spell"));
    for (const e of doubleEffects) {
      if (e.operation !== "add_percent" || !finite(e.value) || e.condition || e.conditionRequirements || e.per || e.target) {
        criticalBlockers.push("더블 대미지의 조건·특수 연산 미지원"); continue;
      }
      doubleChance += e.value;
      if (e.receipt) receipts.push(e.receipt);
    }
    if (doubleEffects.length) {
      if (!bound(doublePage, offensePins)
        || !doublePage.body.includes("All Double Damage chances that apply to the damage are stacked before the final determination.")
        || !doublePage.body.includes("Double Damage chance only applies to Hit Damage.")) criticalBlockers.push("SS14 더블 대미지 공식 근거가 없거나 변경되었습니다. 기본 크리티컬 입력을 다시 확인하세요.");
      else receipts.push(doublePage);
    }
    const overflow = effects.filter(e => e.stat === "double_damage_overflow_quadruple");
    if (overflow.some(e => e.operation !== "set" || e.value !== 1 || e.condition || e.target)) criticalBlockers.push("쿼드러플 대미지 전환 규칙 미확인");
    const quadrupleChance = overflow.length ? Math.min(100, Math.max(0, doubleChance - 100)) : 0;
    receipts.push(...overflow.map(e => e.receipt).filter(Boolean));
    doubleChance = Math.min(100, Math.max(0, doubleChance));
    const doubleMultiplier = 1 + doubleChance / 100 + 2 * quadrupleChance / 100;
    if ((lucky || veryLucky || unlucky) && (!bound(luckyPage, offensePins)
      || !luckyPage.body.includes("Lucky: The result is rolled twice") || !luckyPage.body.includes("Very Lucky: The result is rolled three times")
      || !luckyPage.body.includes("Unlucky: The result is rolled twice") || !luckyPage.body.includes("cancel into Lucky"))) {
      criticalBlockers.push("SS14 크리티컬 행운·불운 공식 미확인");
    }
    const luck = (veryLucky ? 2 : lucky ? 1 : 0) - (unlucky ? 1 : 0);
    const criticalHitMore = effects.filter(e => e.stat === "critical_hit_damage" || e.stat === 'projectile_critical_hit_damage' && tags.has('projectile'));
    for(const support of components.filter(c=>c.category==='supports')) {
      for(const link of support.calculations??[])if(link.rowIndex===row.rowIndex)
        for(const m of link.mechanics??[])if(m.kind==='critical-hit-only')
          criticalHitMore.push({...m,operation:'more'});
    }
    if (criticalHitMore.some(e => e.operation !== "more" || !finite(e.value) || e.value < 0 || e.target || e.condition)) criticalBlockers.push("크리티컬 명중 전용 추가 배율 미확인");
    const criticalOnlyMultiplier = criticalHitMore.reduce((n, e) => n * (1 + e.value / 100), 1);
    const calculateCritical = baseRating => {
      const rating = (baseRating + flat) * (1 + increase / 100) * more;
      const chance = Math.min(1, Math.max(0, rating / 10000));
      const effectiveChance = luck >= 0 ? 1 - (1 - chance) ** (luck + 1) : chance ** 2;
      return {rating,chance,effectiveChance,criticalMultiplier:1 + effectiveChance * (damage / 100 * criticalOnlyMultiplier - 1)};
    };
    const {rating,chance,effectiveChance,criticalMultiplier} = calculateCritical(input?.baseCriticalRating);
    const handRatings = hands?.map(hand=>({...calculateCritical(hand.baseCriticalRating),slotIndex:hand.slotIndex,hitDps:hand.hitDps}));
    if (hasBaseRating && (!finite(rating) || rating < 0) || handRatings?.some(hand=>!finite(hand.rating)||hand.rating<0)
      || !finite(damage) || damage < 100) criticalBlockers.push("크리티컬 계산 입력 범위 오류");
    const expectedDps = handRatings ? handRatings.reduce((sum,hand)=>sum+hand.hitDps*hand.criticalMultiplier,0)/2*attributeMultiplier*doubleMultiplier
      : attributedDps*criticalMultiplier*doubleMultiplier;
    receipts.push(...criticalHitMore.map(e => e.receipt).filter(Boolean));
    const supported = !blockers.length && !criticalBlockers.length;
    if (criticalPage) receipts.push(criticalPage);
    if ((lucky || veryLucky || unlucky) && luckyPage) receipts.push(luckyPage);
    return { id: row.id, rowIndex: row.rowIndex, mainStats: mainStats?.map((n) => attributes[n]) ?? [], supported,
      values: { attributeMultiplier: round(attributeMultiplier), attributedDps: round(attributedDps),
        hitMultiplier: supported && !hands ? criticalMultiplier * doubleMultiplier : null,
        criticalRating: !criticalBlockers.length ? round(rating) : null, criticalDamage: !criticalBlockers.length ? round(damage) : null,
        criticalChance: !criticalBlockers.length ? round(chance * 100) : null,
        effectiveCriticalChance: !criticalBlockers.length ? round(effectiveChance * 100) : null,
        doubleDamageChance: !criticalBlockers.length ? round(doubleChance) : null,
        quadrupleDamageChance: !criticalBlockers.length ? round(quadrupleChance) : null,
        doubleDamageMultiplier: !criticalBlockers.length ? round(doubleMultiplier) : null,
        criticalOnlyMultiplier: !criticalBlockers.length ? round(criticalOnlyMultiplier) : null,
        expectedDps: supported ? round(expectedDps) : null,
        ...(supported && handRatings && { weaponHands:handRatings.map(hand=>({slotIndex:hand.slotIndex,
          criticalRating:round(hand.rating), effectiveCriticalChance:hand.effectiveChance*100,
          hitMultiplier:hand.criticalMultiplier*doubleMultiplier})) }) },
      blockers: [...new Set([...blockers, ...criticalBlockers])], receipts,
      assumption: "기본 크리티컬·조건은 사용자 확인 입력입니다. 행운 재추첨과 크리티컬·더블 대미지 판정은 독립이라고 가정한 부분 기대값입니다. 발동 유지율을 뜻하지 않습니다." };
  });
  return { rows, fullBuildSupported: false, scope: "source-bound-main-stat-critical-hit-projection",
    limitation: "직접 명중에 주 속성·확인된 크리티컬 보정·크리티컬 행운/불운·더블 대미지를 연결한 부분 기대값입니다. 적 방어·명중률·대미지 행운·트리플 대미지·소환·지속 대미지·나머지 특수 효과를 제외하며 전체 빌드 DPS가 아닙니다." };
}
