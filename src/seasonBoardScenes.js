import { RUNTIME_CATALOG } from './data/runtimeCatalog.generated.js';
import { seasonTalentLayout } from './seasonTalentLayout.js';
import { talentTreeIcon } from './ingameUiAssets.js';
import {renderPrismEditor} from './seasonPrismEditor.js';
import {farmPet} from './seasonFarming.js';
import {ss14PactIcons} from './data/ss14PactIndex.generated.js';
import {mirroredTalentCells,renderInverseEditor} from './seasonInverseEditor.js';
import { canMoveTalentPanel, talentPanelGroups, seasonTalentBoards, seasonTalentNodes, seasonSpiritOptions, selectedSeasonSpirit } from './seasonNativeSelections.js';
import { hasRevelation, revelationBoardOptions, revelationNodeOptions } from './seasonTheaRevelation.js';
import { SS14_DESTINY } from './data/ss14Destiny.generated.js';
import { seasonDestinyOptions, pactNodeActive, pactRingDisplayName, validFateLayout, pactRingOrder as ringOrder, pactAllocationKeys, pactDestinyPath, pactDestinyPlaces } from './seasonDestiny.js';
import { ringArt } from './data/ss14RingArt.generated.js';
import { SPIRIT_PICKER_GROUPS, spiritPickerEntry, spiritPickerMatches } from './seasonSpiritPicker.js';
import { editSeasonWorkspace } from './seasonWorkspace.js';
import { newSeasonTalentAllocationIssue } from './seasonAllocation.js';

// SS14 uses the same coordinates for the links and the hit targets. The
// legacy wheel has too little room between the outer and Fate sockets.
const contractPoints = [
  [352,274], [440,365], [315,456], [236,473], [154,493], [160,400],
  [174,316], [200,232], [262,170], [331,119], [409,73], [333,367],
];
export function contractPoint(branch,index) {
  const [x,y]=contractPoints[index+2];
  const a=branch*Math.PI*2/3;
  return [500+(x-500)*Math.cos(a)-(y-400)*Math.sin(a),
    400+(x-500)*Math.sin(a)+(y-400)*Math.cos(a)].map(v=>Math.round(v*100)/100);
}
function pactPointStyle(branch,index) {
  const [x,y]=contractPoint(branch,index);
  return 'left:'+x/10+'%;top:'+y/8+'%';
}
function renderPactConnections(slots,option) {
  const lines=[0,1,2].map(j=>{
    const opt=option(j);
    const indices=[-1,0,1,2,3,4,5,6,7,8,...(opt?[-2]:[]),...(opt&&!opt.drop?[9]:[])];
    const keys=['',...ringOrder,'outer','undetermined'];
    return indices.slice(1).map((index,i)=>{
      const on=opt&&pactNodeActive(slots[j],keys[i+1])&&(index!==9||validFateLayout(slots[j]?.undeterminedFate));
      return `<path class="ingame-pact-track ${on?'lit':''}" d="M${contractPoint(j,indices[i])} L${contractPoint(j,index)}"/>`;
    }).join('');
  }).join('');
  return `<svg class="ingame-pact-lines" viewBox="0 0 1000 800" aria-hidden="true"><circle class="ingame-pact-seal" cx="500" cy="400" r="132"/>${lines}</svg>`;
}

