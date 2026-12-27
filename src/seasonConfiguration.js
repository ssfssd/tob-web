import {inverseGeometry} from './seasonInverseImage.js';
import {SS14_EXTENSIONS} from './data/ss14Extensions.generated.js';

// A configuration is a user's input, not a season-value authority. Copy whole
// owned sections, including future nested fields; never normalize them away.
export const SEASON_CONFIGURATION_GROUPS = [
  { id: "hero", label: "히어로·레벨·특성·추억", fields: ["hero", "heroLevel"], selections: ["hero", "heroMemory"], section: "hero" },
  { id: "skills", label: "스킬·보조·모듈·영약·봉인", fields: ["skills", "skillLevels", "skillSeals"], selections: ["skills", "supports"], section: "skills" },
  { id: "gear", label: "장비·제작·침식·보관함", fields: ["gear", "gearAffixes", "gearRolls", "gearCrafts", "gearCorruptions", "gearLegendaryDrafts"], selections: ["gear"], section: "gear" },
  { id: "talents", label: "재능·프리즘·역상", fields: ["talents"], selections: ["talents"], section: "talents" },
  { id: "divinity", label: "신격·명왕·배치", fields: ["divinity"], selections: ["slates"], section: "divinity" },
  { id: "pact", label: "정령·운명·숙명", fields: ["pact"], selections: ["spirits", "destiny"], section: "pact" },
  { id: "combat", label: "전투 조건·사용자 옵션·계산 설정", fields: ["conditions", "customAffixes", "calculation"], selections: [], section: "conditions" },
];
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const pick = (value, keys) => Object.fromEntries(keys.filter((key) => Object.hasOwn(value ?? {}, key)).map((key) => [key, structuredClone(value[key])]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function captureSeasonConfiguration(build, groupId) {
  const group = SEASON_CONFIGURATION_GROUPS.find((entry) => entry.id === groupId);
  if (!group || !object(build)) throw new Error("이전할 구성 범위를 확인하세요.");
  return { fields: pick(build, group.fields), selections: pick(build.selections, group.selections),
    selectionProjection: pick(build.selectionProjection, group.selections) };
}

export function validSeasonConfigurations(configurations) {
  if (configurations === undefined) return true;
  if (!object(configurations)) return false;
  return Object.entries(configurations).every(([id, entry]) => {
    const group = SEASON_CONFIGURATION_GROUPS.find((row) => row.id === id);
    return group && object(entry) && object(entry.fields) && object(entry.selections) && object(entry.selectionProjection)
      && Object.keys(entry).every((key) => ["fields", "selections", "selectionProjection"].includes(key))
      && Object.keys(entry.fields).every((key) => group.fields.includes(key))
      && (id !== 'pact' || validPactAllocations(entry.fields.pact))
      && [entry.selections, entry.selectionProjection].every((values) => Object.keys(values).every((key) => group.selections.includes(key)));
  });
}

export function validPactAllocations(pact) {
  if (pact?.slots === undefined) return true;
  return Array.isArray(pact.slots) && pact.slots.every(slot => {
    if(slot?.fatePoint!==undefined&&slot.fatePoint!==true||
       slot?.spirit?.earlierLogin!==undefined&&slot.spirit.earlierLogin!==true)return false;
    const spirit=slot?.spirit;
    if(spirit?.rememberedLevel!==undefined&&
       (spirit.rememberedLevel!==true||spirit.assumedMaxLevel||spirit.earlierLogin||
        !Number.isInteger(spirit.level)||spirit.level<1||spirit.level>6))return false;
    if(spirit?.assumedMaxLevel!==undefined&&
       (spirit.assumedMaxLevel!==true||spirit.level!==6||spirit.earlierLogin))return false;
    if(slot?.loginPoints!==undefined){
      const info=slot.loginPoints;
      if(!object(info)||Object.keys(info).length!==2||![info.earlier,info.prerequisites].every(a=>Array.isArray(a)&&a.length<=16))return false;
      const all=[...info.earlier,...info.prerequisites];
      if(new Set(all).size!==all.length||all.some(k=>typeof k!=='string'||!/^(outer|innerRing[1-6]|midRing[1-3]|undetermined|extra-[0-4])$/u.test(k)))return false;
    }
    const keys = slot?.inactiveNodes;
    return keys === undefined || (Array.isArray(keys) && keys.length <= 16 && new Set(keys).size === keys.length
      && keys.every(key => typeof key === 'string' && /^(outer|innerRing[1-6]|midRing[1-3]|undetermined|extra-[0-4])$/u.test(key)));
  });
}

export function applySeasonConfigurations(source, configurations) {
  const target = structuredClone(source);
  for (const group of SEASON_CONFIGURATION_GROUPS) {
    const entry = configurations?.[group.id];
    if (!entry) continue;
    for (const field of group.fields) {
      delete target[field];
      if (Object.hasOwn(entry.fields, field)) target[field] = structuredClone(entry.fields[field]);
    }
    for (const field of ["selections", "selectionProjection"]) {
      target[field] ??= {};
      for (const category of group.selections) {
        delete target[field][category];
        if (Object.hasOwn(entry[field], category)) target[field][category] = structuredClone(entry[field][category]);
      }
    }
  }
  return target;
}

export function compareSeasonConfigurations(before, after) {
  return SEASON_CONFIGURATION_GROUPS.map((group) => ({ id: group.id, label: group.label,
    changed: !same(captureSeasonConfiguration(before, group.id), captureSeasonConfiguration(after, group.id)) }));
}

// Explicitly walk equipped/selected content. Inventory items are retained by
// migration but must not become equipped effects. Do not guess from arbitrary
// strings (notes and instance IDs are not game content IDs).
export function inspectNestedSeasonReferences(build, add) {
  const visit = (value, path, fields) => {
    if (!value || typeof value !== "object") return;
    const elixirSlot=/^skills\.elixirs\.\d+$/u.test(path);
    for (const [key, child] of Object.entries(value)) {
      if (["inventory", "prismInventory", "inverseImageInventory", "slateInventory"].includes(key)) continue;
      const childPath = `${path}.${key}`;
      if (elixirSlot && key === 'skillId' && typeof child === 'string') {
        const elixir=SS14_EXTENSIONS.elixirs.find(entry=>entry.id===child);
        add(elixir?'skills':'elixirs',elixir?.itemId??child,childPath);
      } else if (fields[key] && !(elixirSlot && key==='bottleId' && (child==='base'||child==='special'))) {
        const category = fields[key];
        if (typeof child === "string") add(category, child, childPath);
        else if (Array.isArray(child)) child.forEach((id, index) => add(category, id, `${childPath}.${index}`));
      }
      visit(child, childPath, fields);
    }
  };
  visit(build?.hero, "hero", { branchId: "hero", traitId: "heroTraits", choiceIds: "heroTraits", memoryTypeId: "heroMemory", affixId: "heroMemoryAffixes" });
  visit(build?.skills, "skills", { skillId: "skills", supportId: "supports", modularizationId: "modularization", elixirId: "elixirs", bottleId: "elixirs", ingredientId: "ingredients", ingredientIds: "ingredients" });
  visit(build?.talents, "talents", { boardId: "talentTrees", treeSlug: "talentTrees", selectedNodeIds: "talents", coreTalentIds: "talents", prismId: "prisms", prismItemSlug: "prisms", inverseImageId: "inverseImages" });
  for (const [index, board] of (build?.talents?.boards ?? []).entries()) {
    for(const [id,points] of Object.entries(board?.nodePoints??{}))if(points>0)add('talents',id,`talents.boards.${index}.nodePoints.${id}`);
    const mirrored=Object.entries(board?.reflectedNodePoints??{}).filter(([,n])=>n>0);
    if(mirrored.length){
      const nodes=inverseGeometry(build,index)?.nodes??[];
      for(const [key] of mirrored){
        const source=nodes.find(n=>n.isReflected&&n.storageNodeId===key);
        add('talents',source?.flatItemId??key,`talents.boards.${index}.reflectedNodePoints.${key}`);
      }
    }
  }
  visit(build?.pact, "pact", { spiritId: "spirits", destinyId: "destiny", fateId: "destiny" });
  visit(build?.divinity, "divinity", { slateId: "slates", affixId: "divinityAffixes" });
  for (const [index, board] of (build?.divinity?.boards ?? []).entries()) {
    for (const [cellIndex, cell] of (board?.cells ?? []).entries()) {
      if (!cell?.slateInstanceId) continue;
      const instance = board.slateInventory?.find((row) => row.instanceId === cell.slateInstanceId);
      if (instance) visit(instance, `divinity.boards.${index}.cells.${cellIndex}`, { slateId: "slates", affixId: "divinityAffixes" });
      else add("slates", cell.slateInstanceId, `divinity.boards.${index}.cells.${cellIndex}.unresolved`);
    }
  }
}
