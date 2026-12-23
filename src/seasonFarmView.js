import {FARM_LIMITS, farmClusters, farmCluster, farmTargets, farmTarget, farmItems, farmItem, farmPet,
  farmPoint, farmCost, previewFarmNodes, dropResults, dropDetails} from './seasonFarming.js';
import {farmScreen, farmSlotTitle, farmSlotType, farmSlotValue, farmSlots, farmTabs, farmSearchKey} from './seasonFarmEditor.js';
import {encodeFarmCode, miniChartLink} from './seasonFarmCode.js';
import {ss14PactIcons} from './data/ss14PactIndex.generated.js';

const unique=arr=>[...new Set(arr)];
const stateLabel=value=>['미확인','미적용','일부 적용','전체 적용'][value+1];
const farmStatus=row=>row?stateLabel(row.status):'빈 칸';
const cost=({star,main})=>`스타 ${star}/${FARM_LIMITS.star} · 메인 ${main}/${FARM_LIMITS.main}`;
const kinds=['하위 노드','중위 노드','대형 노드'];
const clusterShort=name=>name.replace(/재능 별무리/u,'').trim();
function viewTools({esc,button,icon}){
  const action=(text,key,attrs='')=>button(text,'farm-'+key,attrs);
  const select=(text,key,value,options)=>`<label>${esc(text)}<select data-farm-select="${key}" data-role="farm-${key}">${options.map(o=>{
    const [id,label]=Array.isArray(o)?o:[o,o];
    return `<option value="${esc(id)}"${id===value?' selected':''}>${esc(label)}</option>`;
  }).join('')}</select></label>`;
  const search=(what,key,query)=>`<input type="search" aria-label="${what}" placeholder="${what}" data-role="farm-${key}-query" data-farm-input="search" value="${esc(query)}">`;
  const filter=text=>`data-farm-key="${esc(farmSearchKey(text))}"`;
  const empty='<p class="farm-empty" data-farm-empty hidden>일치하는 항목이 없습니다.</p>';
  const lines=values=>`<ul class="farm-lines">${values.map(v=>`<li>${esc(v)}</li>`).join('')}</ul>`;
  return {esc,icon,button,action,select,search,filter,lines,empty};
}

function transfer(action,kind,from,to,id,occupied,label='') {
  const type=kind==='gear'?'나침반':'드롭 정령';
  const summary=occupied?`${type} ${from+1}번과 ${to+1}번 맞교환`:`${type} ${from+1}번을 ${to+1}번 칸으로 이동`;
  return action(label||(occupied?'맞교환':'여기로 이동'),'move-'+kind,
    `data-id="${id}" data-from="${from}" data-to="${to}" aria-label="${summary}" title="${summary}" class="farm-transfer${label?' farm-primary':''}"`);
}