// Specialist panels share the same verified cells with both transforms.
export function talentSceneLayout(slug, nodes = seasonTalentNodes(slug)) {
  const atlas = seasonTalentLayout(slug) ?? RUNTIME_CATALOG.datasets.talent_catalog.trees.find(t => t.slug === slug);
  const current = new Map(nodes.filter(n => !n.core).map(n => [n.id, n]));
  const cells = (atlas?.nodes ?? []).flatMap(({dataId,x,y,prerequisite}) => {
    const id = 'talents-' + dataId;
    if (!current.has(id)) return [];
    const node = current.get(id); current.delete(id);
    return [{node,x,y,prerequisite}];
  });
  return {cells, extra:[...current.values()], cores:nodes.filter(n => n.core)};
}
// A shared link can hold anything here, and these numbers are printed as they are.
const amount = value => Number.isFinite(value) ? value : 0;
const points = (b,n) => n.core ? Number(!!b?.coreTalentIds?.includes(n.id)) : amount((n.sourceId?b?.reflectedNodePoints:b?.nodePoints)?.[n.id]);
const treeEmblem = (url,esc) => `<span class="tree-emblem"><img src="${esc(url)}" alt=""></span>`;
export function boardTalentNodes(build,index) {
  return index===3&&hasRevelation(build)?revelationNodeOptions(build):seasonTalentNodes(build.talents?.boards?.[index]?.treeSlug);
}
export const talentSearchKey=value=>String(value??'').normalize('NFKC').toLocaleLowerCase('ko').replace(/\s/gu,'');
export function pactRingImage(r,installed,icon) {
  if(installed)return icon(installed.destinyId);
  const name=r.iconUrl?.split('/').pop();
  return ringArt.has(name)?`<img src="./assets/ingame-ui/pact-rings/${encodeURIComponent(name)}" alt="">`:'<i aria-hidden="true">◇</i>';
}
export function renderTalentScene(s,{button,esc,icon},{inspectorOnly=false}={}) {
  const build=s.document.targetBuild, i=s.talentIndex??0, boards=build.talents?.boards??[], board=boards[i], options=seasonTalentBoards();
  const previousBoard=s.talentComparisonBoards?.[i];
  const previousPoints=node=>previousBoard?.treeSlug===board?.treeSlug?points(previousBoard,node):0;
  const pointDelta=node=>s.talentComparisonBoards?points(board,node)-previousPoints(node):0;
  const revelation=i===3&&hasRevelation(build);
  const nodes=boardTalentNodes(build,i);
  const layout=talentSceneLayout(board?.treeSlug,nodes), {extra,cores}=layout;
  const cells=mirroredTalentCells(build,i,layout.cells,nodes);
  const active=cells.find(c=>c.node.id===s.talentNode)?.node??[...extra,...cores].find(n=>n.id===s.talentNode)??cells.find(c=>points(board,c.node)>0)?.node??cells[0]?.node??nodes[0];
  const placed=build.talents?.placedPrism;
  const prismNode=placed?.boardIndex===i?placed.nodeId:null;
  const plan=prismNode?s.report?.componentProjection?.rows.find(r=>r.path==='talents.placedPrism')?.placementPreview:null;
  const inArea=new Set(cells.filter(c=>plan?.coordinates.some(p=>p.x===c.x&&p.y===c.y)).map(c=>c.node.id));
  const rail=[0,1,2,3].map(j=>{
    const item=options.find(o=>o.id===boards[j]?.treeSlug), art=talentTreeIcon({slug:item?.id});
    const locked=j===1&&!boards[0]?.treeSlug&&!item;
    return button(`${art?treeEmblem(art,esc):'<b>◇</b>'}<span><small>패널 ${j+1}</small>${esc(item?.name??(locked?'1번 먼저 선택':'패널 선택'))}</span>`,'talent-slot',`data-index="${j}" aria-pressed="${j===i}"${locked?' disabled':''}`);
  }).join('');
  const mirror=build.talents?.placedInverseImage;
  const mirrorNode=mirror?.boardIndex===i?mirror.nodeId:null;
  const occupied=active&&(active.id===mirrorNode||active.id===prismNode);
  const moving=s.overlay?.movingPoint, placing=s.overlay?.prism||s.overlay?.inverse;
  const paired=i===0&&Boolean(boards[1]?.treeSlug);
  const panelName=index=>options.find(o=>o.id===boards[index]?.treeSlug)?.name;
  const query=s.overlay?.talentSearch?.index===i?s.overlay.talentSearch.query:'';
  const normalizedQuery=talentSearchKey(query);
  const searchText=node=>talentSearchKey(node.name+' '+node.detail);
  const searchRows=[...cells.map(({node,x,y})=>({node,location:`${x+1}열 ${y+1}행`})),
    ...extra.map(node=>({node,location:''})),...cores.map(node=>({node,location:`${node.required}포인트`}))];
  const matches=node=>Boolean(normalizedQuery&&searchText(node).includes(normalizedQuery));
  const search=!s.boardOverview&&searchRows.length?`<div class="tree-search"><input type="search" data-talent-search data-index="${i}" aria-label="재능 이름·효과 검색" placeholder="재능 이름·효과 검색" value="${esc(query)}">
    <div class="tree-search-results" aria-label="재능 검색 결과" data-talent-results${normalizedQuery?'':' hidden'}>${searchRows.map(({node,location})=>
      button(`<span>${node.core&&node.detail?`<strong>${esc(node.name)}</strong> · `:''}${esc(node.detail||node.name)}</span>${location?`<small>${esc(location)}</small>`:''}`,'talent-inspect',
        `data-id="${esc(node.id)}" data-talent-search-result="${esc(searchText(node))}"${matches(node)?'':' hidden'}`)).join('')}
      <p data-talent-search-empty role="status"${searchRows.some(({node})=>matches(node))?' hidden':''}>검색 결과 없음</p></div></div>`:'';
  const nodeButton=(n,style='',compact=false,location='')=>{
    const count=points(board,n), delta=pointDelta(n);
    const countLabel=n.id===prismNode?'프리즘 배치됨':n.id===mirrorNode?'역상 배치됨':`${count}/${n.max}`;
    const change=delta?`<span class="tree-point-delta" aria-hidden="true">${delta>0?'+':'−'}${Math.abs(delta)}</span>`:'';
    const effects=compact&&s.talentEffects?`<span class="tree-node-effect">${esc(n.detail)}</span>`:'';
    const badge=n.id===prismNode?'◆':n.id===mirrorNode?'역상':(n.sourceId?'◇ ':'')+countLabel;
    const inspect=n.core||n.id===prismNode||n.id===mirrorNode||count>0&&(s.boardOverview||s.talentNode!==n.id);
    const action=moving?'talent-point-place':placing?'talent-target':inspect?'talent-inspect':'talent-allocate';
    const hint=moving?'1점 이동':placing?'배치할 칸 선택':inspect?'효과 확인':'1포인트 투자';
    return button(`${icon(n.sourceId??n.id)}${compact?'':`<span>${esc(n.name)}</span>`}<small>${badge}</small>${change}${effects}`,action,
      `data-id="${esc(n.id)}" ${!s.boardOverview&&!n.core?`data-talent-node data-talent-search-node="${esc(searchText(n))}" data-role="talent-node-${esc(n.id)}" aria-keyshortcuts="Enter Space Delete"`:''} style="${style}" class="tree-point${count?' allocated':''}${moving===n.id?' move-source':''}${inArea.has(n.id)?' prism-area':''}${matches(n)?' tree-search-match':''}" aria-pressed="${active?.id===n.id}" aria-label="${esc(n.name+' · '+n.detail+' · '+countLabel+location+(delta?` · ${previousPoints(n)}에서 ${count}포인트로 변경`:''))}" title="${esc(n.detail+location+('\n'+hint+(count&&!moving&&!placing?' · 우클릭·Delete로 1포인트 회수':'')))}"`);
  };
  const paths=cells.filter(c=>c.prerequisite && cells.some(p=>p.x===c.prerequisite.x&&p.y===c.prerequisite.y)).map(c=>
    `<line x1="${c.prerequisite.x+.5}" y1="${c.prerequisite.y+.5}" x2="${c.x+.5}" y2="${c.y+.5}"/>`).join('');
  const count=active?points(board,active):0;
  const pointTotal=active?`${pointDelta(active)?previousPoints(active)+' → ':''}${count} / ${active.max}`:'';
  const showInspector=active&&!moving&&!placing&&!s.talentCoreGroup&&!s.boardOverview&&!s.talentPicking&&(!s.talentInspectorSeparated||inspectorOnly);
  const issueForInvestment=(node,value)=>{
    const kind=node.id.startsWith('reflected:')?'inverse-point':'talent-node';
    try {
      const next=editSeasonWorkspace(s.document,{kind,slotIndex:i,key:node.id,value});
      return newSeasonTalentAllocationIssue(build,next.targetBuild,i)?.reason??'';
    } catch {
      return '이 재능의 투자 조건을 확인하세요.';
    }
  };
  const investmentIssue=showInspector&&!occupied&&count<active.max?issueForInvestment(active,count+1):'';
  const locked=occupied||Boolean(investmentIssue);
  const canMove=count>0&&!active.core&&!occupied;
  const inspectorControls=showInspector&&!occupied?`<div class="points-stepper">${[-1,0,1].map(d=>d?button(d<0?'−':'+','talent-step',`data-index="${i}" data-id="${esc(active.id)}" data-step="${d}" aria-label="포인트 ${d<0?'회수':'투자'}"${count+d<0||count+d>active.max||d>0&&locked?' disabled':''}`):`<output aria-label="투자 포인트">${pointTotal}</output>`).join('')}</div>${active.max>1||canMove?`<div class="tree-quick-points">${(active.max>1?[0,active.max]:[]).map(v=>button(v?'최대 투자':'모두 회수','talent-step',`data-index="${i}" data-id="${esc(active.id)}" data-target="${v}"${v===count||v>0&&locked?' disabled':''}`)).join('')}${canMove?button('1점 이동','talent-point-move',`data-id="${esc(active.id)}" data-index="${i}"`):''}</div>`:''}`:'';
  const inspector=showInspector?`<aside class="board-inspector" aria-label="선택한 재능" data-role="talent-inspector" tabindex="-1"><header>${icon(active.sourceId??active.id)}<h3>${esc(active.name)}</h3></header><p>${esc(active.detail)}</p>${active.sourceId&&Number.isFinite(active.bonus)?`<small>역상 효과 ${active.bonus>0?'+':''}${active.bonus}%</small>`:''}<small>${esc(investmentIssue||`필요 포인트 ${active.required??'미확인'}`)}</small>${inspectorControls}</aside>`:'';
  if(inspectorOnly)return inspector;
  const invested=b=>[...Object.values(b?.nodePoints??{}),...Object.values(b?.reflectedNodePoints??{})].reduce((a,b)=>a+amount(b),0);
  const header=`<nav class="tree-rail" data-role="talent-panels" tabindex="-1" aria-label="재능 패널">${rail}</nav><div class="tree-points-total">총 투자 <strong>${boards.reduce((sum,b)=>sum+invested(b),0)}</strong> 포인트</div>`;
  const coreGroups=[...new Set(cores.map(n=>n.required))].sort((a,b)=>a-b);
  const coreCandidates=s.boardOverview?[]:cores.filter(n=>n.required===s.talentCoreGroup).map(node=>{
    const selected=Boolean(points(board,node));
    return {node,selected,issue:selected?'':issueForInvestment(node,1)};
  });
  const coreIssues=[...new Set(coreCandidates.map(({issue})=>issue).filter(Boolean))];
  const currentCore=coreCandidates.find(c=>c.selected)?.node;
  const corePicker=cores.length?`<nav class="tree-core-slots" aria-label="핵심 재능">${coreGroups.map(required=>{
    const selected=cores.find(n=>n.required===required&&board?.coreTalentIds?.includes(n.id));
    return button(`${selected?icon(selected.id):'＋'}<span><small>${required}포인트</small>${esc(selected?.name??'핵심 재능 선택')}</span>`,'talent-core-group',`data-value="${required}" aria-expanded="${s.talentCoreGroup===required}" aria-label="${required}포인트 핵심 재능 · ${esc(selected?.name??'선택')}"`);
  }).join('')}</nav>${coreCandidates.length?`<div class="tree-core" data-role="talent-core-options" tabindex="-1" aria-label="핵심 재능 후보">${currentCore?button(esc(currentCore.name)+' 해제','talent-core-clear',`data-index="${i}" data-id="${esc(currentCore.id)}"`):''}${coreIssues.map(issue=>`<p class="tree-core-lock">${esc(issue)}</p>`).join('')}${coreCandidates.map(({node,selected,issue})=>button(
    `${icon(node.id)}<span><strong>${esc(node.name)}</strong>${node.detail?`<small>${esc(node.detail)}</small>`:''}</span>`,'talent-core-select',
    `data-index="${i}" data-id="${esc(node.id)}" class="tree-core-candidate" aria-pressed="${selected}"${selected||issue?' disabled':''}`)).join('')}</div>`:''}`:'';
  if(!board?.treeSlug || (!s.boardOverview&&s.talentPicking)){
    const allowed=revelation?new Set(revelationBoardOptions().map(o=>o.slug)):null;
    const panelQuery=i>=2?s.overlay?.talentPanelQuery??'':'', panelKey=talentSearchKey(panelQuery);
    let hasMatch=false;
    const groups=talentPanelGroups(build,i).map(({god,choices})=>{
      let groupMatch=false;
      const cards=choices.filter(o=>!allowed||allowed.has(o.id)).map(o=>{
        const key=talentSearchKey(`${god.name} ${o.name}`), match=key.includes(panelKey);
        groupMatch||=match;
        return button(`${treeEmblem(talentTreeIcon({slug:o.id}),esc)}<span>${esc(o.name)}</span>`,'talent-choose',
          `data-id="${esc(o.id)}" data-index="${i}" data-talent-panel-name="${esc(key)}" aria-pressed="${o.id===board?.treeSlug}"${match?'':' hidden'}`);
      }).join('');
      hasMatch||=groupMatch;
      return cards?`<section data-family="${esc(god.id)}"${groupMatch?'':' hidden'}>${i===0?'':`<h4>${treeEmblem(talentTreeIcon({slug:god.id}),esc)}${esc(god.name)}</h4>`}<div>${cards}</div></section>`:'';
    }).join('');
    const panelSearch=i>=2?`<input class="tree-panel-search" type="search" data-talent-panel-search aria-label="재능 패널 찾기" placeholder="패널명·계열명 검색" value="${esc(panelQuery)}">`:'';
    const top=board?.treeSlug?`<div class="tree-gallery-actions"><strong>${esc(panelName(i))} 교체</strong>${button('취소','talent-picker-close')}
      ${paired?'<small>계열이 바뀌면 2번 패널도 해제됩니다.</small>':''}</div>`:'';
    return `<div class="ss-board-scene tree-scene">${header}<div class="tree-gallery${i===0?' tree-gods':''}" aria-label="재능 패널 후보" data-role="talent-gallery" tabindex="-1">${top}${panelSearch}${groups}${panelSearch?`<p class="tree-panel-empty" data-talent-panel-empty role="status"${hasMatch?' hidden':''}>검색 결과 없음</p>`:''}</div></div>`;
  }
  const destinations=i&&!revelation?[1,2,3].filter(j=>!(j===3&&hasRevelation(build))&&canMoveTalentPanel(build,i,j)):[];
  const swaps=destinations.map(j=>button(boards[j]?.treeSlug?`${j+1}번과 교환`:`${j+1}번으로 이동`,'talent-swap',
    `data-index="${i}" data-to="${j}" aria-label="${esc(panelName(i))} ${j+1}번${boards[j]?.treeSlug?' '+esc(panelName(j))+'과 교환':'으로 이동'}"`)).join('');
  const actionRow=`<div class="board-picker tree-panel-actions">${button('패널 교체','talent-picker-open',`data-index="${i}"`)}
    ${button(paired?'1·2번 해제':'패널 해제','talent-choose',`data-id="" data-index="${i}"`)}
    ${!s.boardOverview&&(invested(board)||board.coreTalentIds?.length)?button('포인트 초기화','talent-reset',`data-index="${i}"`):''}
    ${swaps}<b>패널 투자 ${invested(board)} 포인트</b></div>`;
  const moveBar=moving?`<div class="tree-move-bar" role="status"><strong>1점 옮길 재능 선택</strong>${button('취소','talent-point-cancel')}</div>`:'';
  return `<div class="ss-board-scene tree-scene${moving?' is-moving':''}">${header}<div class="tree-stage" tabindex="-1" data-role="talent-stage">${moving?'':corePicker+actionRow}
    ${moving?'':search}
    ${!moving&&board?.treeSlug?renderPrismEditor(s,i,active,{esc,button})+renderInverseEditor(s,i,active,cells,{esc,button}):''}
    ${nodes.length?`${s.boardOverview?'':button('재능 효과 표시','talent-effects',`class="tree-effects-toggle" aria-pressed="${!!s.talentEffects}"`)}${moveBar}<div tabindex="-1" data-role="talent-tree" class="tree-map-scroll" data-talent-panel="${i}:${esc(board?.treeSlug??'')}"><div class="tree-thresholds" aria-label="열별 필요 포인트">${Array.from({length:7},(_,x)=>`<span>${cells.find(c=>c.x===x)?.node.required??'·'}</span>`).join('')}</div><div class="tree-map${s.talentEffects?' show-effects':''}" role="group" aria-label="재능 노드"><svg viewBox="0 0 7 5" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>${cells.map(({node,x,y})=>nodeButton(node,`grid-area:${y+1}/${x+1}`,true,` · ${x+1}열 ${y+1}행`)).join('')}</div></div>
    ${extra.length?`<div class="tree-extra">${extra.map(n=>nodeButton(n)).join('')}</div>`:''}`:''}</div>
    ${s.talentInspectorSeparated?'':inspector}</div>`;
}
function renderPactReplacementLoss(slot,index,esc,label='교체 시 해제'){
  const shell=slot.undeterminedFate;
  const removed=pactDestinyPlaces(slot,index).flatMap(({path,selected,medium})=>{
    if(!selected)return [];
    const key=path.split('.').at(-1);
    const label=path.includes('.undeterminedFate.')?`추가 슬롯 ${Number(key)+1}`
      :key.startsWith('innerRing')?`내환 ${key.at(-1)}`:`중환 ${key.at(-1)}`;
    const name=pactRingDisplayName({slotId:medium?'midRing1':'innerRing1'},selected);
    return [`${label} · ${name}`];
  });
  if(!removed.length&&!shell)return '';
  const summary=[removed.length?`숙명 ${removed.length}개`:'',shell?(validFateLayout(shell)?`추가 슬롯 ${shell.slots.length}칸`:'미정 숙명'):''].filter(Boolean).join(' · ');
  return `<details><summary>${label} · ${esc(summary)}</summary>${removed.length?`<ul>${removed.map(line=>`<li>${esc(line)}</li>`).join('')}</ul>`:''}</details>`;
}

