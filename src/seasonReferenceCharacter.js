import {SS14_REFERENCE_HEROES} from './data/ss14GameReferenceHeroes.generated.js';
import {SS14_REFERENCE_SPIRITS} from './data/ss14GameReferenceSpirits.generated.js';
import {seasonSpiritOptions} from './seasonNativeSelections.js';
import {seasonHeroOptions, seasonHeroTraitOptions, traitSlotCount} from './seasonHeroSelection.js';
import {editSeasonWorkspace, openSharedSeasonBuild, resetSeasonWorkspace, shareableSeasonBuild} from './seasonWorkspace.js';
import {itemFields} from './gameLogSnapshot.js';
import {applyEquippedRows, previewLocalGameLog, skillSlot} from './localGameLogImport.js';
import {previewLogSlates} from './seasonLogSlates.js';
import {inspectLogGear} from './seasonLogGear.js';
import {isTwoHandedWeapon} from './seasonSelections.js';
import {importReferenceTalents} from './seasonIngameTalents.js';
import {seasonDestinyOptions,seasonDestinyRow} from './seasonDestiny.js';
import {SS14_DESTINY} from './data/ss14Destiny.generated.js';

const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
function list(x, max, label) {
  if (x === undefined) return [];
  if (!Array.isArray(x) || x.length > max) throw Error(label+' 목록을 확인하세요.');
  return x;
}

export function heroOf(data, features) {
  const overview = features.heroCharacterV3OverView;
  const ids = [data.baseInfo?.heroPurchaseId,overview?.heroPurchaseId].filter(v=>v!==undefined && v!==0);
  if (ids.some(n=>!Number.isSafeInteger(n) || n!==ids[0])) throw Error('히어로 분기가 서로 다릅니다.');
  const binding = SS14_REFERENCE_HEROES[ids[0]];
  const hero = binding && seasonHeroOptions().find(h=>h.sourcePath===binding[0]);
  if (!hero) throw Error('SS14 히어로 분기를 확인할 수 없습니다. 히어로 정보가 포함된 자료를 선택하세요.');
  return {hero,bindings:binding[1],overview};
}

export function applyTraits(copy, {hero,bindings,overview}, rows) {
  const nodes = list(overview?.treeActivatedNodes,100,'히어로 트리');
  const extra=overview?.extraTraitAffixState;
  if (extra?.enabled!==false&&(extra?.activatedNodeId||extra?.activated_node_id))
    rows.push({label:'히어로 특성',reason:'추가 특성 칸은 효과를 확인해야 합니다.'});
  // ViewPlayerModel reads the slotted tree in preference to the flat list.
  const active = nodes.length ? nodes.map(node=>({
    id:node?.node_id??node?.nodeId??node?.NodeId,
    index:node?.matched_slot??node?.matchedSlot??node?.MatchedSlot??0,
  })).filter(node=>node.id!==0) : list(overview?.pointOverView?.activeId,24,'히어로 특성').map(id=>({id}));
  const options = seasonHeroTraitOptions(hero.id);
  const choices = new Map();
  for (const {id,index} of active) {
    const binding = bindings.find(row=>row[0]===id);
    const trait = binding && options.find(t=>t.key==='hero-trait:'+hero.sourcePath+':'+binding[2]);
    if (!trait || index!==undefined && (!Number.isSafeInteger(index)||[1,45,60,75][index]!==trait.level)) {
      rows.push({label:'히어로 특성',reason:'확인되지 않은 특성을 제외했습니다.'});
      continue;
    }
    const slot = traitSlotCount(hero.id,trait.level)===2 ? binding[1]-1 : 0;
    const key = trait.level+'-'+slot;
    if (choices.has(key)) throw Error('히어로 특성의 선택 칸이 겹칩니다.');
    choices.set(key,{trait,slot});
  }
  for (const {trait,slot} of choices.values()) {
    copy=editSeasonWorkspace(copy,{kind:'hero-choice',key:trait.level,choiceIndex:slot,value:trait.key});
    rows.push({label:trait.level+'레벨 특성',name:trait.name});
  }
  if (overview?.reminiscenceOverView?.reminiscence?.length)
    rows.push({label:'추억',reason:'강화 및 옵션 수치를 확인해야 합니다.'});
  return copy;
}

