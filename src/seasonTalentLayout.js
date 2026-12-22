import {SS14_COMPONENTS} from './data/ss14Components.generated.js';
import {SS14_RULES} from './data/ss14Rules.generated.js';
import {SS14_TALENT_LAYOUT} from './data/ss14TalentLayout.generated.js';
import {TALENT_SUBTREE_SLUGS_BY_GOD} from './talentBoardModel.js';

const types=new Map([['Micro Talent','micro'],['Medium Talent','medium'],['Legendary Medium Talent','legendary']]);
const cells=new Map();

// Immutable SS14 topology only. Placement, item values and points are always read from the current draft.
export function seasonTalentLayout(slug) {
  const layout=SS14_TALENT_LAYOUT.trees[slug],rules=SS14_RULES.talents[slug];
  const page=SS14_COMPONENTS.pages[rules?.sourceUrl];
  if(!layout||!rules||SS14_TALENT_LAYOUT.season!=='SS14'||page?.season!=='SS14'
    ||page.slug!==slug||!page.sourceSeasonEvidence?.verificationComplete||page.sourceSeasonEvidence.actualSeason!==14
    ||layout.sourcePageSha256!==rules.sourcePageSha256||layout.sourcePageSha256!==page.sourcePageSha256)return null;
  if(cells.has(slug))return cells.get(slug);
  const links=new Map(layout.links),nodes=[];
  const xy=index=>({x:index%7,y:Math.floor(index/7)});
  for(const [i,id] of layout.ids.entries()){
    if(!id)continue;
    const dataId=String(id),rule=rules.nodes[dataId],entries=page.parsed.entries.filter(e=>e.id===dataId);
    const nodeType=types.get(entries[0]?.name),parent=links.get(i);
    if(!nodeType||!rule||entries.length!==1||parent!==undefined&&!layout.ids[parent])return null;
    nodes.push({dataId,flatItemId:'talents-'+dataId,...xy(i),nodeType,maxPoints:rule.maxPoints,
      prerequisite:parent===undefined?null:xy(parent)});
  }
  const result={nodes,byId:new Map(nodes.map(n=>[n.flatItemId,n])),rules,page};
  cells.set(slug,result);
  return result;
}

export function selectedTalentItem(inventory,selected,placed) {
  const find=id=>id?inventory.find(item=>(item.instanceId??item.id)===id):undefined;
  return find(selected)??find(placed?.instanceId)??inventory[0];
}

export function inspectTalentPlacement(build,item,kind) {
  const t=build?.talents,prism=kind==='prism',p=prism?t?.placedPrism:t?.placedInverseImage;
  const index=p?.boardIndex,board=t?.boards?.[index];
  const name=prism?'프리즘':'역상';
  if(!board||!Number.isInteger(index)||index<1||index>3||!item||typeof p.instanceId!=='string'||!p.instanceId.trim()
    ||(item.instanceId??item.id)!==p.instanceId)return {reason:name+' 배치와 보관함 항목을 확인하세요.'};
  if([p,item].some(entry=>entry.rotation||entry.turns||entry.rotated))
    return {reason:name+' 회전 배치는 계산 미지원입니다.'};
  const other=prism?t.placedInverseImage:t.placedPrism;
  if(other?.boardIndex===index||board.placedPrism||board.placedInverseImage||
    board.prismSlots?.some(Boolean)||board.inverseImageSlots?.some(Boolean))
    return {reason:'한 패널에 프리즘과 역상을 함께 배치할 수 없습니다.'};
  const layout=seasonTalentLayout(board.treeSlug);
  if(!layout||index===1&&!TALENT_SUBTREE_SLUGS_BY_GOD[t.boards[0]?.treeSlug]?.includes(board.treeSlug)
    ||t.boards.some((b,i)=>i!==index&&b?.treeSlug===board.treeSlug))
    return {reason:name+'을 배치한 전문 재능 패널을 확인하세요.'};
  const anchor=layout.nodes.find(n=>n.x===p.x&&n.y===p.y);
  if(!anchor||anchor.flatItemId!==p.nodeId)
    return {reason:name+' 위치와 재능 칸이 일치하지 않습니다. 다시 배치하세요.'};
  if(board.nodePoints?.[p.nodeId]||board.selectedNodeIds?.includes(p.nodeId))
    return {reason:name+' 위치에 재능 포인트가 남아 있습니다.'};
  return {layout,anchor,board,index,p};
}
