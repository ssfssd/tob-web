import { SS14_MEMORIES } from "./data/ss14Memories.generated.js";
import { SS14_COMPONENTS } from "./data/ss14Components.generated.js";
import { SS14_RULES } from "./data/ss14Rules.generated.js";
import { TALENT_SUBTREE_SLUGS_BY_GOD } from './talentBoardModel.js';
import { SS14_SPIRIT_NAMES } from "./data/ss14SpiritNames.generated.js";
import { ss14DropNames, ss14PactIcons } from './data/ss14PactIndex.generated.js';
import { getCatalogItems } from "./catalog.js";
import { createDefaultSkillState, getSkillEnergyUsage } from "./skillRuntimeModel.js";
import { rebindSeasonSkillInputs } from './seasonSkillInputs.js';
import { clearTheaElixirTiming } from './seasonTheaEvents.js';
import { captureSeasonConfiguration } from "./seasonConfiguration.js";
import { pinSeasonComponentReceipts } from "./seasonComponents.js";
import { SS14_CURRENT_DATABASE } from "./data/ss14CurrentDatabase.generated.js";
import { seasonDestinyOptions, pactNodeActive, validFateLayout, pactAllocationKeys } from './seasonDestiny.js';
import { EMPTY_TRAIT_MEMORY } from "./seasonHeroSelection.js";
import { memoryQuality } from './seasonMemoryQuality.js';
import { editSeasonPrism } from './seasonPrismPlacement.js';
import {editInverse,inverseGeometry} from './seasonInverseImage.js';