// JSON array arguments start at 0, unlike the one-based table in a login log.
function gearFields(item) {
  if (!object(item)) throw Error('장비 상세를 확인하세요.');
  const fields={...item};
  const numbered=values=>Object.fromEntries(values.map((value,i)=>[i+1,value]));
  for(const key of ['BaseTalentList','EnchantTalentList','talentSlotList']){
    if(Array.isArray(fields[key]))fields[key]=numbered(list(fields[key],32,'석판 옵션'));
  }
  for (const key of ['Prefix','Suffix','BaseAffix','BaseAttrAffix','FixedBaseAffix','EnchantAffixs','ChipAffix']) {
    if (!Object.hasOwn(item,key)) continue;
    fields[key]=list(item[key],100,'장비 옵션').map(a=>{
      if (!object(a)) throw Error('장비 옵션을 확인하세요.');
      if (!Array.isArray(a.DynArgs)) return a;
      if (a.DynArgs.length>32) throw Error('장비 옵션 수치를 확인하세요.');
      return {...a,DynArgs:numbered(a.DynArgs)};
    });
  }
  return itemFields(fields);
}

// ViewPlayerModel → TalentBlockMgr.GetEquipedBlocksByViewPlayerData.
// An incomplete board could change copy direction or adjacency on other pieces.
function applySlates(copy,block,rows) {
  if (block==null) return copy;
  const entries=list(block.dressingTalentBlocks,48,'신격 석판');
  if (!entries.length) {
    if (block.influence?.length) rows.push({label:'신격 석판',reason:'배치 목록이 없습니다.'});
    return copy;
  }
  const slates=entries.map(slot=>({PageId:slot?.PageId,Index:slot?.Index,...gearFields(slot?.Item)}));
  const preview=previewLogSlates({slates,slatesObserved:true,groupCompleteness:{slates:true}});
  if (preview.blocked) {
    rows.push({label:'신격 석판',reason:'배치 전체 제외 · '+preview.reasons[0]});
    return copy;
  }
  const next=editSeasonWorkspace(copy,{kind:'slate-log',value:preview});
  for (const slate of preview.rows)
    rows.push({label:'신격 석판',name:slate.name+' · 옵션 '+slate.options.length+'개'});
  return next;
}

function gearOf(features,rows) {
  const gear=[], seen=new Set();
  for (const slot of list(features.wearItems?.wearItems,128,'장비')) {
    if (slot?.PageId!==-1 || !Number.isInteger(slot.Index) || slot.Index<1 || slot.Index>10) {
      rows.push({label:'장비',reason:'착용 부위가 확인되지 않아 제외했습니다.'});
      continue;
    }
    if (seen.has(slot.Index)) throw Error('같은 장비 칸에 항목이 중복되어 있습니다.');
    seen.add(slot.Index);
    gear.push({Index:slot.Index,PageId:-1,...gearFields(slot.Item)});
  }
  return gear;
}

// Do not coerce a long numeric instance ID through a JS number. Only the
// resulting game definition and actual level may survive the join.
function instance(id) {
  if (Number.isSafeInteger(id) && id>0) return String(id);
  if (typeof id==='string' && id.length>0 && id.length<=128 && id!=='0') return id;
  throw Error('스킬의 장착 정보를 확인하세요. 긴 식별자는 문자열로 보관해야 합니다.');
}
function skillsOf(features,rows) {
  const inventory=new Map(),occupied=new Set(),used=new Set(),skills=[];
  for (const item of list(features.skills?.skills,512,'스킬')) {
    const id=instance(item?.Id);
    if (inventory.has(id)) throw Error('스킬 식별자가 중복되어 있습니다.');
    inventory.set(id,item);
  }
  const slots=list(features.skillLayout?.slots,100,'스킬 배치');
  if (!slots.length && inventory.size) rows.push({label:'스킬',reason:'장착 위치가 없어 보유 목록을 제외했습니다.'});
  for (const slot of slots) {
    const id=slot?.value?.skillId;
    if (id==='0'||id===0) continue;
    const key=instance(id);
    if (occupied.has(slot.key)||used.has(key)) throw Error('스킬 장착 위치가 중복되어 있습니다.');
    occupied.add(slot.key); used.add(key);
    const item=inventory.get(key);
    if (!item || !Number.isSafeInteger(slot.key) || !skillSlot(slot.key)) {
      rows.push({label:'스킬',reason:'장착한 스킬과 칸을 연결하지 못했습니다.'});
      continue;
    }
    skills.push({PageId:-6,Index:slot.key,BaseId:item.BaseId,Level:item.Level});
  }
  return skills;
}