function petView(a,v){
  const {f,ui,target,petSlot,petId,pet,rank,query}=a;
  const {esc,action,select,search,filter,empty}=v;
  const group=farmTargets.filter(t=>t.play===target.play);
  const drops=group.filter(t=>t.branch===target.branch);
  const rows=dropResults(target.id);
  const portrait=p=>`<span class="farm-portrait" aria-hidden="true"><img src="${esc(ss14PactIcons[p.name])}" alt=""></span>`;
  const active=rows.find(r=>r.pet.id===pet);
  const used=f.pets.findIndex(([id])=>id===pet);
  const conflict=used>=0&&used!==petSlot;
  const same=petId===pet&&rank===a.petRank;
  const selected=f.pets.map(([id,level],i)=>{
    const p=farmPet(id),row=rows.find(r=>r.pet.id===id);
    const slot=action(`<small>드롭 정령 ${i+1}</small><strong>${p?esc(p.name)+' · '+level+'단계':'＋'}</strong>${p?`<span class="farm-status-${row.status}">${farmStatus(row)}</span>`:''}`,'pet-slot',
      `data-id="${i}" data-role="farm-pet-slot-${i}" aria-pressed="${i===petSlot}"`);
    if(!same||!petId)return slot;
    const tool=i===petSlot?action('해제','release',`aria-label="드롭 정령 ${i+1} ${esc(p.name)} 해제"`):transfer(action,'pet',petSlot,i,petId,p);
    return `<div class="farm-active-slot">${slot}${tool}</div>`;
  }).join('');
  const filters=[['all','전체',()=>true],['rec','추천',r=>r.recommended],...[2,1,0,-1].map(x=>[String(x),stateLabel(x),r=>r.status===x])];
  const current=filters.find(x=>x[0]===ui.filter)??filters[0];
  const filterButtons=filters.map(([key,label,match])=>action(esc(label)+' '+rows.filter(match).length,'filter',
    `data-role="farm-filter-${key}" data-key="${key}" aria-pressed="${key===current[0]}"`)).join('');
  const list=rows.filter(current[2]).map(r=>{
    const p=r.pet,details=dropDetails(r,rank),at=f.pets.findIndex(([id])=>id===p.id);
    const preview=action(`${portrait(p)}<span><strong>${esc(p.name)}${at>=0?` <small>· ${at+1}번</small>`:''}</strong><small class="farm-status-${r.status}">${farmStatus(r)}${r.recommended?' · 추천':''}</small></span>`,'pet',
      `data-id="${p.id}" aria-pressed="${p.id===pet}" ${filter([p.name,p.xdName,...details.map(d=>d.effect)].join(' '))}`);
    if(petId||at>=0)return preview;
    const quick=action(`${rank}단계 배치`,'quick-pet',`data-id="${p.id}" aria-label="${esc(p.name)} ${rank}단계 바로 배치"`);
    return `<div class="farm-pick-row">${preview}${quick}</div>`;
  }).join('');
  const effects=dropDetails(active,rank);
  const details=effects.length?`<ul class="farm-drop-effects">${effects.map(({effect,applies})=>
    `<li class="${applies?'applies':'misses'}"><span>${applies?'적용':'미적용'}</span>${esc(effect)}</li>`).join('')}</ul>`:
    '<p>공식 드롭 조회에 이 정령의 효과가 없습니다.</p>';
  const options=`<div class="farm-choices farm-drop-choices">${select('게임 콘텐츠','play',target.play,unique(farmTargets.map(t=>t.play)))}
    ${select('콘텐츠 구분','branch',target.branch,unique(group.map(t=>t.branch)))}
    ${select('드롭 대상','loot',target.id,drops.map(t=>[t.id,t.loot]))}
    </div>`;
  return `${ui.returnToPact?`<details class="farm-target-picker" data-role="farm-target-options"><summary>${esc(target.play)} · ${esc(target.branch)} · ${esc(target.loot)} <small>대상 변경</small></summary>${options}</details>`:options}
    <div class="farm-slots">${selected}</div>
    <div class="farm-columns"><div class="farm-catalog"><div class="farm-search">${search('정령 이름·효과 검색','pet',query)}</div>
      <div class="farm-filters">${filterButtons}</div>
      <div class="farm-list farm-pets" data-farm-scroll="pets-${current[0]}-${esc(target.id)}">${list}${empty}</div></div>
      <section class="farm-inspector" tabindex="-1" data-role="farm-pet-detail" aria-label="정령 드롭 효과">
        <small>${esc(target.branch)} · ${esc(target.loot)}&ensp; / &ensp;드롭 정령 ${petSlot+1}</small>
        ${!same&&petId?`<div class="farm-pet-before">현재 · ${esc(farmPet(petId).name)} ${a.petRank}단계</div>`:''}
        <h2>${portrait(active.pet)}${esc(active.pet.name)}</h2>
        ${active.pet.xdName&&active.pet.xdName!==active.pet.name?`<small>공식 조회명 · ${esc(active.pet.xdName)}</small>`:''}
        ${conflict?`<strong>드롭 정령 ${used+1} · ${rank}단계</strong>`:select('승급 단계','rank',rank,Array.from({length:6},(_,i)=>[i+1,(i+1)+'단계']))}
        ${details}
        ${same?'':`<div class="farm-apply">${conflict?transfer(action,'pet',used,petSlot,pet,petId,petId?'맞교환':'이 칸으로 이동')
          :action(petId===pet?'승급 반영':petId?'정령 교체':'정령 배치','contract','class="farm-primary"')}
          ${petId||conflict?action('취소','pet-slot',`data-id="${petSlot}" aria-label="드롭 정령 변경 취소"`):''}</div>`}
      </section></div>`;
}