const ko = value => typeof value === "string" && /[가-힣]/u.test(value) && !/\p{Script=Han}/u.test(value) ? value : "한국어 원문 미제공";
const verified = page => page?.season === "SS14" && page.sourceSeasonEvidence?.actualSeason === 14 && page.sourceSeasonEvidence.verificationComplete;
const memoryOptions=new WeakMap();
export function seasonMemoryOptions(index) {
  const type = SS14_MEMORIES.types[index];
  if (!type) return null;
  if(memoryOptions.has(type))return memoryOptions.get(type);
  const row = ref => ref && SS14_MEMORIES.pages[`ko/${ref.slug}`]?.rows.find(r => r.id === ref.modifierId);
  const options={ ...type, name: ko(SS14_MEMORIES.pages[`ko/${type.sourcePath}`]?.name),
    bases: type.baseGroups.map(group => ({ id: group.id, name: ko(row(group.rows[0])?.text).replace(/\s*\+[\d,.]+\s*%?$/u, '').trim() })),
    affixes: type.affixGroups.flatMap(group => group.tiers.filter(t => t.ref && row(t.ref)).map(t => ({
      id: `${group.id}|${t.tierId}`, groupId: group.id, tierId: t.tierId, tier: row(t.ref).tier, kind: group.kind, name: ko(row(t.ref).text),
    }))) };
  memoryOptions.set(type,options);
  return options;
}
export function seasonTalentBoards() {
  return Object.values(SS14_COMPONENTS.pages).filter(p => p.locale === "en" && p.category === "talents" && verified(p))
    .map(p => ({ id: p.slug, name: ko(SS14_COMPONENTS.pages[p.sourceUrl.replace("/en/", "/ko/")]?.parsed.name) }));
}
export function talentPanelGroups(build,index) {
  const boards=build.talents?.boards??[];
  const used=new Set(boards.filter((_,i)=>i!==index).map(b=>b?.treeSlug));
  const catalog=new Map(seasonTalentBoards().map(t=>[t.id,t]));
  return Object.entries(TALENT_SUBTREE_SLUGS_BY_GOD).filter(([god])=>index!==1||boards[0]?.treeSlug===god).map(([god,children])=>({
    god:catalog.get(god), choices:(index===0?[god]:children).filter(id=>!used.has(id)).map(id=>catalog.get(id)).filter(Boolean)
  })).filter(g=>g.god&&g.choices.length);
}
export function canMoveTalentPanel(build,from,to) {
  const boards=build.talents?.boards??[];
  if(from===to||![from,to].every(i=>Number.isInteger(i)&&i>=1&&i<=3)||!boards[from]?.treeSlug)return false;
  const fits=(slug,i)=>!slug||(i===1?TALENT_SUBTREE_SLUGS_BY_GOD[boards[0]?.treeSlug]?.includes(slug)
    :Object.values(TALENT_SUBTREE_SLUGS_BY_GOD).some(children=>children.includes(slug)));
  return Boolean(fits(boards[from].treeSlug,to)&&fits(boards[to]?.treeSlug,from));
}
function moveTalentPanel(target,from,to){
  if(!canMoveTalentPanel(target,from,to))throw Error('이동할 수 있는 전문 재능 패널을 선택하세요.');
  const talents=target.talents, boards=talents.boards;
  const swap=index=>index===from?to:index===to?from:index;
  while(boards.length<=to)boards.push({boardId:null,slotType:'sub',treeSlug:null,nodePoints:{},reflectedNodePoints:{},selectedNodeIds:[],coreTalentIds:[]});
  [boards[from],boards[to]]=[boards[to],boards[from]];
  for(const placed of [talents.placedPrism,talents.placedInverseImage]){
    if(placed)placed.boardIndex=swap(placed.boardIndex);
  }
  const inputs=target.ss14Inputs;
  if(inputs.componentConditions)inputs.componentConditions=Object.fromEntries(Object.entries(inputs.componentConditions)
    .map(([key,value])=>[key.replace(/^(talents\.boards\.)([1-3])(?=[.:]|$)/u,(_,prefix,i)=>prefix+swap(Number(i))),value]));
}
export function seasonTalentNodes(slug) {
  const en = SS14_COMPONENTS.pages[`https://tlidb.com/en/${slug}`];
  const korean = SS14_COMPONENTS.pages[`https://tlidb.com/ko/${slug}`];
  if (!verified(en) || !verified(korean)) return [];
  return [...getCatalogItems("talents"), ...SS14_CURRENT_DATABASE.identities.filter(i=>i.categoryId==="talents")].flatMap(item => {
    const match = item.tlidbText?.en?.sourceRecordKey?.match(/^data-(?:talent-)?id:(\d+):(regular|core)$/u);
    const row = match && en.parsed.entries.find(r => r.id === match[1] && r.section === match[2]);
    const translated = row && korean.parsed.entries.find(r => r.id === row.id && r.section === row.section);
    const rule = SS14_RULES.talents[slug]?.nodes[item.id.replace(/^talents-/u, "")];
    // Core identities come from the shared Talent index; the current board's
    // verified SS14 row and rule establish membership and numeric authority.
    const core = item.tags?.includes("coreTalent") === true;
    if (!translated || !rule || (!core && item.tlidbText?.en?.sourceUrl !== en.sourceUrl)
      || SS14_RULES.talents[slug]?.sourcePageSha256 !== en.sourcePageSha256) return [];
    return [{ id: item.id, name: ko(translated.name), detail: ko(translated.detail), core, iconUrl: row.iconUrl,
      max: rule.maxPoints, required: rule.requiredPoints }];
  }).sort((a, b) => a.required - b.required || a.id.localeCompare(b.id));
}
export function setSeasonCoreTalent(board,node,value) {
  const sameSlot=id=>SS14_RULES.talents[board.treeSlug]?.nodes[id.replace(/^talents-/u,'')]?.requiredPoints===node.required;
  const keep=(board.coreTalentIds??[]).filter(id=>id!==node.id && (!value||!sameSlot(id)));
  board.coreTalentIds=value?[...keep,node.id]:keep;
}
const dropNames=new Set(ss14DropNames);
export const seasonSpiritIcon=id=>ss14PactIcons[SS14_SPIRIT_NAMES[id]?.name];
let spiritOptions;
export function seasonSpiritOptions() {
  return spiritOptions??=SS14_COMPONENTS.spiritIdentities.flatMap(identity => {
    const page = SS14_COMPONENTS.pages[`https://tlidb.com/en/${identity.id}`];
    const korean = SS14_COMPONENTS.pages[`https://tlidb.com/ko/${identity.id}`];
    if (!verified(page) || !verified(korean)) return [];
    const label = SS14_SPIRIT_NAMES[identity.catalogId];
    if ((label?.structurePageSha256 ?? label?.sourcePageSha256) !== korean.sourcePageSha256) return [];
    const drop=dropNames.has(label.name);
    return [{ id: identity.catalogId, aliases: [identity.id, ...identity.aliases], name: ko(label.name), levels: page.parsed.levelAffixes.map(row => row.level), page, korean, drop }];
  });
}