export function pactLevelLabel(spirit) {
  if(spirit.level==null)return '레벨 미확인';
  const source=spirit.assumedMaxLevel?' (기본값)':spirit.earlierLogin?' (이전 로그인)':spirit.rememberedLevel?' (기억한 값)':'';
  return 'Lv.'+spirit.level+source;
}

export function renderPactRosterSelection(s,{button,esc,icon}) {
  const i=s.pactRoster?.index, candidate=selectedSeasonSpirit(s.pactRoster?.id);
  if(!Number.isInteger(i))return '';
  const slot=s.document.targetBuild.pact?.slots?.[i];
  const level=candidate&&candidate.id===slot?.spirit?.spiritId?slot.spirit.level:candidate?.levels[0];
  const effects=candidate?.korean.parsed.levelAffixes.find(r=>r.level===level)?.affixes;
  const inner=candidate ? spiritPickerEntry(candidate).effects : [];
  const levelPicker=s.overlay?.type==='board'&&candidate?.levels.length>1
    ?`<label>정령 레벨<select data-pact-roster-level data-role="pact-roster-level">${level===null?'<option value="" selected disabled>레벨 미확인</option>':''}${candidate.levels.map(n=>`<option value="${n}"${n===level?' selected':''}>${n}레벨</option>`).join('')}</select></label>`:'';
  const previous=s.overlay?.rosterBase?.targetBuild.pact?.slots?.[i];
  const previousId=previous?.spirit?.spiritId;
  const replacementLoss=candidate&&previousId&&previousId!==candidate.id&&!candidate.aliases.includes(previousId)
    ?renderPactReplacementLoss(previous,i,esc):'';
  return `<section class="pact-roster-selection" data-role="pact-roster-selection" tabindex="-1">${candidate?`<header>${icon(candidate.id)}<h3>${esc(candidate.name)}</h3></header>${levelPicker}${effects?.length?`<ul aria-label="${level}레벨 효과">${effects.map(effect=>`<li>${esc(effect)}</li>`).join('')}</ul>`:''}${inner.length?`<details><summary>내환 효과</summary><ul>${inner.map(effect=>`<li>${esc(effect)}</li>`).join('')}</ul></details>`:''}${replacementLoss}${button(s.overlay?.type==='board'?'숙명·포인트 편집':'정령 '+(i+1)+'에 장착','pact-roster-apply')}`:''}${button(candidate?'선택 취소':'계약판으로','pact-inspect',`data-index="${i}"`)}</section>`;
}
export function renderPactScene(s,{button,esc,select,icon,occupiedActions},{inspectorOnly=false}={}) {
  const i=s.pactIndex??0, slots=s.document.targetBuild.pact?.slots??[], options=seasonSpiritOptions();
  const option=j=>selectedSeasonSpirit(slots[j]?.spirit?.spiritId,options);
  const o=option(i), slot=slots[i], ring=o?.korean.parsed.rings.find(r=>r.slotId===s.pactRing);
  if(!s.boardOverview && s.pactRoster?.index===i) {
    if(inspectorOnly)return renderPactRosterSelection(s,{button,esc,icon});
    const candidate=selectedSeasonSpirit(s.pactRoster.id,options);
    const worn=selectedSeasonSpirit(s.overlay?.rosterBase?.targetBuild.pact?.slots?.[i]?.spirit?.spiritId,options);
    const entries=options.filter(row=>!row.drop).map(spiritPickerEntry),query=s.pactRoster.query??'',group=s.pactRoster.group??'all';
    const matches=e=>spiritPickerMatches(e,query,group),count=entries.filter(matches).length;
    const canEquip=s.overlay?.rosterBase&&!s.overlay.rosterBase.targetBuild.pact?.slots?.[i]?.spirit?.spiritId
      &&!s.overlay.pending.size&&!s.stagedBeforeRoster;
    const card=e=>{
      const preview=button(`${icon(e.option.id)}<strong>${esc(e.option.name)}</strong>${worn?.id===e.option.id?'<small>장착 중</small>':''}`,'pact-roster',
        `data-spirit-search="${esc(e.search)}" data-spirit-group-key="${e.group}"${matches(e)?'':' hidden'} data-index="${i}" data-id="${esc(e.option.id)}" aria-label="${esc(e.option.name)}" aria-pressed="${e.option.id===candidate?.id}"`);
      if(!canEquip)return preview;
      const level=s.pactRoster.levels?.get(e.option.id)??e.option.levels[0];
      return `<span class="pact-pick-row">${preview}${button(`${level}레벨 장착`,'pact-quick',`data-index="${i}" data-id="${esc(e.option.id)}" aria-label="${esc(e.option.name)} ${level}레벨 바로 장착"`)}</span>`;
    };
    const groups=SPIRIT_PICKER_GROUPS.filter(([key])=>entries.some(e=>e.group===key));
    const sections=groups.map(([key,label])=>{
      const rows=entries.filter(e=>e.group===key),visible=rows.filter(matches).length;
      return `<section data-spirit-group="${key}"${visible?'':' hidden'}><h4>${label} <small data-spirit-group-count>${visible}</small></h4><div class="pact-card-grid">${rows.map(card).join('')}</div></section>`;
    }).join('');
    return `<div class="ss-board-scene pact-roster"><div class="pact-roster-catalog"><header><input type="search" data-spirit-filter data-role="pact-roster-search" value="${esc(query)}" aria-label="정령 이름·효과 검색" placeholder="이름·효과 검색"><output aria-label="검색된 정령 수"><span data-spirit-count>${count}</span>개</output></header><nav class="pact-roster-filters" aria-label="정령 효과 분류">${[['all','전체'],...groups].map(([key,label])=>button(label,'pact-roster-filter',`data-value="${key}" aria-pressed="${key===group}"`)).join('')}</nav><div class="pact-cards" role="group" aria-label="정령 목록">${sections}<p data-spirit-empty${count?' hidden':''}>검색 결과 없음</p></div></div>
      ${s.pactInspectorSeparated?'':`<aside class="board-inspector">${renderPactRosterSelection(s,{button,esc,icon})}</aside>`}</div>`;
  }
  const outer=o && s.pactRing==='outer';
  const extraIndex=/^extra-[0-4]$/u.test(s.pactRing) ? Number(s.pactRing.at(-1)) : -1;
  const fate=o && (s.pactRing==='undetermined' || extraIndex>=0);
  const shell=slot?.undeterminedFate;
  const children=validFateLayout(shell)?shell.slots:[];
  const extra=children[extraIndex];
  const fateRule=SS14_DESTINY.pages.ko.rows.find(row=>row.slug==='Undetermined_Fate');
  const turn=(label,key,value,focus='')=>button(label,'pact-allocation',`data-index="${i}" data-key="${key}" data-value="${value}"${focus?` data-focus-role="${focus}"`:''}`);
  const nodeSwitch=key=>!o.drop ? (pointSource(i,key)?`<p>복원 근거 · ${pointSource(i,key)}</p>`:'')+turn(pactNodeActive(slot,key)?'포인트 회수':'포인트 추가',key,Number(!pactNodeActive(slot,key))):'';
  const pointSource=(j,key)=>slots[j]?.loginPoints?.earlier?.includes(key)?'이전 로그인':slots[j]?.loginPoints?.prerequisites?.includes(key)?'선행 조건':'';
  const evidenceAttr=(j,key)=>pointSource(j,key)?' data-login-point="'+pointSource(j,key)+'"':'';
  const branches=[0,1,2].map(j=>{
    const spirit=slots[j]?.spirit, opt=option(j);
    return button(spirit?icon(spirit.spiritId):'＋',spirit?'pact-inspect':'pact-roster',`class="pact-hub" style="${pactPointStyle(j,-1)}" data-index="${j}" aria-label="정령 ${j+1} · ${esc(opt?.name??'선택')}" title="${esc(opt?.name??'정령 선택')}" aria-pressed="${j===i&&!ring&&!outer&&!fate}"`)
    +(opt?button('<i aria-hidden="true"></i>','pact-inspect',`class="pact-gem outer ${pactNodeActive(slots[j],'outer')?'':'inactive'}" style="${pactPointStyle(j,-2)}" data-index="${j}" data-key="outer"${evidenceAttr(j,'outer')} title="${esc(opt.korean.parsed.mainAffix.name)}" aria-label="정령 ${j+1} 외환 효과" aria-pressed="${j===i&&!!outer}"`):'')
    +(opt&&!opt.drop&&fateRule?button('◇','pact-inspect',`class="pact-gem fate-socket ${validFateLayout(slots[j]?.undeterminedFate)?'installed':slots[j]?.fatePoint&&pactNodeActive(slots[j],'undetermined')?'recorded':''}" title="미정 숙명" style="${pactPointStyle(j,9)}" data-index="${j}" data-key="undetermined"${evidenceAttr(j,'undetermined')} aria-pressed="${j===i&&!!fate}" aria-label="정령 ${j+1} 미정 숙명"`):'')
    +ringOrder.map((key,k)=>{
      const r=opt?.korean.parsed.rings.find(r=>r.slotId===key), installed=slots[j]?.rings?.[key]?.installedDestiny;
      const attrs=`class="pact-gem ${installed?'installed':''} ${key.startsWith('mid')?'medium':''} ${pactNodeActive(slots[j],key)?'':'inactive'}" style="${pactPointStyle(j,k)}"`;
      if(!r) return `<span ${attrs} aria-hidden="true"></span>`;
      const name=pactRingDisplayName(r,installed);
      const source=pointSource(j,key);
      return button(pactRingImage(r,installed,icon),'pact-inspect',`${attrs} data-index="${j}" data-key="${key}"${evidenceAttr(j,key)} aria-pressed="${j===i&&ring?.slotId===key}" aria-label="정령 ${j+1} · ${esc(name)} · ${esc(r.category)} ${key.at(-1)}" title="${esc(name)}${source?' · '+source:''}"`);
    }).join('');
  }).join('');
  const summary=j=>{
    const spirit=option(j), current=slots[j];
    if(!spirit)return '';
    const keys=pactAllocationKeys(current);
    const extras=validFateLayout(current.undeterminedFate)?current.undeterminedFate.slots:[];
    const equipped=ringOrder.filter(key=>current.rings?.[key]?.installedDestiny).length+extras.filter(c=>c.installedDestiny||c.destiny).length;
    return spirit.drop?'드롭 정령':`투자 ${keys.filter(key=>pactNodeActive(current,key)).length}/${keys.length} · 장착 숙명 ${equipped}개`;
  };
  const wheel=`<div class="contract-stage"><div class="contract-wheel" role="group" aria-label="정령 계약 경로">${renderPactConnections(slots,option)}${branches}</div></div>`;
  if(s.boardOverview){
    const combat=[0,1,2].map(j=>{
      const opt=option(j);
      const detail=opt?`<small>${summary(j)}</small>`:'';
      return button(`<b aria-hidden="true">${opt?icon(opt.id):'＋'}</b><span><small>${opt?.drop?'기존 정령':'전투 정령'} ${j+1}${opt?' · '+esc(pactLevelLabel(slots[j].spirit)):''}</small><strong>${esc(opt?.name??'미장착')}</strong>${detail}</span>`,
        opt?'pact-inspect':'pact-roster',`data-index="${j}" aria-haspopup="dialog"`);
    }).join('');
    const drops=[0,1,2].map(j=>{
      const [petId,rank]=s.document.targetBuild.ss14Inputs.farming?.pets[j]??[];
      const pet=farmPet(petId);
      const image=pet?`<img src="${esc(ss14PactIcons[pet.name])}" alt="">`:'＋';
      return button(`<b aria-hidden="true">${image}</b><span><small>드롭 정령 ${j+1}${pet?' · '+rank+'단계':''}</small><strong>${esc(pet?.name??'미장착')}</strong></span>`,
        'open-drop-slot',`data-index="${j}" data-role="drop-pet-${j}"`);
    }).join('');
    return `<div class="ss-board-scene pact-overview">${wheel}
      <nav class="board-slot-list" aria-label="장착한 정령">${combat}</nav>
      <nav class="board-slot-list drop-slot-list" aria-label="파밍 드롭 정령">${drops}</nav></div>`;
  }
  const installed=slot?.rings?.[ring?.slotId]?.installedDestiny?.destinyId;
  const choices=ring?seasonDestinyOptions(ring.slotId):[], destiny=choices.find(d=>d.id===installed);
  const ringList=(o?.korean.parsed.rings??[]).map(r=>{
    const name=pactRingDisplayName(r,slot.rings?.[r.slotId]?.installedDestiny);
    return button(`<small>${esc(r.category)} ${r.slotId.at(-1)}${slot.rings?.[r.slotId]?.installedDestiny?' · 장착':''}${!pactNodeActive(slot,r.slotId)?' · 비활성':''}</small><span>${esc(name)}</span>`,'pact-inspect',
      `data-index="${i}" data-key="${r.slotId}" aria-pressed="${ring?.slotId===r.slotId}"`);
  }).join('');
  const path=extra||ring?pactDestinyPath(i,s.pactRing):'';
  const result=path && s.report.componentProjection.rows.find(r=>r.path===path);
  const rolls=(result?.destinyRollControls??[]).map((c,n)=>{
    const label=c.label?.replace(/\s+/gu,' ')||'숙명 수치 '+(n+1);
    const id='pact-roll-'+c.key;
    const attributes=`min="${c.min}" max="${c.max}" data-season-edit="destiny-roll" data-key="${esc(c.key)}" value="${esc(c.value)}"`;
    const precision=Math.max(...[c.min,c.max,c.value].map(value=>String(value).split('.')[1]?.length??0));
    const slider=Number.isFinite(c.value)&&c.min<c.max?`<input type="range" ${attributes} data-role="${esc(id)}-slider" step="${10**-precision}" aria-label="${esc(label)} 조절" />`:'';
    return `<div class="pact-roll" data-destiny-roll-pair><label>${esc(label)}<small>${c.min}~${c.max}${c.value===''?' · 입력 필요':''}</small><input type="number" id="${esc(id)}" data-role="${esc(id)}" ${attributes} step="any" aria-label="${esc(label)}" /></label>${slider}</div>`;
  }).join('');
  const levelText=o?.korean.parsed.levelAffixes.find(l=>l.level===slot.spirit.level)?.affixes.join('\n')??'로그에 승급 단계가 없습니다. 정령 레벨을 선택하세요.';
  function destinyPicker(key,selected,options,enabled=true){
    const label=options.find(option=>option.id===selected)?.name??(selected?'이전 숙명':'숙명 선택');
    const remove=selected?button('숙명 제거','pact-select-destiny',`data-index="${i}" data-key="${esc(key)}" data-id=""`):'';
    if(o.drop)return remove;
    if(!enabled)return `<p>${selected?esc(label)+' · ':''}선행 포인트 필요</p>${remove}`;
    return `<details data-destiny-picker><summary data-role="pact-destiny-choice" data-focus-collapsed>${esc(label)}</summary>
      <div class="memory-option-menu"><input type="search" data-destiny-search aria-label="숙명 이름·효과 검색" placeholder="이름·효과 검색">
      <div class="memory-option-list" aria-label="숙명 후보">${options.map(({id,name,detail})=>button(
        `<strong>${esc(name)}</strong>${detail?`<small>${esc(detail)}</small>`:''}`,'pact-select-destiny',
        `data-destiny-choice data-search="${esc(name+' '+(detail??''))}" data-index="${i}" data-key="${esc(key)}" data-id="${esc(id)}" aria-pressed="${id===selected}"`)).join('')}</div>
      <p data-destiny-empty hidden>검색 결과 없음</p>
      ${remove}</div></details>`;
  }
  function fateEditor() {
    if(o.drop || (shell && !validFateLayout(shell))) return '<p>이 정령의 미정 숙명 구성을 확인하세요.</p>';
    const sizeName=type=>type==='micro'?'하위':'중위';
    const slotAction=(label,value)=>button(label,'fate-slot',`data-index="${i}" data-value="${value}"`);
    const socketButtons=children.map((child,n)=>{
      const id=(child.installedDestiny??child.destiny)?.destinyId;
      const title= id ? SS14_DESTINY.identities.find(v=>v.id===id || v.catalogId===id)?.slug : '';
      const name=title && SS14_DESTINY.pages.ko.rows.find(r=>r.slug===title)?.name;
      return button(`<small>${n+1} · ${sizeName(child.slotType)}</small><strong>${esc(name||(id?'숙명 확인 필요':'빈 슬롯'))}</strong>`,'pact-inspect',
        `data-index="${i}" data-key="extra-${n}" aria-pressed="${n===extraIndex}"`);
    }).join('');
    const selected=extra && (extra.installedDestiny??extra.destiny)?.destinyId;
    const order=extra?pactAllocationKeys(slot):[];
    const needed=extra?order.slice(0,order.indexOf('extra-'+extraIndex)+1).filter(key=>!pactNodeActive(slot,key)).length:0;
    return `<h4 title="아이템에 표시된 순서대로 슬롯을 추가하세요.">미정 숙명 · ${children.length}/5칸</h4>
      ${slot.fatePoint?`<p>추가 계약 칸 · ${pactNodeActive(slot,'undetermined')?'활성':'비활성'}</p>${nodeSwitch('undetermined')}`:''}
      <div class="pact-extra-list">${socketButtons}</div>
      ${extra?`${needed?turn(`이 칸까지 ${needed}포인트 배분`,'sequence',needed,'pact-destiny-choice'):''}${destinyPicker('extra-'+extraIndex,
        SS14_DESTINY.identities.find(v=>v.id===selected||v.catalogId===selected)?.catalogId??selected,
        seasonDestinyOptions(extra.slotType==='micro'?'innerRing1':'midRing1'))}`:''}
      ${result?`<p>${esc(result.detail)}</p><div class="pact-rolls">${rolls}</div>`:''}
      <div class="pact-extra-actions">${children.length<5?slotAction('＋ 하위 슬롯','micro')+slotAction('＋ 중위 슬롯','medium'):''}${children.length?slotAction(`${children.length}번 슬롯 제거`,'remove'):''}${button('정령 설정으로','pact-inspect',`data-index="${i}"`)}</div>`;
  }
  const settings=outer?`<h4>외환 효과 · ${esc(o.korean.parsed.mainAffix.name)}</h4><p>${esc(levelText)}</p>${nodeSwitch('outer')}${button('정령 설정으로','pact-inspect',`data-index="${i}"`)}`:ring?`<h4>${esc(ring.category)} ${ring.slotId.at(-1)}${installed?'':` · ${esc(ring.name)}`}</h4><p>기본 효과 · ${esc(ring.effect||'없음')}</p>${nodeSwitch(ring.slotId)}
    ${destinyPicker(ring.slotId,installed,choices,pactNodeActive(slot,ring.slotId))}
    ${installed?`<p>${esc(result?.detail||destiny?.detail||'효과 확인 필요')}</p><div class="pact-rolls">${rolls}</div>`:''}
    ${button('정령 설정으로','pact-inspect',`data-index="${i}"`)}`:
    fate?fateEditor():
    `${o?occupiedActions?.(i,renderPactReplacementLoss(slot,i,esc,'함께 해제'))
      ??button('정령 교체','pact-roster',`data-index="${i}"`)+button('정령 해제','pact-clear',`data-index="${i}"`):'계약판에서 빈 정령 슬롯을 선택하세요.'}
    ${slot?.spirit?.earlierLogin?'<p>이전 로그인에서 확인한 레벨입니다.</p>':''}
    ${slot?.spirit?.rememberedLevel?'<p>로그에 레벨이 없어 이 캐릭터에 기억한 레벨을 적용했습니다. 아래에서 변경할 수 있습니다.</p>':''}
    ${slot?.spirit?.assumedMaxLevel?'<p>로그에 레벨이 없어 6레벨을 기본값으로 적용했습니다. 실제 레벨이 낮으면 아래에서 변경하세요.</p>':''}
    ${o?select('정령 레벨','scene-level','spirit-level',slot.spirit.level,o.levels.map(n=>({id:n,name:n+'레벨'})),`data-slot="${i}"`):''}
    ${o?`<h4>현재 레벨 효과</h4><p>${esc(levelText)}</p>${o.drop?'':button('미정 숙명 편집','pact-inspect',`data-index="${i}" data-key="undetermined"`)}`:''}`;
  const remaining=pactAllocationKeys(slot).filter(key=>!pactNodeActive(slot,key));
  const sequence=remaining.length ? `<label>투자할 포인트 <input id="pact-spend-count" type="number" min="1" max="${remaining.length}" step="1" value="1"></label>${button('이 정령에 순서대로 배분','pact-spend',`data-index="${i}"`)}` : '';
  const inspector=`<section class="board-inspector" aria-label="정령 설정" data-role="pact-inspector" tabindex="-1"><header>${slot?.spirit?icon(slot.spirit.spiritId):''}<h3>정령 ${i+1}${o?' · '+esc(o.name):''}</h3></header>${o?`<small class="pact-allocation-summary">${summary(i)}</small>`:''}${settings}</section>`;
  if(inspectorOnly)return inspector;
  return `<div class="ss-board-scene contract-scene${s.pactInspectorSeparated?' with-side-inspector':''}">
    ${wheel}
    ${s.pactInspectorSeparated?'':inspector}
    ${o?`<div class="pact-board-actions"><details data-role="pact-overview"><summary>장착 현황</summary>${[0,1,2].map(j=>{
      const spirit=option(j);if(!spirit)return '';
      return `<p>${esc(spirit.name)} · ${esc(pactLevelLabel(slots[j].spirit))} · ${summary(j)}</p>`;
    }).join('')}</details>${o.drop?'':`<details data-role="pact-bulk-allocation"><summary>일괄 배분</summary>${sequence+turn('전체 활성','all',1)+turn('포인트 초기화','all',0)}</details>`}
    ${ringList?`<details data-role="pact-ring-selector"><summary>${o.drop?'드롭 효과 목록':'숙명 슬롯 목록'}</summary><div class="pact-ring-list" role="group" aria-label="${o.drop?'드롭 효과':'링과 장착 숙명'}">${ringList}${button('외환 효과 · '+esc(o.korean.parsed.mainAffix.name),'pact-inspect',`data-index="${i}" data-key="outer" aria-pressed="${!!outer}"`)}</div></details>`:''}</div>`:''}</div>`;
}