function gearView(a,v){
  const {f,slot,gearId,gear,query}=a;
  const {esc,action,search,filter,lines,empty}=v;
  const equipped=farmItem(gearId), candidate=farmItem(gear);
  const taken=gear&&gear!==gearId?f.compasses.indexOf(gear):-1;
  const slots=farmSlots.map((k,i)=>{
    const item=farmItem(farmSlotValue(f,k));
    const pick=action(`<small>${farmSlotTitle(k)}</small><strong>${item?esc(item.name):'＋'}</strong>`,'slot',
      `data-id="${i}" data-role="farm-gear-slot-${i}" aria-pressed="${k===slot}"`);
    if(!gearId||gear!==gearId)return pick;
    const tool=k===slot?action('장착 해제','unequip',`aria-label="${farmSlotTitle(slot)} 장착 해제"`)
      :Number.isInteger(k)&&Number.isInteger(slot)?transfer(action,'gear',slot,k,gearId,item):'';
    return tool?`<div class="farm-active-slot">${pick}${tool}</div>`:pick;
  }).join('');
  const list=farmItems.filter(item=>item.type===farmSlotType(slot)).map(item=>{
    const at=f.compasses.indexOf(item.id);
    const hint=item.id===gearId?'장착 중':at>=0?'나침반 '+(at+1):'';
    const preview=action(`<strong>${esc(item.name)}${hint?`<em>${hint}</em>`:''}</strong><small>${esc(item.effects[0])}</small>`,'gear',
      `data-id="${item.id}" aria-pressed="${gear===item.id}" ${filter([item.name,...item.effects].join(' '))}`);
    if(gearId||at>=0)return preview;
    const quick=action('장착','quick-gear',`data-id="${item.id}" aria-label="${esc(item.name)} 바로 장착"`);
    return `<div class="farm-pick-row">${preview}${quick}</div>`;
  }).join('');
  const card=item=>item?`<h2>${esc(item.name)}</h2>${lines(item.effects)}`:'<p>빈 칸</p>';
  return `<div class="farm-slots farm-gear-slots">${slots}</div>
    <div class="farm-columns"><div class="farm-catalog">
      ${search('이름·옵션 검색','gear',query)}
      <div class="farm-list farm-gear" data-farm-scroll="gear-${slot}">${list}${empty}</div></div>
      <section class="farm-inspector" tabindex="-1" data-role="farm-gear-detail" aria-label="파밍 장비 비교">
        <small>${farmSlotTitle(slot)} · 현재</small>${card(equipped)}
        ${gear!==gearId?`<hr><small>${taken>=0?'나침반 '+(taken+1)+'에서 이동':'교체 후'}</small>${card(candidate)}
        <div class="farm-apply">${taken>=0?transfer(action,'gear',taken,slot,gear,gearId,gearId?'맞교환':'이 칸으로 이동')
          :action(gearId?'교체':'장착','equip','class="farm-primary"')}${action('취소','gear-cancel')}</div>`:''}
      </section></div>`;
}

