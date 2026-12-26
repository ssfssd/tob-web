import { createDivinityBoard, unplaceSlate, transformedShape, divinityCellIsOpen } from './divinityBoardModel.js';
import { exchangeNativeSlates, nativeSlateOptions, nativeSlateShapes, nativeSlateDraft, canPlaceNativeSlate, nativeSlatePlacementIssue } from './seasonNativeDivinity.js';
import { seasonSlateTemplates, seasonSlateOptions, regularSlateFamilies, hasDuplicatePedigreeCore } from './seasonDivinity.js';
import { isSeasonNether, netherLayouts, netherQualityOptions } from './seasonNether.js';

const esc = value => String(value ?? '').replace(/[&<>"']/gu,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const button = (label,action,attrs='') => `<button type="button" data-ss14-action="${action}" ${attrs}>${label}</button>`;
const colors = ['#79b1ce','#b6a0d8','#c7aa74','#79b8a4','#d69287','#85a2d5','#b0bd7d','#c18eae'];
const labels = {'Regular Talent':'재능','Micro Talent':'미소 재능','Medium Talent':'중위 재능','Legendary Medium Talent':'레전드 중위 재능','Core Talent':'핵심 재능','Micro Talent or Medium Talent':'하위 또는 중위 재능','Medium Talent or Core Talent':'중위 또는 핵심 재능','Ultimate Nether King Talent Node':'명왕 재능','starfire':'복제 방향','void_gap':'복제 방향'};
labels['Medium Talent or Legendary Medium Talent']='중위 또는 레전드 중위 재능';
const genericOptionNames = new Set(['재능','미소 재능','하위 재능','중위 재능','레전드 중위 재능','핵심 재능','명왕 재능']);
const slateSearchKey = value => value.replace(/[\s·]/gu,'').toLowerCase();
function renderSlateOptions(choices,control,query) {
  const groups = new Map();
  for (const option of choices) {
    const key=option.source && option.detail!=='한국어 원문 미제공' ? JSON.stringify([option.name,option.detail]) : option.id;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(option);
  }
  const search = option => [option.name,option.detail,option.source].filter(Boolean).join(' ');
  const matches = option => slateSearchKey(search(option)).includes(slateSearchKey(query));
  const action = (option,label,accessible='') => button(label,'slate-option',`data-key="${esc(control.key)}" data-id="${esc(option.id)}" data-slate-option data-search="${esc(search(option))}" aria-pressed="${option.id===control.value}"${accessible?` aria-label="${esc(accessible)}"`:''}${matches(option)?'':' hidden'}`);
  const rows = [...groups.values()].map(group=>{
    const [first]=group;
    const effect=first.detail||first.name;
    if (group.length>1&&new Set(group.map(option=>option.source)).size===group.length) {
      const sources=group.map(option=>action(option,esc(option.source),`${effect} · ${option.source}`)).join('');
      return `<div class="slate-option-group" data-slate-option-group${group.some(matches)?'':' hidden'}><span>${esc(effect)}</span><div>${sources}</div></div>`;
    }
    return group.map(option=>{
      const detail=option.detail||option.name;
      const name=detail!==option.name&&!genericOptionNames.has(option.name)?`<small>${esc(option.name)}</small>`:'';
      const source=group.length>1?`<small>${esc(option.source)}</small>`:'';
      return action(option,`${name}<span>${esc(detail)}</span>${source}`);
    }).join('');
  }).join('');
  return `<div class="slate-option-list">${rows}</div><p data-slate-empty${choices.some(matches)?' hidden':''}>검색 결과 없음</p>`;
}
export function filterSlateOptions(picker,query) {
  const key=slateSearchKey(query);
  const options=[...picker.querySelectorAll('[data-slate-option]')];
  for (const option of options) option.hidden=!slateSearchKey(option.dataset.search).includes(key);
  for (const group of picker.querySelectorAll('[data-slate-option-group]')) group.hidden=!group.querySelector('[data-slate-option]:not([hidden])');
  const empty=picker.querySelector('[data-slate-empty]');
  if (empty) empty.hidden=options.some(option=>!option.hidden);
}
// Preview is transient UI; the same transformed cells and mask validate the drop.
export function showSlateFootprint(root,cell,drag) {
  const grid=root.querySelector?.('.slate-interactive-board');
  if(!grid)return;
  const hint=grid.nextElementSibling;
  if(hint?.matches('[data-slate-placement-hint]')){
    const message=cell&&grid.contains(cell)?cell.dataset.placementIssue||hint.dataset.slatePlacementHint:hint.dataset.slatePlacementHint;
    if(hint.textContent!==message)hint.textContent=message;
  }
  const clear=()=>grid.querySelectorAll('[data-ghost]').forEach(b=>b.removeAttribute('data-ghost'));
  if(!cell||!grid.contains(cell)){clear();delete grid.dataset.preview;return;}
  const shape=drag?.offsets??(grid.dataset.offsets||'').split(';').filter(Boolean).map(p=>p.split(',').map(Number));
  if(!shape.length)return;
  const x=Number(cell.dataset.x)-(drag?.dx??0),y=Number(cell.dataset.y)-(drag?.dy??0);
  const signature=[x,y,drag?.id??''].join(':');
  if(grid.dataset.preview===signature)return;
  clear();grid.dataset.preview=signature;
  const cells=shape.map(([dx,dy])=>grid.querySelector(`[data-x="${x+dx}"][data-y="${y+dy}"]`));
  const valid=drag?cells.every(b=>b&&!b.classList.contains('is-legacy')&&(!b.dataset.slateId||b.dataset.slateId===drag.id)):cell.classList.contains('can-place');
  for(const b of cells)if(b)b.dataset.ghost=valid?'valid':'invalid';
}
export function slatePreviewOffsets(piece) {
  return piece ? transformedShape(piece.shape,piece.rotation,piece.flippedH,piece.flippedV).map(p=>[p.x,p.y]) : [];
}
export const createSlateEditorState = () => ({selectedId:null,draft:null,moving:false,switching:false,replaceNew:false,socket:null,query:''});
export function slateEditorBoard(build) {
  return build.divinity?.boards?.find(b=>b.boardId===build.divinity.activeBoardId) ?? createDivinityBoard({boardId:'ss14-divinity'});
}
function shapesFor(type) {
  return isSeasonNether(type) ? netherLayouts(type) : nativeSlateShapes(type);
}
export function miniShape(shape, color='currentColor') {
  if (!shape?.length) return '';
  const width=Math.max(...shape.map(p=>p.x))+1,height=Math.max(...shape.map(p=>p.y))+1;
  return `<svg class="slate-shape-icon" viewBox="0 0 ${width*10} ${height*10}" aria-hidden="true" style="color:${color}">${shape.map(p=>`<rect x="${p.x*10+1}" y="${p.y*10+1}" width="8" height="8" rx="1" fill="currentColor"/>`).join('')}</svg>`;
}
function draftSlate(draft) {
  if (!draft) return null;
  if (!isSeasonNether(draft.type)) return {...nativeSlateDraft(draft.type,draft.shape,draft.rotation),instanceId:draft.editingId??'slate-preview'};
  const layout=netherLayouts(draft.type).find(s=>s.id===draft.shape);
  return layout ? {instanceId:'slate-preview',shape:layout.shape,rotation:0,layout} : null;
}
function placementAnchors(board,piece,moving=false){
  if(!piece)return [];
  if(piece.layout){
    const anchor=piece.layout.anchor;
    return canPlaceNativeSlate(board,piece,anchor)?[anchor]:[];
  }
  const anchors=[];
  for(let y=0;y<board.height;y++)for(let x=0;x<board.width;x++){
    if(moving&&piece.anchor?.x===x&&piece.anchor.y===y)continue;
    const anchor={x,y};
    if(canPlaceNativeSlate(board,piece,anchor))anchors.push(anchor);
  }
  return anchors;
}
function selectControl(label,kind,value,options,attrs) {
  return `<label>${label}<select aria-label="${label}" data-season-edit="${kind}" ${attrs}>${options.map(o=>`<option value="${esc(o.id)}"${String(value)===String(o.id)?' selected':''}>${esc(o.name)}</option>`).join('')}</select></label>`;
}
const sameShape=(a,b)=>a.length===b.length&&a.every(p=>b.some(q=>p.x===q.x&&p.y===q.y));
const shapeOf=piece=>nativeSlateShapes(piece?.slateId).find(s=>sameShape(piece.shape,s.shape));
function placementBoard(board,draft){
  return draft?.replaceId?unplaceSlate(board,draft.replaceId):board;
}
const placedNether=board=>board.slateInventory.find(p=>p.anchor&&isSeasonNether(p.slateId));
function returnNether(piece,active,attrs){
  return button(active?'명왕 교체':'다시 배치','slate-replace-nether',attrs+(active?` data-other="${esc(active.instanceId)}"`:''));
}
function netherSwitchList(board,current,nameOf,hints){
  const stored=board.slateInventory.map((piece,i)=>isSeasonNether(piece.slateId)&&!piece.anchor
    ?button(`<span>${i+1}. ${esc(nameOf(piece))}</span><small>보관한 석판</small>`,'slate-replace-nether',
      `data-id="${esc(piece.instanceId)}" data-other="${esc(current.instanceId)}" title="${esc(hints.get(piece.instanceId))}"`):'').join('');
  const types=nativeSlateOptions().filter(o=>isSeasonNether(o.id)&&o.id!==current.slateId)
    .map(o=>button(esc(o.name),'slate-type',`data-id="${o.id}" data-replace-id="${esc(current.instanceId)}"`)).join('');
  return `<div class="slate-exchange-list" aria-label="명왕 교체">${stored}${types}${button('취소','slate-cancel')}</div>`;
}
function slateExchangeList(board,current,nameOf,hints){
  const choices=board.slateInventory.map((piece,i)=>{
    if(piece===current||!nativeSlateShapes(piece.slateId).length)return '';
    let issue='';
    try {exchangeNativeSlates(board,current.instanceId,piece.instanceId);}
    catch(error){issue=error.message;}
    const label=piece.anchor?'위치 교환':'이 자리에 교체';
    return button(`<span>${i+1}. ${esc(nameOf(piece))}</span><small>${esc(issue||label)}</small>`,
      'slate-exchange',`data-id="${esc(current.instanceId)}" data-other="${esc(piece.instanceId)}" title="${esc(hints.get(piece.instanceId))}"${issue?' disabled':''}`);
  }).join('');
  return `<div class="slate-exchange-list" aria-label="석판 교체">
    ${choices}${button('새 석판으로 교체','slate-replace-new')}
    ${button('취소','slate-cancel')}</div>`;
}
function placedSlateList(board,selected,placed,nameOf,overview){
  return board.slateInventory.map((piece,i)=>{
    const id=esc(piece.instanceId), attrs=`data-id="${id}"`, on=placed.has(piece.instanceId);
    const pick=button(`<b>${i+1}</b><span>${esc(nameOf(piece))}</span><small>${on?'배치됨':'미배치'}</small>`,
      'slate-select',`${attrs} aria-pressed="${selected===piece}"`);
    if(!overview)return pick;
    const move=isSeasonNether(piece.slateId)?(on?'':returnNether(piece,placedNether(board),attrs))
      :button(on?'이동':'배치','slate-move-mode',`${attrs} aria-label="석판 ${i+1} ${on?'이동':'배치'}"`);
    const release=on?button('해제','slate-unplace',`${attrs} aria-label="석판 ${i+1} 배치 해제"`):'';
    return `<div class="slate-overview-row">${pick}${move}${release}</div>`;
  }).join('');
}
export function renderSlateEditor(s,{compact=false,inspectorOnly=false,hideInspector=false,readOnly=false}={}) {
  const build=s.document.targetBuild,board=slateEditorBoard(build),ui=s.slateEditor??createSlateEditorState();
  const rows=seasonSlateTemplates(build,{requireBindings:false,includeUnplaced:true}),options=nativeSlateOptions();
  const selected=board.slateInventory.find(r=>r.instanceId===ui.selectedId) ?? (!ui.draft?board.slateInventory.find(p=>p.anchor)??board.slateInventory[0]:null);
  const row=rows.find(r=>r.slate.instanceId===selected?.instanceId);
  const preview=draftSlate(ui.draft),moving=ui.moving?selected:null,placing=preview??moving;
  const placed=new Set(board.cells.map(c=>c.slateInstanceId));
  const nameOf=slate=>{
    const family=regularSlateFamilies.find(f=>f.id===slate?.regularFamily);
    return family ? family.name+' · 일반 석판' : options.find(o=>o.id===slate?.slateId)?.name??'이전 석판 · 종류 확인 필요';
  };
  const optionLists=new Map();
  const optionsFor=type=>{
    if(!optionLists.has(type))optionLists.set(type,seasonSlateOptions(type));
    return optionLists.get(type);
  };
  const hints=new Map(rows.map(r=>{
    const effects=(r.controls??[]).filter(c=>c.value).map(c=>optionsFor(c.type).find(o=>o.id===c.value)?.detail).filter(Boolean);
    return [r.slate.instanceId,[nameOf(r.slate),...effects].join(' · ')];
  }));
  const availableBoard=placementBoard(board,ui.draft);
  const anchors=placementAnchors(availableBoard,placing,!!moving);
  const validAnchors=new Set(anchors.map(({x,y})=>`${x}:${y}`));
  const placementHint=anchors.length?(preview?'배치할 칸 선택':'이동할 칸 선택'):(preview?'배치 가능한 칸 없음':'이동 가능한 칸 없음');
  const boardHtml=Array.from({length:board.width*board.height},(_,i)=>{
    const x=i%board.width,y=Math.floor(i/board.width),cell=board.cells.find(c=>c.x===x&&c.y===y);
    const index=board.slateInventory.findIndex(r=>r.instanceId===cell?.slateInstanceId),slate=board.slateInventory[index];
    const active=divinityCellIsOpen(board,x,y);
    const canPlace=validAnchors.has(`${x}:${y}`);
    if (!active&&!cell&&!canPlace) return '<span class="slate-board-void" aria-hidden="true"></span>';
    const chosen=!!slate&&slate.instanceId===selected?.instanceId;
    const corner=cell&&!board.cells.some(c=>c.slateInstanceId===cell.slateInstanceId&&(c.y<y||c.y===y&&c.x<x));
    const edges=cell?[[0,-1],[1,0],[0,1],[-1,0]].map(([dx,dy])=>board.cells.some(c=>c.x===x+dx&&c.y===y+dy&&c.slateInstanceId===cell.slateInstanceId)?'0px':'2px').join(' '):'1px';
    const issue=placing&&!canPlace?(nativeSlatePlacementIssue(availableBoard,placing,{x,y})||'현재 위치입니다.'):'';
    const label=`${x+1}열 ${y+1}행 · ${slate?`${index+1}. ${nameOf(slate)}`:'빈 칸'}${placing?(canPlace?' · 배치 가능':' · '+issue):''}`;
    const hint=!placing&&slate?hints.get(slate.instanceId):'';
    if(readOnly)return `<span class="slate-board-cell${slate?' is-filled':''}" style="--edges:${edges};--slate-color:${colors[Math.max(0,index)%colors.length]}"${corner?` role="img" aria-label="${esc(label)}" title="${esc(hint||label)}"`:' aria-hidden="true"'}>${corner?index+1:''}</span>`;
    return button(corner?String(index+1):'','slate-cell',`class="slate-board-cell ${cell?'is-filled':''} ${chosen?'is-selected':''} ${canPlace?'can-place':''} ${!active?'is-legacy':''}" ${compact&&!corner?'tabindex="-1"':''} data-role="slate-cell-${x}-${y}" data-x="${x}" data-y="${y}" data-slate-id="${esc(slate?.instanceId??'')}"${issue?` data-placement-issue="${esc(issue)}"`:''} style="--edges:${edges};--slate-color:${colors[Math.max(0,index)%colors.length]}" aria-label="${esc(label)}" aria-pressed="${!!chosen}" title="${esc(hint||label)}"${!compact&&cell&&!isSeasonNether(slate.slateId)?' draggable="true"'+(s.boardOverview?'':' aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Delete"'):''}`);
  }).join('');
  if(compact||readOnly)return `<div class="home-slate-grid" role="group" aria-label="신격 석판 배치" style="--slate-columns:${esc(board.width)}">${boardHtml}</div>`;
  const nether=placedNether(board);
  const palette=[...options].sort((a,b)=>Number(b.id==='six_gods')-Number(a.id==='six_gods')).map((o,i)=>{
    const shape=shapesFor(o.id).find(l=>l.shape.length===3)??shapesFor(o.id)[0];
    const count=board.slateInventory.filter(r=>placed.has(r.instanceId)&&r.slateId===o.id).length;
    const replace=isSeasonNether(o.id)&&nether&&nether.slateId!==o.id&&!ui.replaceNew;
    const label=(o.id==='six_gods'?'일반 석판':o.name)+(replace?' 교체':'');
    const full=o.cap&&count-Number(ui.replaceNew&&selected?.slateId===o.id)>=o.cap;
    return button(`${miniShape(shape?.shape,colors[i%colors.length])}<span>${esc(o.id==='six_gods'?'일반 석판':o.name)}</span><small>${replace?'교체':count+(o.cap?'/'+o.cap:'')}</small>`,
      'slate-type',`data-id="${o.id}" aria-label="${esc(label)}" aria-pressed="${ui.draft?.type===o.id}"${replace?` data-replace-id="${esc(nether.instanceId)}"`:''}${ui.replaceNew&&isSeasonNether(o.id)||full?' disabled':''}`);
  }).join('');
  let detail='';
  if (ui.draft) {
    const shapes=shapesFor(ui.draft.type),option=options.find(o=>o.id===ui.draft.type);
    const familyPicker=ui.draft.type==='six_gods' && !ui.draft.editingId ? `<div class="slate-families" role="group" aria-label="일반 석판의 신">${regularSlateFamilies.map(f=>button(esc(f.name),'slate-family',`data-id="${f.id}" aria-pressed="${ui.draft.regularFamily===f.id}"`)).join('')}</div>` : '';
    const shapeButtons=shapes.map((shape,i)=>{
      if(isSeasonNether(ui.draft.type)){
        const {x,y}=shape.anchor;
        const issue=nativeSlatePlacementIssue(availableBoard,draftSlate({...ui.draft,shape:shape.id}),shape.anchor);
        return button(`${miniShape(shape.shape)}<span>${esc(shape.name)}</span>`,'slate-cell',
          `data-layout="${esc(shape.id)}" data-x="${x}" data-y="${y}"${issue?` disabled title="${esc(issue)}"`:''}`);
      }
      const selected=shape.id===ui.draft.shape;
      return button(`${miniShape(selected?transformedShape(shape.shape,ui.draft.rotation):shape.shape)}<span>${shape.shape.length}칸 · 모양 ${i+1}</span>`,
        'slate-shape',`data-id="${shape.id}" aria-pressed="${selected}"`);
    }).join('');
    detail=`<header><h2>${esc(option?.name)}</h2><span>${ui.draft.editingId?'모양 변경':ui.draft.replaceId?'석판 교체':'새 석판'}</span></header>${familyPicker}
      <div class="slate-shapes" aria-label="석판 모양 선택">${shapeButtons}</div>
      <div class="native-slot-actions">${!isSeasonNether(ui.draft.type)&&!shapes.find(o=>o.id===ui.draft.shape)?.fixed?button('↻ 모양 회전','slate-draft-rotate'):''}${button(ui.draft.editingId||ui.draft.replaceId?'변경 취소':'추가 취소','slate-cancel')}</div>`;
  } else if(selected&&ui.switching){
    detail=`<header><h2>${esc(nameOf(selected))} 교체</h2></header>${(isSeasonNether(selected.slateId)?netherSwitchList:slateExchangeList)(board,selected,nameOf,hints)}`;
  } else if(selected&&ui.replaceNew){
    detail=`<header><h2>${esc(nameOf(selected))} 교체</h2></header>${button('교체 취소','slate-cancel')}`;
  } else if (selected) {
    const shape=transformedShape(selected.shape,selected.rotation,selected.flippedH,selected.flippedV),controls=row?.controls??[];
    const control=controls.find(c=>c.slot===ui.socket);
    const equipped=Object.fromEntries(controls.map(c=>[c.slot,c.value]));
    const choices=control?optionsFor(control.type).filter(option=>selected.slateId!=='genealogy'
      || !hasDuplicatePedigreeCore(selected.slateId,{...equipped,[control.slot]:option.id})):[];
    const fixed=isSeasonNether(selected.slateId)||shapeOf(selected)?.fixed||nativeSlateShapes(selected.slateId).every(s=>s.fixed);
    const slateAttrs=`data-id="${esc(selected.instanceId)}"`;
    const placement=isSeasonNether(selected.slateId)
      ? (selected.anchor?button('교체','slate-switch',slateAttrs):returnNether(selected,nether,slateAttrs))
      : (selected.anchor&&nativeSlateShapes(selected.slateId).length?button('교체','slate-switch',slateAttrs):'')
          +button(ui.moving?'이동 취소':selected.anchor?'이동':'배치','slate-move-mode',`${slateAttrs} aria-pressed="${ui.moving}"`)
        +(nativeSlateShapes(selected.slateId).length>1?button('모양 변경','slate-change-shape',slateAttrs):'');
    detail=`<header>${miniShape(shape,colors[board.slateInventory.indexOf(selected)%colors.length])}<h2>${esc(nameOf(selected))}</h2><span>${shape.length}칸</span></header>
      <div class="native-slot-actions slate-place-controls">${!fixed&&selected.anchor?button('↻ 회전','rotate-slate',slateAttrs):''}${placement}${selected.anchor?button('배치 해제','slate-unplace',slateAttrs):button('석판 삭제','remove-slate',slateAttrs)}</div>
      ${row?.nether&&(!nether||nether===selected)?selectControl('명왕 배치','nether-layout',selected.nether?.layout,netherLayouts(selected.slateId,selected.nether?.engraving?selected.nether.layout:undefined),`data-key="${esc(selected.instanceId)}"`):''}
      ${row?.nether&&selected.nether?.engraving?`<p>현재 ${shape.length}칸 점유${row.layout?.remaining?' · 성장 예정 '+row.layout.remaining+'칸 제외':''}</p>`:''}
      ${selected.slateId==='nether_banishment'?selectControl('추방 효과','nether-banishment',selected.nether?.banishment,[{id:'',name:'선택하기'},...['파괴','슬래시','그림자','버스트','오멘','수렁','투사','공양','부착','불멸'].map((name,i)=>({id:String(i+1),name}))],`data-key="${esc(selected.instanceId)}"`):''}
      <div class="slate-socket-heading"><h3>옵션 소켓</h3>${control?button('목록으로','slate-cancel','aria-label="옵션 선택 취소"'):''}<span>${controls.filter(c=>c.value).length} / ${controls.length}</span></div>
      <div class="slate-sockets">${controls.map(c=>{
        const available=c.value?optionsFor(c.type):[],option=available.find(o=>o.id===c.value);
        const source=option?.source&&available.some(o=>o.id!==option.id&&o.detail===option.detail&&o.name===option.name);
        const effect=esc(option?.detail||(c.value?'이전 옵션 · 확인 필요':'옵션 선택'));
        return `<div>${row.nether&&!selected.nether?.engraving?selectControl(`소켓 ${c.index+1} 색상`,'nether-quality',c.quality,netherQualityOptions,`data-key="${esc(selected.instanceId)}" data-slot="${c.index}"`):''}${button(`<small>${c.index+1}. ${esc(c.slot.startsWith('base_')?'기본 재능':c.cell?'장착 재능 · '+(netherQualityOptions.find(q=>q.id===c.quality)?.name??'색상 미확인'):c.type.startsWith('regular:')?'재능':labels[c.type]??'명왕 재능')}</small><span>${effect}</span>${source?`<small>${esc(option.source)}</small>`:''}`,'slate-socket',`data-id="${esc(selected.instanceId)}" data-slot="${esc(c.slot)}" data-role="slate-socket-${esc(c.slot)}" class="slate-socket" aria-expanded="${control?.slot===c.slot}" aria-label="옵션 ${c.index+1} 선택"`)}${c.value?button('해제','slate-option',`data-key="${esc(c.key)}" data-id="" data-slot="${esc(c.slot)}" class="slate-clear-option" aria-label="옵션 ${c.index+1} 해제"`):''}</div>`;
      }).join('')}</div>
      ${!row?'<p>이전 석판의 종류를 확인할 수 없습니다. 배치와 저장된 옵션은 유지합니다.</p>':''}
      ${control?`<section class="slate-option-picker" aria-label="석판 옵션 선택"><header><input type="search" data-slate-search data-role="slate-option-search" value="${esc(ui.query)}" placeholder="이름·효과·출처 검색" aria-label="석판 옵션 검색" /></header>${renderSlateOptions(choices,control,ui.query)}</section>`:''}
      ${row?.detail?`<details class="native-option-source"><summary>석판 효과·출처</summary><p>${esc(row.detail)}</p>${/^https:\/\/tlidb\.com\/(ko|en)\//u.test(row.page?.sourceUrl??'')?`<a href="${esc(row.page.sourceUrl)}" target="_blank" rel="noreferrer">SS14 원문 보기</a>`:''}</details>`:''}`;
  } else detail='';
  const placeFirst=preview&&!preview.layout&&!ui.draft.editingId&&!ui.draft.replaceId
    ?button('첫 빈칸에 배치','slate-place-first',anchors.length?'':'disabled'):'';
  const here=ui.draft?.editingId||ui.draft?.replaceId?selected?.anchor:null;
  const useHere=here&&validAnchors.has(`${here.x}:${here.y}`)
    ?button(ui.draft.replaceId?'이 자리에 교체':'이 위치에서 변경','slate-cell',`data-x="${here.x}" data-y="${here.y}" data-role="slate-use-here"`):'';
  const goToBoard=preview&&!preview.layout?`<div class="native-slot-actions">${useHere}${placeFirst}${button('배치 위치 보기','slate-find-placement',anchors.length?'':'disabled')}</div>`:'';
  const inspector=detail&&!ui.moving?`<section class="slate-detail-panel" aria-label="선택한 석판" data-role="slate-inspector" tabindex="-1">${detail}${goToBoard}</section>`:'';
  if(inspectorOnly)return inspector;
  const pages=s.document.targetBuild.divinity?.boards??[];
  const pageSelector=pages.length>1?`<select data-slate-page data-role="slate-page" aria-label="석판 페이지">${pages.map((page,i)=>
    `<option value="${esc(page.boardId)}"${page.boardId===board.boardId?' selected':''}>페이지 ${i+1}</option>`).join('')}</select>`:'';
  const copyPage=board.slateInventory.length?button('페이지 복제','slate-page-duplicate'):'';
  const pageActions=s.boardOverview?'':`<div class="native-slot-actions">${pageSelector}${button('새 페이지','slate-page-add','data-role="slate-page-add"')}${copyPage}</div>`;
  const mode=ui.moving?' is-moving':ui.draft?' is-placing':ui.replaceNew?' is-replacing':'';
  const library=`<nav class="slate-library" aria-label="석판 목록" tabindex="-1" data-role="slate-library"><h3>${ui.replaceNew?'교체할 석판 선택':'석판 목록'}</h3>
    <div class="slate-palette">${palette}</div></nav>`;
  const enterMove=moving?`<div class="slate-move-bar"><strong>${board.slateInventory.indexOf(selected)+1}. ${esc(nameOf(selected))}</strong>
    ${button('취소','slate-cancel', 'aria-label="석판 이동 취소"')}</div>`:'';
  return `<section class="native-slate-editor${mode}" aria-label="신격 석판 편집">
    <div class="slate-editor-heading">${pageActions}<span>석판 ${placed.size}개 · 사용 ${board.cells.length}칸 / ${board.mask.flat().filter(Boolean).length}칸</span></div>
    <div class="slate-editor-columns">${library}
      <div class="slate-board-panel" tabindex="-1" data-role="slate-board">
        ${enterMove}<div class="slate-interactive-board" role="group" aria-label="신격 석판 보드" data-offsets="${slatePreviewOffsets(placing).map(p=>p.join(',')).join(';')}" style="--slate-columns:${esc(board.width)}">${boardHtml}</div>
        ${placing?`<p class="slate-board-hint" role="status" data-slate-placement-hint="${placementHint}">${placementHint}</p>`:''}
        <div class="slate-placed-list" aria-label="페이지 석판">${placedSlateList(board,selected,placed,nameOf,s.boardOverview)}</div>
        <details class="slate-help"><summary>조작 도움말</summary><p>방향키로 이동 · R로 회전 · Delete로 해제</p></details>
      </div>
    </div>${s.boardOverview||hideInspector?'':inspector}</section>`;
}

export function handleSlateEditorAction(api, action, data) {
  if (!action.startsWith('slate-')) return false;
  const state=api.state,ui=state.slateEditor??=createSlateEditorState(),build=()=>api.workingDocument?.().targetBuild??state.document.targetBuild,board=slateEditorBoard(build());
  if(action==='slate-page-add'||action==='slate-page-duplicate'){
    api.edit({kind:action});
    Object.assign(ui,createSlateEditorState());
    state.focusRole=(build().divinity?.boards?.length??0)>1?'slate-page':'slate-page-add';
  } else if(action==='slate-switch'){
    const current=board.slateInventory.find(p=>p.instanceId===data.id);
    if(!current?.anchor||!isSeasonNether(current.slateId)&&!nativeSlateShapes(current.slateId).length)return true;
    Object.assign(ui,createSlateEditorState(),{selectedId:data.id,switching:true});
    state.focusRole='slate-inspector';
  } else if(action==='slate-exchange'){
    if(!ui.switching||data.id!==ui.selectedId)return true;
    api.edit({kind:'slate-exchange',key:data.id,value:data.other});
    Object.assign(ui,createSlateEditorState(),{selectedId:data.other});
    state.focusRole='slate-inspector';
  } else if(action==='slate-replace-new'){
    if(!ui.switching)return true;
    ui.replaceNew=true;ui.switching=false;state.focusRole='slate-library';
  } else if (action==='slate-type') {
    const shapes=shapesFor(data.id),shape=shapes.find(l=>l.shape.length===3)??shapes[0];
    if (!shape) throw new Error('석판 모양을 확인할 수 없습니다.');
    if(ui.replaceNew&&isSeasonNether(data.id))throw Error('명왕은 지정된 위치에 배치하세요.');
    const replaceId=ui.replaceNew?ui.selectedId:data.replaceId??null;
    const current=board.slateInventory.find(p=>p.instanceId===replaceId);
    if(replaceId&&!current?.anchor)throw Error('교체할 석판을 다시 선택하세요.');
    const matching=current&&shapes.find(s=>sameShape(current.shape,s.shape));
    const draft={type:data.id,shape:matching?.id??shape.id,rotation:matching?current.rotation:0,
      regularFamily:data.id==='six_gods'?regularSlateFamilies[0].id:undefined,replaceId};
    Object.assign(ui,createSlateEditorState(),{selectedId:replaceId,draft});
  } else if (action==='slate-family') {
    if(ui.draft?.type==='six_gods' && regularSlateFamilies.some(f=>f.id===data.id))ui.draft.regularFamily=data.id;
  } else if (action==='slate-change-shape') {
    const slate=board.slateInventory.find(r=>r.instanceId===data.id),shape=shapeOf(slate)??shapesFor(slate?.slateId)[0];
    if(!shape)throw new Error('석판 모양을 확인할 수 없습니다.');
    Object.assign(ui,createSlateEditorState(),{selectedId:data.id,draft:{type:slate.slateId,shape:shape.id,rotation:shape.fixed?0:slate.rotation,editingId:data.id},moving:false,socket:null,query:''});
    state.focusRole='slate-inspector';
  } else if (action==='slate-shape') { ui.draft.shape=data.id;ui.draft.rotation=0; }
  else if (action==='slate-draft-rotate') ui.draft.rotation=(ui.draft.rotation+1)%4;
  else if(action==='slate-find-placement'||action==='slate-place-first'){
    const piece=draftSlate(ui.draft)??(ui.moving?board.slateInventory.find(s=>s.instanceId===ui.selectedId):null);
    const [anchor]=placementAnchors(placementBoard(board,ui.draft),piece,ui.moving);
    if(action==='slate-place-first'){
      if(!ui.draft||ui.draft.editingId||ui.draft.replaceId||piece?.layout||ui.moving)return true;
      if(!anchor)throw Error('이 모양을 놓을 빈칸이 없습니다.');
      return handleSlateEditorAction(api,'slate-cell',anchor);
    }
    if(anchor)state.focusRole=`slate-cell-${anchor.x}-${anchor.y}`;
  }
  else if (action==='slate-cancel') {
    const selectedId=ui.selectedId;
    Object.assign(ui,createSlateEditorState(),{selectedId});
    state.focusRole=selectedId?'slate-inspector':'slate-library';
  }
  else if (action==='slate-select'||action==='slate-socket') {
    const open=action==='slate-socket'&&(ui.selectedId!==data.id||ui.socket!==data.slot);
    Object.assign(ui,createSlateEditorState(),{selectedId:data.id,socket:open?data.slot:null});
    if(action==='slate-socket')state.focusRole=open?'slate-option-search':'slate-socket-'+data.slot;
  }
  else if (action==='slate-move-mode') {
    const piece=board.slateInventory.find(s=>s.instanceId===data.id);
    if(!piece||isSeasonNether(piece.slateId))return true;
    const moving=ui.selectedId!==data.id||!ui.moving;
    Object.assign(ui,createSlateEditorState(),{selectedId:data.id,moving});
    state.focusRole=moving?'slate-board':'slate-inspector';
  }
  else if (action==='slate-unplace'||action==='slate-replace-nether'){
    const piece=board.slateInventory.find(s=>s.instanceId===data.id);
    if(!piece)throw Error('편집할 석판을 선택하세요.');
    api.edit(action==='slate-unplace'?{kind:'slate-unplace',key:data.id}
      :{kind:'nether-layout',key:data.id,value:piece.nether?.layout,replaceId:data.other});
    Object.assign(ui,createSlateEditorState(),{selectedId:data.id});
    state.focusRole='slate-inspector';
  }
  else if (action==='slate-option') {
    api.edit({kind:'slate-affix',key:data.key,value:data.id});
    if(ui.socket!==null||data.slot)state.focusRole='slate-socket-'+(data.slot??ui.socket);
    Object.assign(ui,{socket:null,query:''});
  }
  else if (action==='slate-cell') {
    const anchor={x:Number(data.x),y:Number(data.y)};
    const draft=ui.draft&&data.layout&&isSeasonNether(ui.draft.type)?{...ui.draft,shape:data.layout}:ui.draft;
    const placing=draftSlate(draft)??(ui.moving?board.slateInventory.find(s=>s.instanceId===ui.selectedId):null);
    if(placing){
      const issue=nativeSlatePlacementIssue(placementBoard(board,draft),placing,anchor);
      if(issue){state.focusRole=`slate-cell-${anchor.x}-${anchor.y}`;throw Error(issue);}
    }
    if (draft) {
      api.edit({kind:draft.editingId?'slate-shape':'slate-add',value:draft.editingId?draft.shape:draft.type,key:draft.editingId??draft.shape,regularFamily:draft.regularFamily,layout:isSeasonNether(draft.type)?draft.shape:undefined,rotation:draft.rotation,replaceId:draft.replaceId,anchor});
      Object.assign(ui,{selectedId:draft.editingId??slateEditorBoard(build()).slateInventory.at(-1).instanceId,draft:null,socket:null,query:''});
    } else if (ui.moving&&ui.selectedId) {
      api.edit({kind:'slate-move',key:ui.selectedId,value:anchor});ui.moving=false;
      state.focusRole='slate-board';
    } else if (data.slateId) Object.assign(ui,createSlateEditorState(),{selectedId:data.slateId});
  } else return false;
  return true;
}