function applyEquipment(copy,features,rows) {
  const gear=gearOf(features,rows), skills=skillsOf(features,rows);
  return applyCharacterEquipment(copy,previewLocalGameLog({gear,skills}).rows,rows);
}

export function applyCharacterEquipment(copy,preview,rows) {
  const main=preview.find(r=>r.category==='gear' && r.index===0);
  const invalidHands=main?.itemId && isTwoHandedWeapon(main.itemId) && preview.some(r=>r.category==='gear' && r.index===1);
  const ordered=preview.sort((a,b)=>Number(a.category==='supports')-Number(b.category==='supports') ||
    a.index-b.index || (a.supportIndex??0)-(b.supportIndex??0));
  for (const row of ordered) {
    const {label,category,index}=row;
    const option=row.options.find(o=>o.id===row.itemId);
    if (category==='gear' && invalidHands && index<=1) throw Error('양손 무기와 서브 무기의 착용 정보가 충돌합니다.');
    if (!option || row.blocked || !row.selected) {
      rows.push({label,reason:'SS14 항목과 장착 수치를 확인할 수 없습니다.'});
      continue;
    }
    if (category==='supports' && !ordered.some(r=>r.category==='skills' && r.index===index && r.selected)) {
      rows.push({label,reason:'연결된 주력 스킬을 확인할 수 없습니다.'});
      continue;
    }
    try {
      const next=applyEquippedRows(copy,[row],ordered);
      const partial=category==='gear'&&inspectLogGear(row.itemId,row.logGear,next.targetBuild,index).status!=='mapped';
      copy=next;
      rows.push({label,name:option.name,level:row.level,rollCount:row.affixCount});
      if(partial)rows.push({label,reason:'장비 수치는 보존했지만 일부 옵션은 계산 확인이 필요합니다.'});
    } catch {
      rows.push({label,reason:'SS14 장착 조건이나 옵션 수치를 확인해야 합니다.'});
    }
  }
  return copy;
}

// PetMgr.CreatePetDataListForViewplayerData joins areaId to servantId. The
// contractPoint definition IDs encode the area followed by the physical slot,
// which differs from the unlock order (e.g. 107 precedes 103).
const ringKeys=['','innerRing1','innerRing2','innerRing3','innerRing4','innerRing5','innerRing6',
  'midRing1','midRing2','midRing3','outer'];