export function farmChartGeometry(cluster){
  const {points}=cluster;
  const x=points.map(p=>p.x), y=points.map(p=>p.y);
  const minX=Math.min(...x), minY=Math.min(...y);
  let distance=Infinity;
  for(const a of points)for(const b of points){
    if(a!==b)distance=Math.min(distance,Math.hypot(a.x-b.x,a.y-b.y));
  }
  const scale=Math.max(0.39,38/distance);
  const width=Math.ceil((Math.max(...x)-minX)*scale)+56;
  const height=Math.ceil((Math.max(...y)-minY)*scale)+56;
  const position=p=>({x:Math.round((p.x-minX)*scale)+28,y:Math.round((p.y-minY)*scale)+28});
  return {width,height,position};
}
function chart(a,preview,v){
  const {cluster,ui,f}=a;
  const {action,esc}=v;
  const {width,height,position}=farmChartGeometry(cluster);
  const active=p=>p.id%100===0||f.nodes.includes(p.id);
  const changed=p=>preview?.add.includes(p.id)||preview?.remove.includes(p.id);
  const lines=cluster.points.map(n=>n.parents.map(id=>{
    const p=farmPoint(id),from=position(p),to=position(n);
    const state=changed(n)&&(active(p)||changed(p))?'preview':active(n)&&active(p)?'on':'';
    return `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" class="${state}"/>`;
  }).join('')).join('');
  const dots=cluster.points.map(p=>{
    const {x,y}=position(p);
    const style=`style="left:${x}px;top:${y}px"`;
    if(p.id%100===0)return `<span class="farm-root" aria-label="시작 노드" ${style}>✦</span>`;
    const kind=kinds.includes(p.kind)?kinds.indexOf(p.kind):2;
    const state=preview?.add.includes(p.id)?'plus':preview?.remove.includes(p.id)?'minus':active(p)?'on':'';
    const label=esc(p.kind)+' '+(p.id%100)+(active(p)?' · 배분됨':'');
    return action(p.id%100,'point',`class="farm-node kind-${kind} ${state}" ${style} data-id="${p.id}" data-role="farm-point-${p.id}" aria-pressed="${ui.point===p.id}" aria-label="${label}" title="${esc(p.effects.join(' · '))}"`);
  }).join('');
  return `<div class="farm-chart" data-farm-scroll="chart-${cluster.id}" tabindex="0" aria-label="${esc(cluster.name)} 연결도">
    <div class="farm-sky" style="width:${width}px;height:${height}px">
      <svg aria-hidden="true" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${lines}</svg>${dots}</div></div>`;
}
function treeView(a,v){
  const {f,ui,cluster,query}=a;
  const {esc,action,select,search,filter,lines,empty}=v;
  const assigned=c=>c.points.filter(p=>f.nodes.includes(p.id));
  const groups=farmClusters.map(c=>[c.id,c.name+(assigned(c).length?' · '+assigned(c).length:'')]);
  const allocated=assigned(cluster);
  const chosen=farmPoint(ui.point);
  const preview=ui.clear||chosen?previewFarmNodes(f,ui.clear?cluster.id*100:chosen.id,{clear:ui.clear,from:ui.moveFrom}):null;
  const collect=(ids,source)=>{
    const counts=new Map();
    for(const id of ids)for(const effect of farmPoint(id).effects)counts.set(effect,(counts.get(effect)??0)+1);
    return `<details class="farm-collected"><summary>${esc(source)} ${ids.length}</summary>${lines([...counts].map(([s,n])=>s+(n>1?' × '+n:'')))}</details>`;
  };
  const previewBody=()=>{
    const adding=preview.add.length>0;
    const delta=adding?preview.add:preview.remove;
    const other=delta.filter(id=>id!==chosen?.id);
    return `<h2>${ui.clear?'별무리 회수':esc(chosen.kind)+' '+chosen.id%100}</h2>
      ${chosen?lines(chosen.effects):''}
      ${ui.moveFrom?collect(preview.remove,'회수'):''}
      ${other.length?collect(other,adding?'함께 배분':'함께 회수'):''}
      <p class="${preview.over?'farm-shortage':'farm-price'}">${cost(preview)}</p>
      <div class="farm-apply">${action(preview.over?'포인트 부족':ui.moveFrom?'이동 적용':delta.length+'개 '+(adding?'배분':'회수'),'apply-node',
        'class="farm-primary"'+(preview.over||!delta.length?' disabled':''))}
        ${!adding&&!ui.clear?action('이동','move-node'):''}${action('취소','cancel-node')}</div>`;
  };
  const list=ui.treeList?`${search('이 별무리 재능 검색','tree',query)}
    <div class="farm-list farm-nodes" data-farm-scroll="tree-${cluster.id}">${cluster.points.filter(p=>p.id%100).map(p=>
      action(`<strong>${esc(p.kind)} ${p.id%100}${f.nodes.includes(p.id)?' · 배분됨':''}</strong><small>${esc(p.effects.join(' · '))}</small>`,
        'point',`data-role="farm-point-${p.id}" data-id="${p.id}" aria-pressed="${ui.point===p.id}" ${filter([p.kind,p.id%100,...p.effects].join(' '))}`)).join('')}${empty}</div>`:'';
  return `<div class="farm-choices farm-tree-menu">${select('별무리','cluster',cluster.id,groups)}
    <div class="farm-filters">${action('재능판','mode',`data-key="chart" aria-pressed="${!ui.treeList}"`)}${action('목록·검색','mode',`data-key="list" aria-pressed="${!!ui.treeList}"`)}</div>
    <strong>${cost(farmCost(f.nodes))}</strong></div>
    ${ui.moveFrom?`<div class="farm-moving" tabindex="-1" data-role="farm-move-source"><span>${esc(farmCluster(Math.floor(ui.moveFrom/100)).name)} · ${ui.moveFrom%100}번 → 이동할 재능 선택</span>${action('이동 취소','cancel-node')}</div>`:''}
    <div class="farm-columns"><div class="farm-catalog">${list||chart(a,preview,v)}</div>
      <section class="farm-inspector" tabindex="-1" data-role="farm-node-detail" aria-label="재능 배분">
        <small>${esc(cluster.name)} · ${allocated.length}/${cluster.points.length-1}</small>
        ${preview?previewBody():'<p>재능을 선택하면 필요한 경로와 포인트가 표시됩니다.</p>'}
        ${cluster.unlock?`<small>${esc(cluster.unlock)}</small>`:''}
        ${allocated.length?collect(allocated.map(p=>p.id),'이 별무리 효과'):''}
        ${f.nodes.length?collect(f.nodes,'전체 배분 효과'):''}
        ${allocated.length&&!ui.clear&&!ui.moveFrom?action('이 별무리 회수','reset-cluster'):''}
      </section></div>`;
}