export function selectedSeasonSpirit(id, options = seasonSpiritOptions()) {
  return options.find(option => option.id === id || option.aliases.includes(id));
}
function capture(target, group) {
  target.ss14Inputs.configurations ??= {};
  target.ss14Inputs.configurations[group] = captureSeasonConfiguration(target, group);
  target.ss14Inputs.componentReceipts = { ...target.ss14Inputs.componentReceipts, ...pinSeasonComponentReceipts(target, [group]) };
}
export function editNativeSeasonSelection(target, edit) {
  const index = edit.slotIndex;
  if (edit.kind === "hero-level") {
    if (!Number.isInteger(edit.value) || edit.value < 1 || edit.value > 100) throw new Error("히어로 레벨을 1~100으로 입력하세요.");
    target.heroLevel = edit.value; target.hero = { ...target.hero, level: edit.value }; capture(target, "hero");
  } else if (edit.kind === "skills-reset") {
    const inputs = target.ss14Inputs;
    if(inputs.dps){
      delete inputs.dps.periodicBurstUptime;
      if(inputs.dps.skills?.[0])delete inputs.dps.skills[0].periodicBurstUptime;
    }
    target.skills = { ...createDefaultSkillState(), energyMax: target.skills?.energyMax ?? 525 };
    target.skillLevels = Array(9).fill(0);
    delete target.skillSeals;
    for (const group of ['selections', 'selectionProjection']) {
      target[group] = { ...target[group], skills: Array(9).fill(null), supports: [] };
    }
    inputs.selectionMode = 'isolated-v1';
    inputs.selections = { ...inputs.selections, gear: inputs.selections?.gear ?? {},
      skills: Object.fromEntries(Array.from({length:9}, (_, i) => [i, null])) };
    inputs.skills = {};
    inputs.supports = {};
    inputs.supportSelections = {};
    for (let i = 0; i < 9; i++) rebindSeasonSkillInputs(inputs, i, null);
    for (const i of [0,1]) clearTheaElixirTiming(inputs,i);
    for (const key of Object.keys(inputs.extensionInputs ?? {})) {
      if (/^(module|elixir|ingredient):/u.test(key)) delete inputs.extensionInputs[key];
    }
    for (const key of Object.keys(inputs.componentConditions ?? {})) {
      if (key.startsWith('skills.')) delete inputs.componentConditions[key];
    }
    capture(target, 'skills');
  } else if (edit.kind === "support-count") {
    if (!Number.isInteger(edit.rowIndex) || edit.rowIndex < 0 || edit.rowIndex > 8) throw new Error("스킬 칸을 확인하세요.");
    const slot = edit.rowIndex < 5 ? target.skills.active[edit.rowIndex] : target.skills.passive[edit.rowIndex - 5];
    if (!slot?.skillId || !Number.isInteger(edit.value) || edit.value < 0 || edit.value > 5) throw new Error("보조 칸을 0~5개로 선택하세요.");
    if (slot.supports?.slice(edit.value).some(Boolean)) throw new Error("닫을 칸의 보조 스킬을 먼저 해제하세요.");
    const previous = slot.unlockedSupportCount;
    slot.unlockedSupportCount = edit.value;
    const energy = getSkillEnergyUsage(target.skills);
    if (edit.value > (previous ?? 0) && energy.over > 0) {
      slot.unlockedSupportCount = previous;
      throw new Error(`스킬 에너지 한도 초과 (${energy.used}/${energy.maximum}).`);
    }
    capture(target, "skills");
  } else if (["memory-selection", "memory-affix", "memory-enhancement", "memory-quality", "memory-tier"].includes(edit.kind)) {
    const options = Number.isInteger(index) && index >= 0 && index < 3 && seasonMemoryOptions(index);
    if (!options) throw new Error("추억 칸을 확인하세요.");
    target.ss14Inputs.heroMemoryMode = "configured-v1";
    target.ss14Inputs.equippedTraitLevels=(target.ss14Inputs.equippedTraitLevels??0)|(1<<index);
    target.hero ??= {}; target.hero.memories ??= [];
    while(target.hero.memories.length<index)target.hero.memories.push(null);
    const memory = target.hero.memories[index];
    if (edit.kind === "memory-selection") {
      if (edit.value && !options.bases.some(row => row.id === edit.value)) throw new Error("SS14 추억의 기본 옵션을 선택하세요.");
      target.hero.memories[index] = edit.value && edit.enhancedBase && memory ? {...memory,baseAttributeId:edit.value,ss14BaseModel:1} : edit.value ? { instanceId: `ss14-memory-${index}`, memoryTypeId: options.flatCatalogId, ...(edit.enhancedBase?{ss14BaseModel:1}:{}),
        baseAttributeId: edit.value, enhancement: 1, fixedAffixIds: [], randomAffixIds: [], affixRolls: {} } : null;
      const choices = target.ss14Inputs.heroSelection?.choices;
      const level = [45, 60, 75][index];
      if (edit.value && choices?.[level] === EMPTY_TRAIT_MEMORY) delete choices[level];
      if(edit.value && Array.isArray(choices?.[level]) && choices[level].includes(EMPTY_TRAIT_MEMORY)) {
        choices[level]=choices[level].map(k=>k===EMPTY_TRAIT_MEMORY?"":k);
        if(!choices[level].some(Boolean))delete choices[level];
      }
    } else {
      if (!memory) throw new Error("추억 기본 옵션을 먼저 선택하세요.");
      if(edit.enhancedBase && ['memory-enhancement','memory-quality'].includes(edit.kind)) {
        memory.ss14BaseModel=1;
        if(target.ss14Inputs.memoryBases)delete target.ss14Inputs.memoryBases[index];
      }
      if (edit.kind === "memory-quality") {
        const quality = memoryQuality(edit.value);
        if (edit.value !== "" && !quality) throw new Error("추억 희귀도를 확인하세요.");
        if (quality && ((!edit.enhancedBase && memory.enhancement > quality.maxLevel) || memory.randomAffixIds.length > quality.randomLimit))
          throw new Error(`${quality.name} 추억은 강화 ${quality.maxLevel}단계, 랜덤 옵션 ${quality.randomLimit}개까지입니다. 현재 구성을 먼저 조정하세요.`);
        if (quality) {
          memory.ss14Quality = quality.id;
          memory.enhancement = Math.min(memory.enhancement,quality.maxLevel);
        } else delete memory.ss14Quality;
        capture(target, "hero");
        return true;
      }
      if (edit.kind === "memory-enhancement") {
        const maxLevel = memoryQuality(memory.ss14Quality)?.maxLevel ?? 50;
        if (!Number.isInteger(edit.value) || edit.value < 1 || edit.value > maxLevel) throw new Error(`추억 강화는 1~${maxLevel}단계에서 선택하세요.`);
        memory.enhancement = edit.value;
      } else {
        if (edit.kind === 'memory-tier') {
          const tierId = edit.value || memory.affixRolls?.[edit.key]?.tierId;
          edit = {...edit, kind:'memory-affix', key:edit.key+'|'+tierId, value:edit.value ? 1 : 0};
        }
        const option = options.affixes.find(row => row.id === edit.key);
        if (!option || ![0, 1].includes(edit.value)) throw new Error("SS14 추억 옵션을 선택하세요.");
        const key = option.kind === "fixed" ? "fixedAffixIds" : "randomAffixIds";
        const selected = memory[key].filter(id => id !== option.groupId);
          const limit = option.kind === 'random' ? memoryQuality(memory.ss14Quality)?.randomLimit ?? 2 : 2;
          if (edit.value && selected.length >= limit) throw new Error(`이 추억의 ${option.kind === 'random' ? '랜덤' : '고유'} 옵션은 ${limit}개까지 선택할 수 있습니다.`);
        const previous=memory[key].indexOf(option.groupId);
        const position=Number.isInteger(edit.position)?edit.position:previous;
        if(edit.value)selected.splice(position>=0 && position<=selected.length?position:selected.length,0,option.groupId);
        memory[key] = selected;
        if (edit.value) memory.affixRolls[option.groupId] = { tierId: option.tierId, rolls: {} };
        else delete memory.affixRolls[option.groupId];
      }
    }
    if (edit.kind!=='memory-affix' && target.ss14Inputs.memoryBases) delete target.ss14Inputs.memoryBases[index];
    const prefix=edit.kind==='memory-affix'?`hero.memories.${index}.${options.affixes.find(o=>o.id===edit.key).kind}.${options.affixes.find(o=>o.id===edit.key).groupId}:`:`hero.memories.${index}.`;
    if (!(edit.enhancedBase && (edit.kind==='memory-enhancement'||edit.kind==='memory-selection'&&memory&&edit.value))) {
      for (const key of Object.keys(target.ss14Inputs.memoryRolls ?? {})) if (key.startsWith(prefix)) delete target.ss14Inputs.memoryRolls[key];
    }
    capture(target, "hero");
  } else if(edit.kind==='inverse-discard'||edit.kind==='prism-discard'){
    const t=target.talents,inverse=edit.kind==='inverse-discard';
    const field=inverse?'inverseImageInventory':'prismInventory',placed=inverse?t?.placedInverseImage:t?.placedPrism;
    const matches=i=>(i.instanceId??i.id)===edit.key;
    if(placed?.instanceId===edit.key||!t?.[field]||t[field].filter(matches).length!==1||
        t.boards.some(b=>b?.placedPrism||b?.placedInverseImage||b?.prismSlots?.some(Boolean)||b?.inverseImageSlots?.some(Boolean)))
      throw Error('배치되지 않은 보관함 항목을 선택하세요.');
    t[field]=t[field].filter(i=>!matches(i));
    capture(target,'talents');
  } else if (["inverse-create","inverse-place","inverse-remove","inverse-point"].includes(edit.kind)) {
    const board=target.talents?.boards?.[index];
    if(edit.kind==='inverse-point'){
      const n=inverseGeometry(target,index)?.nodes.find(n=>n.isReflected&&n.storageNodeId===edit.key);
      const source=n&&seasonTalentNodes(board.treeSlug).find(r=>r.id===n.flatItemId);
      if(!source||!Number.isInteger(edit.value)||edit.value<0||edit.value>source.max)throw Error('거울 재능의 포인트를 확인하세요.');
      board.reflectedNodePoints??={};
      if(edit.value)board.reflectedNodePoints[edit.key]=edit.value;
      else delete board.reflectedNodePoints[edit.key];
    }else{
      if(edit.kind==='inverse-place'&&!seasonTalentNodes(board?.treeSlug).some(n=>!n.core&&n.id===edit.value))throw Error('SS14 재능 칸을 선택하세요.');
      editInverse(target,edit);
    }
    capture(target,'talents');
  } else if (["prism-create","prism-place","prism-remove"].includes(edit.kind)) {
    if(edit.kind==="prism-place"&&!seasonTalentNodes(target.talents?.boards?.[index]?.treeSlug).some(n=>!n.core&&n.id===edit.value))
      throw Error("SS14 패널의 일반 재능 칸을 선택하세요.");
    editSeasonPrism(target,edit);
    capture(target,"talents");
  } else if (["talent-board", "talent-swap", "talent-node", "talent-reset"].includes(edit.kind)) {
    if (!Number.isInteger(index) || index < 0 || index > 3) throw new Error("재능 패널을 확인하세요.");
    target.talents ??= { boards: [] };
    if(edit.kind==='talent-swap'){
      moveTalentPanel(target,index,edit.value);
    }else if (edit.kind === "talent-reset") {
      const board=target.talents.boards[index];
      if(!board?.treeSlug)throw new Error('재능 패널을 먼저 선택하세요.');
      board.nodePoints={};board.reflectedNodePoints={};board.selectedNodeIds=[];board.coreTalentIds=[];
    } else if (edit.kind === "talent-board") {
      if (target.talents.boards[index]?.treeSlug === edit.value) return true;
      if (edit.value && !talentPanelGroups(target,index).some(group=>group.choices.some(b=>b.id===edit.value))) throw new Error("이 칸에 장착할 수 있는 재능 패널을 선택하세요.");
      if(index===0 && target.talents.boards[1]?.treeSlug && !TALENT_SUBTREE_SLUGS_BY_GOD[edit.value]?.includes(target.talents.boards[1].treeSlug))
        throw new Error("다른 계열로 바꾸려면 두 번째 재능 패널을 먼저 해제하세요.");
      if ([target.talents.placedPrism, target.talents.placedInverseImage].some(p => p?.boardIndex === index)) throw new Error("배치된 프리즘·역상을 먼저 해제하세요.");
      while(target.talents.boards.length<index) target.talents.boards.push({treeSlug:null,nodePoints:{},coreTalentIds:[]});
      target.talents.boards[index] = { boardId: null, slotType: index ? "sub" : "main", treeSlug: edit.value || null,
        nodePoints: {}, reflectedNodePoints: {}, selectedNodeIds: [], coreTalentIds: [] };
    } else {
      const board = target.talents.boards[index];
      const node = seasonTalentNodes(board?.treeSlug).find(n => n.id === edit.key);
      if (!node || !Number.isInteger(edit.value) || edit.value < 0 || edit.value > node.max) throw new Error("SS14 재능 포인트 상한을 확인하세요.");
      const mirror=target.talents.placedInverseImage;
      if(edit.value&&!node.core&&mirror?.boardIndex===index&&!inverseGeometry(target,index)?.nodes.some(n=>!n.isReflected&&n.flatItemId===node.id))
        throw Error('거울 반사로 대체된 재능 칸입니다.');
      if (node.core) setSeasonCoreTalent(board,node,edit.value);
      else {
        board.nodePoints ??= {};
        if (edit.value) board.nodePoints[node.id] = edit.value; else delete board.nodePoints[node.id];
        board.selectedNodeIds = Object.keys(board.nodePoints);
      }
    }
    const ids = target.talents.boards.flatMap(b => [...Object.entries(b?.nodePoints ?? {}).filter(([, n]) => n > 0).map(([id]) => id), ...(b?.coreTalentIds ?? [])]);
    target.selections = { ...target.selections, talents: ids };
    target.selectionProjection = { ...target.selectionProjection, talents: ids };
    capture(target, "talents");
  } else if (edit.kind === 'fate-slot' || edit.kind === 'destiny-selection' && /^extra-/.test(edit.key)) {
    const slot = target.pact?.slots?.[index], spirit = selectedSeasonSpirit(slot?.spirit?.spiritId);
    if (!Number.isInteger(index) || index < 0 || index > 2 || !spirit || spirit.drop) throw new Error('전투 정령을 선택하세요.');
    let shell = slot.undeterminedFate;
    if (shell && !validFateLayout(shell)) throw new Error('기존 미정 숙명의 배치를 확인하세요.');
    const prefix = `pact.slots.${index}.undeterminedFate.slots.`;
    let cleared;
    if (edit.kind === 'fate-slot' && ['micro','medium'].includes(edit.value)) {
      if (!shell) {
        const id = `ss14-fate-${index}`;
        shell = slot.undeterminedFate = {instanceId:id, destiny:{instanceId:id+'-item',destinyId:'destiny-undetermined-fate'},slots:[]};
      }
      if (shell.slots.length >= 5) throw new Error('추가 슬롯은 최대 5칸입니다.');
      shell.slots.push({slotType:edit.value,slotId:`${shell.instanceId}:slot:${shell.slots.length}`,installedDestiny:null});
    } else if (edit.kind === 'fate-slot' && edit.value === 'remove' && shell) {
      cleared = shell.slots.length - 1;
      shell.slots.pop();
      if (!shell.slots.length) slot.undeterminedFate = null;
      if(slot.inactiveNodes)slot.inactiveNodes=slot.inactiveNodes.filter(key=>pactAllocationKeys(slot).includes(key));
    } else if (edit.kind === 'destiny-selection' && /^extra-[0-4]$/u.test(edit.key)) {
      const n = Number(edit.key.at(-1)), child = shell?.slots[n];
      if (!child || edit.value && !seasonDestinyOptions(child.slotType === 'micro' ? 'innerRing1' : 'midRing1').some(o=>o.id===edit.value)) throw new Error('슬롯 크기에 맞는 운명을 선택하세요.');
      if ((child.installedDestiny?.destinyId ?? child.destiny?.destinyId ?? '') === edit.value) return true;
      delete child.destiny;
      child.installedDestiny = edit.value ? {instanceId:`ss14-extra-${index}-${n}`,destinyId:edit.value} : null;
      cleared = n;
    } else throw new Error('미정 숙명의 추가 슬롯을 확인하세요.');
    if (cleared !== undefined) for (const key of Object.keys(target.ss14Inputs.destinyRolls ?? {}))
      if (key.startsWith(prefix+cleared+':')) delete target.ss14Inputs.destinyRolls[key];
    capture(target,'pact');
  } else if (edit.kind === 'pact-allocation') {
    const slot=target.pact?.slots?.[index];
    const spirit=selectedSeasonSpirit(slot?.spirit?.spiritId);
    if (!spirit || spirit.drop) throw new Error('전투 정령의 활성 노드를 선택하세요.');
    if(edit.key==='recorded'&&edit.fatePoint===true)slot.fatePoint=true;
    const keys=pactAllocationKeys(slot);
    if(edit.key==='recorded'){
      if(!Array.isArray(edit.value)||edit.value.some(k=>!keys.includes(k)))throw new Error('정령 계약 경로를 확인하세요.');
      slot.inactiveNodes=keys.filter(k=>!edit.value.includes(k));
      delete slot.loginPoints;
    }else if(edit.key==='provenance'){
      const {earlier,prerequisites}=edit.value??{};
      if([earlier,prerequisites].some(a=>!Array.isArray(a)||a.some(k=>!keys.includes(k)||!pactNodeActive(slot,k))))
        throw new Error('가져온 정령 계약 칸을 확인하세요.');
      slot.loginPoints={earlier:[...earlier],prerequisites:[...prerequisites]};
    }else if(edit.key==='sequence'){
      const available=keys.filter(key=>!pactNodeActive(slot,key));
      if(!Number.isInteger(edit.value)||edit.value<1||edit.value>available.length)throw new Error('이 정령에 투자할 포인트 수를 확인하세요.');
      slot.inactiveNodes=available.slice(edit.value);
    } else {
      if(![0,1].includes(edit.value)||edit.key!=='all' && !keys.includes(edit.key))throw new Error('정령의 노드를 확인하세요.');
      slot.inactiveNodes=keys.filter(k=>edit.key==='all'||edit.key===k ? !edit.value : !pactNodeActive(slot,k));
    }
    if(!slot.inactiveNodes?.length)delete slot.inactiveNodes;
    if(slot.loginPoints&&edit.key!=='provenance'){
      for(const name of ['earlier','prerequisites'])slot.loginPoints[name]=slot.loginPoints[name].filter(k=>pactNodeActive(slot,k)&&edit.key!=='all'&&k!==edit.key);
      if(!slot.loginPoints.earlier.length&&!slot.loginPoints.prerequisites.length)delete slot.loginPoints;
    }
    capture(target,'pact');
  } else if (edit.kind === 'destiny-selection') {
    if(!Number.isInteger(index)||index<0||index>2)throw new Error('정령 칸을 확인하세요.');
    const slot=target.pact?.slots?.[index];
    const spirit=selectedSeasonSpirit(slot?.spirit?.spiritId);
    if(!spirit?.page.parsed.rings.some(r=>r.slotId===edit.key))throw new Error('정령의 운명 장착 칸을 확인하세요.');
    if(edit.value&&!seasonDestinyOptions(edit.key).some(o=>o.id===edit.value))throw new Error('이 칸에 장착할 SS14 운명을 선택하세요.');
    if(edit.value&&!pactNodeActive(slot,edit.key))throw new Error('링을 활성화한 뒤 운명을 장착하세요.');
    if((slot.rings?.[edit.key]?.installedDestiny?.destinyId??'')===edit.value)return true;
    slot.rings??={};slot.rings[edit.key]??={};
    if(edit.value)slot.rings[edit.key].installedDestiny={instanceId:`ss14-destiny-${index}-${edit.key}`,destinyId:edit.value};
    else delete slot.rings[edit.key].installedDestiny;
    for(const key of Object.keys(target.ss14Inputs.destinyRolls??{}))if(key.startsWith(`pact.slots.${index}.rings.${edit.key}:`))delete target.ss14Inputs.destinyRolls[key];
    capture(target,'pact');
  } else if (["spirit-selection", "spirit-level"].includes(edit.kind)) {
    if (!Number.isInteger(index) || index < 0 || index > 2) throw new Error("정령 칸을 확인하세요.");
    target.pact ??= {}; target.pact.slots ??= [];
    if (edit.kind === "spirit-selection") {
      const option = seasonSpiritOptions().find(row => row.id === edit.value);
      if (edit.value && !option) throw new Error("SS14 정령을 선택하세요.");
      const currentId=target.pact.slots[index]?.spirit?.spiritId;
      if((currentId??'')===edit.value || option && option.aliases.includes(currentId))return true;
      for(const key of Object.keys(target.ss14Inputs.destinyRolls??{}))if(key.startsWith(`pact.slots.${index}.`))delete target.ss14Inputs.destinyRolls[key];
      const spirit = option ? { spiritId: option.id, level: option.levels[0] } : null;
      if (option && !option.drop && edit.missingRank === true) {
        spirit.level = Math.max(...option.levels);
        spirit.assumedMaxLevel = true;
      }
      target.pact.slots[index] = { spirit, rings: {} };
    } else {
      const slot = target.pact.slots[index];
      if (!selectedSeasonSpirit(slot?.spirit?.spiritId)?.levels.includes(edit.value)) throw new Error("정령 레벨을 확인하세요.");
      slot.spirit.level = edit.value;
      delete slot.spirit.assumedMaxLevel;
      if(edit.earlierLogin===true)slot.spirit.earlierLogin=true;
      else delete slot.spirit.earlierLogin;
      if(edit.rememberedLevel===true)slot.spirit.rememberedLevel=true;
      else delete slot.spirit.rememberedLevel;
    }
    capture(target, "pact");
  } else return false;
  return true;
}
