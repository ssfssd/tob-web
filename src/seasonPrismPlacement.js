import { CATALOG } from "./catalog.js";
import { RUNTIME_CATALOG } from "./data/runtimeCatalog.generated.js";
import { SS14_TALENT_LAYOUT } from "./data/ss14TalentLayout.generated.js";
import { inspectTalentPlacement, seasonTalentLayout } from "./seasonTalentLayout.js";
import { SS14_PRISM_AREA } from "./data/ss14PrismArea.generated.js";
import { createTalentBoardModel, getTalentTreeGrid, getPrismBaseAffixes, getPrismLegendaryAffixes,
  addPrismToInventory, placePrism, movePrism, unplacePrism } from "./talentBoardModel.js";
import { SS14_EXTENSIONS } from "./data/ss14Extensions.generated.js";
import { TLIDB_TALENT_KO_LOCALE } from "./data/tlidbTalentKoLocale.generated.js";

let model;
export function talentModel() {
  if (model) return model;
  const data = RUNTIME_CATALOG.datasets.talent_catalog;
  const trees = data.trees.map(tree => {
    const layout = seasonTalentLayout(tree.slug);
    return layout ? { ...tree, nodes: layout.nodes } : tree;
  });
  model = createTalentBoardModel({ ...data, trees }, { talentItems: CATALOG.talents });
  return model;
}
const prismPage = locale => SS14_EXTENSIONS.pages[locale+"/Ethereal_Prism"];
let catalog;
function prismCatalog() {
  if (catalog) return catalog;
  const en=prismPage("en"), ko=prismPage("ko");
  const choices=new Map();
  const items=[];
  if (en?.season==="SS14" && ko?.season==="SS14") {
    const lines=ko.parsed.body.split("\n"), enLines=en.parsed.body.split("\n");
    for (const item of talentModel().prismItems) {
      const name=TLIDB_TALENT_KO_LOCALE.prismItems[item.slug];
      if(name && lines.some(l=>l.startsWith(name+" ")) && enLines.some(l=>l.startsWith(item.slug.replaceAll("_"," ")+" "))) items.push({...item,name});
    }
    const unique=(rows,id)=>new Set(rows.filter(r=>r.id===id).map(r=>r.text));
    for(const row of ko.parsed.modifiers) {
      if (unique(ko.parsed.modifiers,row.id).size===1 && unique(en.parsed.modifiers,row.id).size===1 && /[가-힣]/u.test(row.text) && !/\p{Script=Han}/u.test(row.text))
        choices.set(row.id,{id:row.id,name:row.text});
    }
  }
  return catalog={items,choices};
}
export function seasonPrismChoices(slug,rarity) {
  const {items,choices}=prismCatalog(), m=talentModel();
  const item=items.find(i=>i.slug===slug);
  const options=rows=>rows.map(r=>choices.get(r.modifierId)).filter(Boolean);
  return {items,item,base:item?options(getPrismBaseAffixes(m,slug)):[],area:options(m.areaAffixes),
    rare:options(m.rareGaugeAffixes),legendary:item&&rarity==="legendary"?options(getPrismLegendaryAffixes(m,slug)):[]};
}
const fields={base:"baseAffixModifierId",area:"areaAffixModifierId",rare:"rareRandomAffixModifierId",legendary:"legendaryRandomAffixModifierId"};
// The login reply uses the enhanced legendary modifier where the editor
// stores a base choice. Both SS14 texts and the boost must agree exactly.
export function prismBaseChoice(id,base,kind){
  const {choices}=prismCatalog();
  if(!/^12243\d{5}$/u.test(id)||!choices.has(id))return;
  const original=id.replace(/^122/u,'121');
  if(!choices.has(original))return;
  const en=prismPage('en').parsed.modifiers;
  const line=key=>en.find(r=>r.id===key)?.text;
  if(kind==='area')return line(id)===line(original)&&choices.get(id).name===choices.get(original).name?original:undefined;
  const boost=line(base)?.match(/^\+(\d+) % to the effects of Random Affixes on this Prism$/u);
  if(!boost)return;
  const before=line(original),after=line(id);
  const amounts=before.match(/-?\d+(?:\.\d+)?/gu)??[];
  if(amounts.length!==1)return;
  const enhanced=Number(amounts[0])*(100+Number(boost[1]))/100;
  return before.replace(amounts[0],String(enhanced))===after?original:undefined;
}
export function describeSeasonPrism(item) {
  const choices=seasonPrismChoices(item.prismItemSlug,item.rarity);
  const lines=Object.entries(fields).flatMap(([key,field])=>{
    if(!item[field])return [];
    if(key==='rare'&&item.rarity==='legendary'&&item.appliedRareId&&
        prismBaseChoice(item.appliedRareId,item.baseAffixModifierId,key)===item[field])
      return [prismCatalog().choices.get(item.appliedRareId).name];
    return [choices[key].find(option=>option.id===item[field])?.name??'한국어 원문 미제공'];
  });
  return {name:choices.item?.name??'제노 프리즘',lines};
}
export function savedSeasonPrismNode(tree,placement) {
  return placement.nodeId??getTalentTreeGrid(talentModel(),tree).cells
    .find(cell=>cell.x===placement.x&&cell.y===placement.y)?.node?.flatItemId;
}
export function editSeasonPrism(build,edit) {
  const talents=build.talents, index=edit.slotIndex, itemId=edit.key, placed=talents?.placedPrism;
  if (!talents || !Number.isInteger(index) || index<1 || index>3 || !talents.boards?.[index]?.treeSlug)
    throw Error("전문 재능 패널을 선택하세요.");
  const m=talentModel();
  if(edit.kind==="prism-create") {
    const draft=edit.value, options=seasonPrismChoices(draft?.slug,draft?.rarity);
    if(!options.item?.supportedRarities.includes(draft.rarity)) throw Error("프리즘 종류와 희귀도를 선택하세요.");
    const item={instanceId:itemId,name:options.item.name,prismItemName:options.item.name,prismItemSlug:draft.slug,rarity:draft.rarity};
    for(const [key,field] of Object.entries(fields)) {
      if(key==="legendary"&&draft.rarity!=="legendary") continue;
      if(!options[key].some(o=>o.id===draft[key])) throw Error("SS14 프리즘 옵션을 선택하세요.");
      item[field]=draft[key];
    }
    const result=addPrismToInventory(m,talents,item);
    if(result.status!=="created") throw Error("프리즘을 보관할 수 없습니다.");
    if(draft.appliedRareId&&(draft.rarity!=='legendary'||prismBaseChoice(draft.appliedRareId,draft.base,'rare')!==draft.rare))
      throw Error('강화된 프리즘 옵션을 확인하세요.');
    talents.prismInventory=[{...result.item,prismItemName:item.name,...(draft.appliedRareId?{appliedRareId:draft.appliedRareId}:{})},...(talents.prismInventory??[])];
    return;
  }
  if ((talents.boards??[]).some(b=>b?.placedPrism || b?.prismSlots?.some(Boolean) || b?.placedInverseImage || b?.inverseImageSlots?.some(Boolean)))
    throw Error("기존 보드 단위의 배치 정보를 먼저 확인하세요.");
  if(edit.kind==="prism-remove" && (placed?.instanceId!==itemId || placed?.boardIndex!==index))
    throw Error("이 패널에 배치한 프리즘을 선택하세요.");
  if(edit.kind==="prism-place" && (placed && placed.instanceId!==itemId)) throw Error("기존 프리즘을 먼저 해제하세요.");
  const result=edit.kind==="prism-remove"?unplacePrism(m,talents,itemId):placed?movePrism(m,talents,itemId,index,edit.value):placePrism(m,talents,index,itemId,edit.value);
  if(!["unplaced","placed","moved"].includes(result.status)) throw Error(({
    "required-by-dependent":"프리즘을 선행 조건으로 쓰는 재능을 먼저 회수하세요.",
    "node-assigned":"포인트를 회수한 뒤 배치하세요.", "inverse-image-on-board":"이 패널의 역상을 먼저 해제하세요."
  })[result.status]??"배치할 프리즘과 재능 칸을 확인하세요.");
  talents.placedPrism=result.state.placedPrism;
}
export function inspectSeasonPrism(build, item, page) {
  const fail = reason => ({ supported: false, reason });
  const placement = inspectTalentPlacement(build, item, "prism");
  if (placement.reason) return fail(placement.reason);
  const { p, board, layout, anchor } = placement;
  if (Object.values(board.reflectedNodePoints ?? {}).some(Boolean)) return fail("이 패널에 거울 재능 포인트가 남아 있습니다.");
  if (page?.sourcePageSha256 !== SS14_TALENT_LAYOUT.prismSha256 || page.season !== "SS14")
    return fail("프리즘의 SS14 옵션을 확인할 수 없습니다.");
  const extra = Object.keys(item).some(k => /(?:Effect|Multiplier|rolls)$/u.test(k)
    || k.endsWith("ModifierId") && !Object.values(fields).includes(k) && item[k] != null);
  if (extra) return fail("별도 강화·추가 옵션이 있는 프리즘은 계산 미지원입니다.");
  const unique = id => {
    const matches = [...new Map(page.parsed.modifiers.filter(r => r.id === id).map(r => [r.text, r])).values()];
    return matches.length === 1 ? matches[0] : null;
  };
  const base = unique(item.baseAffixModifierId)?.text.match(/^[+](\d+) % to the effects of Random Affixes on this Prism$/u);
  const area = unique(item.areaAffixModifierId);
  const rare = unique(item.rareRandomAffixModifierId);
  const effect = rare?.text.match(/^All (Micro|Medium|Legendary Medium) Talent within the area also gain: ([\s\S]+)$/u);
  const shape = SS14_TALENT_LAYOUT.areas[item.areaAffixModifierId];
  if (!shape || area?.text !== `The area of effect expands to ${shape.width}x${shape.height} Rectangle`)
    return fail("프리즘 범위를 확인할 수 없습니다.");
  const m = talentModel();
  const definition = m.prismItemBySlug.get(item.prismItemSlug);
  if (!definition?.supportedRarities.includes(item.rarity)
    || !getPrismBaseAffixes(m, definition.slug).some(r => r.modifierId === item.baseAffixModifierId)
    || !m.rareGaugeAffixes.some(r => r.modifierId === item.rareRandomAffixModifierId))
    return fail("프리즘 종류와 옵션이 일치하지 않습니다.");
  const left = p.x - shape.anchorColumn, top = p.y - shape.anchorRow;
  const inside = c => c.x >= left && c.x < left + shape.width && c.y >= top && c.y < top + shape.height;
  const coordinates = layout.nodes.filter(inside).map(({ x, y }) => ({ x, y }));
  const blessingText = unique(item.legendaryRandomAffixModifierId)?.text;
  const phantasm = item.rarity === 'legendary' && item.prismItemSlug === 'Ethereal_Prism:_Phantasmagoria'
    && item.legendaryRandomAffixModifierId === '1224310011' && item.rareRandomAffixModifierId === '1214300551'
    && (!item.appliedRareId || item.appliedRareId === '1224300551')
    && prismBaseChoice('1224300551', item.baseAffixModifierId, 'rare') === item.rareRandomAffixModifierId
    && blessingText === 'When activating 2 Legendary Medium Talent within the area, +2 to Max Tenacity Blessing Stacks';
  if (!(phantasm || item.rarity === "rare" && !item.legendaryRandomAffixModifierId) || item.baseAffixModifierId !== "1204200001"
     || definition.baseAffixModifierId !== item.baseAffixModifierId || !base || !effect)
    return { ...fail("핵심 재능 변환·레전드 옵션은 계산 미지원입니다."), coordinates };
  const type = { Micro: "micro", Medium: "medium", "Legendary Medium": "legendary" }[effect[1]];
  const affected = [];
  for (const [id, points] of Object.entries(board.nodePoints ?? {})) {
    if (points === 0) continue;
    const node = layout.byId.get(id);
    if (!node || !Number.isInteger(points) || points < 1 || points > node.maxPoints)
      return fail("프리즘 패널의 재능과 포인트를 확인하세요.");
    if (inside(node) && node.nodeType === type) affected.push({ id, points, x: node.x, y: node.y });
  }
  const count = affected.reduce((n, a) => n + a.points, 0);
  return { supported: true, boardIndex: p.boardIndex, suppressedNodeId: anchor.flatItemId, affected,
    ...(phantasm && {tenacityBonus: affected.length >= 2 ? 2 : 0, blessingText}),
    type, effectText: effect[2], multiplier: (1 + Number(base[1]) / 100) * count,
    areaReceipt: item.areaAffixModifierId === "1214308011" ? SS14_PRISM_AREA
      : { ...shape, season: "SS14", sourceUrl: "https://tlidb.com/en/Hyperlink", sourcePageSha256: SS14_TALENT_LAYOUT.helpSha256 },
    coordinates };
}