function layoutSummary(f,v,showNumber=false){
  const {esc}=v;
  const counts=farmClusters.map(c=>[clusterShort(c.name),c.points.filter(p=>f.nodes.includes(p.id)).length]).filter(([,n])=>n);
  const target=farmTarget(f.target);
  const drops=f.pets.flatMap(([id,rank],i)=>id?[(i+1)+'번 '+farmPet(id).name+' '+rank+'단계']:[]);
  return `<dl class="farm-summary"><dt>이계 재능</dt><dd>${cost(farmCost(f.nodes))}
    ${counts.length?`<br>${esc(counts.map(([name,n])=>name+' '+n).join(' · '))}`:''}</dd>
    <dt>나침반·탐침</dt><dd>${esc(farmSlots.map(slot=>farmItem(farmSlotValue(f,slot))?.name).filter(Boolean).join(' · ')||'빈 칸')}</dd>
    <dt>드롭 정령</dt><dd>${esc(drops.join(' · ')||'빈 칸')}</dd>
    ${target?`<dt>드롭 대상</dt><dd>${esc([target.play,target.branch,target.loot].join(' · '))}</dd>`:''}
    ${showNumber&&f.gameCode?`<dt>게임 번호</dt><dd>${esc(f.gameCode)}</dd>`:''}</dl>`;
}
function codeView({f,ui},v){
  const {esc,action}=v;
  const p=ui.preview;
  const field=(label,key,value)=>`<div class="farm-copy-row"><label>${label}<input readonly spellcheck="false" data-farm-export="${key}" value="${esc(value)}"></label>
    ${action('복사','copy',`data-key="${key}" aria-label="${label} 복사"`)}</div>`;
  const link=miniChartLink(f);
  return `<div class="farm-columns farm-codes">
    <section class="farm-inspector"><h2>불러오기</h2>
      <label>파밍 코드 또는 배치 링크<textarea data-role="farm-paste" data-farm-input="paste" autocomplete="off" spellcheck="false" maxlength="2000000" placeholder="인게임 번호 · 게임 조회 결과 JSON · TOB 파밍 코드 · 배치 링크">${esc(ui.paste??'')}</textarea></label>
      <small>게임 번호로 이 브라우저에 저장한 배치를 찾습니다. 게임 서버 직접 조회는 지원하지 않습니다.</small>
      <div class="reference-actions"><label class="reference-file">파밍 JSON 열기<input type="file" accept=".json,application/json" data-reference-file="farm"></label>
      ${action('코드 확인','preview')}</div>
      ${p?`<section data-role="farm-preview" tabindex="-1"><h3>${esc(p.label)}</h3>
        ${p.note?`<p>${esc(p.note)}</p>`:''}
        ${p.link?`<a class="farm-ref" target="_blank" rel="noreferrer noopener" href="${esc(p.link)}">공유 글 열기 ↗</a>`:''}
        ${p.options?.map((item,i)=>action(esc(item.name),'choose-saved',`data-id="${i}" aria-pressed="${item.value===p.value}"`)).join('')??''}
        ${p.seasonKnown===false?'<small>시즌 표기 없음 · SS14 기준으로 확인합니다.</small>':''}
        ${p.value?(p.reference?'':layoutSummary(p.value,v,true))+action(p.reference?'번호만 연결':p.copyOnly?'새 사본에 배치 적용':'이 배치 적용','import','class="farm-primary"'):''}</section>`:''}
      ${ui.notice?`<p role="status" data-role="farm-notice">${esc(ui.notice)}</p>`:''}
    </section>
    <section class="farm-inspector" data-role="farm-export" tabindex="-1"><h2>현재 파밍 빌드</h2>
      ${layoutSummary(f,v)}
      ${f.gameCode?field('인게임 파밍 번호','game',f.gameCode)+action('번호 연결 해제','unlink'):''}
      ${field('TOB 파밍 코드','farm',encodeFarmCode(f))}
      ${link?field('미니토치 배치 링크','chart',link):'<small>시즌 나침반은 TOB 파밍 코드로 공유할 수 있습니다.</small>'}
      <p role="status" data-farm-copy-result></p>
      ${v.button('캐릭터와 함께 공유','share')}
    </section></div>`;
}

export function renderFarmView(s,tools){
  const a=farmScreen(s),v=viewTools(tools);
  const {esc,action}=v;
  const nav=farmTabs.map(([key,title])=>action(title,'tab',
    `data-key="${key}" data-role="farm-tab-${key}" aria-pressed="${key===a.tab}"`)).join('');
  return `<div class="ss-farm"><div class="farm-toolbar">
    ${a.ui.returnToPact?action('‹ 정령판','back-pact','aria-label="정령판으로 돌아가기"'):''}
    <nav aria-label="파밍 편집">${nav}</nav>
    <div class="farm-tools">${action('사본 저장','save-copy','aria-label="파밍 빌드 사본 저장"')}
    ${a.tab==='drops'?`<a class="farm-ref" href="https://torchlight.xd.com/pacts/#/play/${esc(a.target.id)}" target="_blank" rel="noopener noreferrer">공식 드롭 조회 ↗</a>`:''}</div></div>
    ${a.ui.error?`<p class="farm-shortage" role="alert" data-role="farm-error" tabindex="-1">${esc(a.ui.error)}</p>`:''}
    ${({tree:treeView,drops:petView,gear:gearView,codes:codeView})[a.tab](a,v)}</div>`;
}