// Only a worn tattoo with a unique base modifier can replace a ring. The
// editor checks the socket size and applies the dual-kismet rule to the pair.
function installLoginDestiny(copy,slotIndex,pet,key,tattoo) {
  const affixes=Object.values(tattoo.affixes).flat();
  const [affix]=affixes;
  const extraIndex=/^extra-[0-4]$/u.test(key)?Number(key.at(-1)):undefined;
  const child=copy.targetBuild.pact.slots[slotIndex]?.undeterminedFate?.slots?.[extraIndex];
  const ring=pet.page.parsed.rings.find(r=>r.slotId===key);
  if(!ring&&!child||!Number.isSafeInteger(tattoo.BaseId)||affixes.length!==1||affix.invalid||
     affix.Id!==100000000+tattoo.BaseId||!tattoo.affixes.BaseAffix?.length)return;
  const matches=SS14_DESTINY.pages.en.rows.filter(row=>row.modifiers.length===1&&row.modifiers[0].id===String(affix.Id));
  if(matches.length!==1)return;
  const size=child?(child.slotType==='micro'?'innerRing1':'midRing1'):key;
  const choice=seasonDestinyOptions(size).find(o=>o.slug===matches[0].slug);
  if(!choice)return;
  let next=editSeasonWorkspace(copy,{kind:'pact-allocation',slotIndex,key,value:1});
  next=editSeasonWorkspace(next,{kind:'destiny-selection',slotIndex,key,value:choice.id});
  const row=seasonDestinyRow(next.targetBuild,slotIndex,ring,{extraIndex});
  const controls=row?.destinyRollControls??[],values=affix.DynArgs??[];
  if(!row?.record||controls.length!==values.length)return;
  for(const [i,control] of controls.entries())
    next=editSeasonWorkspace(next,{kind:'destiny-roll',key:control.key,value:values[i]});
  if(seasonDestinyRow(next.targetBuild,slotIndex,ring,{extraIndex})?.reason)return;
  return next;
}
export function applyPetContracts(copy,build,rows,{login=false}={}) {
  const contracts=build.featuresInfo?.ContractInfosV2;
  if (contracts==null) return copy;
  const roster=list(build.servantInfo?.viewServants,300,'정령');
  const pets=seasonSpiritOptions(),seen=new Set(),ids=new Set();
  const missingRanks=[],priorRanks=[],priorPoints=[],inferred=[];
  const points=new Map();
  for (const p of list(contracts.pointDatas,128,'계약 포인트')) {
    const key=p?.contractPointId;
    if (!Number.isSafeInteger(key)||key<101||key>616||points.has(key)||typeof p.isActive!=='boolean')
      throw Error('정령 포인트의 위치나 활성 상태를 확인하세요.');
    points.set(key,p);
  }
  for (const c of list(contracts.ContractDatas,6,'정령 계약')) {
    const area=c?.areaId, id=c?.servantId;
    if (!Number.isInteger(area)||area<1||area>6||seen.has(area)) throw Error('정령 계약 칸이 올바르지 않습니다.');
    seen.add(area);
    if (area>3||id===0) continue;
    const slotIndex=area-1, label='전투 정령 '+area;
    const pet=Number.isSafeInteger(id)&&pets.find(p=>!p.drop&&p.id===SS14_REFERENCE_SPIRITS[id]);
    const matches=roster.filter(s=>s?.servantId===id);
    const rank=matches[0]?.starLevel;
    // PetMgr assigns the login roster's starLevel directly. Only the view
    // response (viewServants) uses zero-based ranks.
    const level=login?rank:rank+1;
    const missing=login && (matches.length===0||matches.length===1&&rank===undefined);
    if (!pet || (!missing && (matches.length!==1 || !Number.isInteger(rank) || !pet.levels.includes(level))) ||
        build.baseInfo.Level<[1,36,62][slotIndex]) {
      rows.push({label,reason:'계약 칸과 승급 단계를 확인할 수 없습니다.'});
      continue;
    }
    if (ids.has(id)) throw Error('같은 전투 정령이 여러 칸에 있습니다.');
    ids.add(id);
    const active=[],excluded=[],destinies=[],prerequisites=[],earlier=[],extraTypes=[];
    // Extra socket size is fixed by the server. Never shift a later socket
    // over a missing position, or assume that the eleventh point has children.
    if(login&&points.has(area*100+11))for(let id=12;id<=16;id++){
      const size=points.get(area*100+id)?.slotType;
      if(!size)break;
      extraTypes.push(size);
    }
    let fatePoint=false;
    let recorded=false;
    for (const [key,p] of points) {
      if (Math.floor(key/100)!==area) continue;
      recorded=true;
      if(login&&key%100===11)fatePoint=true;
      if (!p.isActive) continue;
      const position=key%100;
      const ring=login&&position===11?'undetermined':login&&extraTypes[position-12]?'extra-'+(position-12):ringKeys[position];
      if(login&&ring&&p.prerequisite)prerequisites.push(ring);
      if(login&&ring&&p.earlierLogin)earlier.push(ring);
      if(ring==='undetermined'){
        active.push(ring);
        if(p.tattoInfo?.equipped&&!extraTypes.length)excluded.push(key);
      }
      else if(login&&ring&&p.tattoInfo?.equipped)destinies.push([ring,p.tattoInfo]);
      else if (!ring||p.tattoInfo?.Id||p.tattoInfo?.BaseId) excluded.push(key);
      else active.push(ring);
    }
    copy=editSeasonWorkspace(copy,{kind:'spirit-selection',slotIndex,value:pet.id,missingRank:missing});
    const earlierLogin=login&&matches[0]?.earlierLogin===true;
    if(!missing)copy=editSeasonWorkspace(copy,{kind:'spirit-level',slotIndex,value:level,earlierLogin});
    for(const value of extraTypes)copy=editSeasonWorkspace(copy,{kind:'fate-slot',slotIndex,value});
    copy=editSeasonWorkspace(copy,{kind:'pact-allocation',slotIndex,key:'recorded',value:active,fatePoint});
    for(const [key,tattoo] of destinies){
      let installed;
      try{installed=installLoginDestiny(copy,slotIndex,pet,key,tattoo);}catch{ /* Keep this ring inactive. */ }
      if(installed){copy=installed;active.push(key);}
      else excluded.push(key);
    }
    const evidence={prerequisites:prerequisites.filter(k=>active.includes(k)),earlier:earlier.filter(k=>active.includes(k))};
    if(evidence.prerequisites.length||evidence.earlier.length){
      copy=editSeasonWorkspace(copy,{kind:'pact-allocation',slotIndex,key:'provenance',value:evidence});
    }
    rows.push({label,name:pet.name+' · '+(missing?'레벨 미확인':level+'단계')+' · 활성 '+active.length+'칸'});
    if(missing)missingRanks.push(area);
    if(earlierLogin)priorRanks.push(area);
    if(evidence.earlier.length)priorPoints.push(area);
    if(evidence.prerequisites.length)inferred.push(area);
    if (!recorded) rows.push({label,reason:'포인트 정보가 없어 활성화하지 않았습니다.'});
    if (excluded.length) rows.push({label,reason:'운명·추가 칸 '+excluded.length+'개는 효과를 확인해야 합니다.'});
  }
  const report=(areas,reason)=>{
    if(areas.length)rows.push({label:'전투 정령 '+areas.sort().join('·')+'번',reason});
  };
  report(missingRanks,'승급 기록이 없어 레벨을 비워 두었습니다.');
  report(priorRanks,'이전 로그인에서 가져온 레벨입니다. 현재 승급 단계를 확인하세요.');
  report(priorPoints,'이전 로그인에서 가져온 계약 칸을 확인하세요.');
  report(inferred,'선행 조건으로 복원한 칸의 장착 효과는 확인이 필요합니다.');
  return copy;
}

export function prepareReferenceCharacter(reference,current) {
  if (reference.kind!=='character') throw Error('캐릭터 빌드를 선택하세요.');
  const {build,code}=reference;
  const features=build.featuresInfo??{};
  if (!object(features)) throw Error('캐릭터 장착 정보를 확인하세요.');
  const identity=heroOf(build,features),hero=identity.hero;
  const level=build.baseInfo?.Level;
  if (!Number.isSafeInteger(level)||level<1||level>100) throw Error('게임의 캐릭터 레벨을 확인할 수 없습니다.');
  const title=hero.name.split('|').at(-1).trim()+' · '+hero.title;
  const rows=[{label:'히어로',name:title,level}];
  let copy=openSharedSeasonBuild(shareableSeasonBuild(resetSeasonWorkspace(current)));
  copy=editSeasonWorkspace(copy,{kind:'hero-level',value:level});
  copy=editSeasonWorkspace(copy,{kind:'hero-selection',value:hero.id});
  copy=applyTraits(copy,identity,rows);
  copy=applyEquipment(copy,features,rows);
  copy=importReferenceTalents(copy,features.geniusInfos?.info,rows);
  copy=applyPetContracts(copy,build,rows);
  copy=applySlates(copy,features.talentBlock,rows);
  copy=editSeasonWorkspace(copy,{kind:'name',value:title+' · 인게임 사본'});
  if (code) copy=editSeasonWorkspace(copy,{kind:'character-code',value:code});
  return {document:copy,rows,title,seasonKnown:reference.seasonKnown};
}
