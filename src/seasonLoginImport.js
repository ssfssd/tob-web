import {readLoginPair,recoverLoginEquipment} from './seasonLoginRecovery.js';
import {extractSnapshot,itemFields} from './gameLogSnapshot.js';
import {previewLocalGameLog,skillSlot} from './localGameLogImport.js';
import {applyCharacterEquipment,applyPetContracts,applyTraits,heroOf} from './seasonReferenceCharacter.js';
import {importReferenceTalents} from './seasonIngameTalents.js';
import {applyLoginMemories} from './seasonLoginMemories.js';
import {applyLoginIngredients} from './seasonLoginIngredients.js';
import {bindActivationMedia} from './seasonActivationMedium.js';
import {clippedOriginPrism} from './seasonFlameEstimates.js';
import {flameLoginStamp} from './seasonFlameReference.js';
import {GRANTED_FLAME} from './seasonCurrentDatabase.js';
import {SS14_LOGIN_IDS} from './data/ss14LoginIds.generated.js';
import {seasonPrismChoices,prismBaseChoice,inspectSeasonPrism} from './seasonPrismPlacement.js';
import {SS14_EXTENSIONS} from './data/ss14Extensions.generated.js';
import {pactAllocationKeys,pactNodeActive} from './seasonDestiny.js';
import {editSeasonWorkspace as edit,openSharedSeasonBuild,resetSeasonWorkspace,shareableSeasonBuild} from './seasonWorkspace.js';

const list=value=>value&&typeof value==='object'?Object.values(value):[];
const omitted=(snapshot,...keys)=>snapshot.truncated.some(({path})=>keys.every((k,i)=>path[i]===k));

// Only an explicit layout reference can establish that a skill from the
// inventory is equipped. Join within this reply and discard instance IDs.
function supplementSkills(record,root) {
  if(record.groupCompleteness.skills||!record.skillLayout.length)return;
  const slots=list(root.skillLayout?.slots).filter(s=>Number.isFinite(s?.key));
  const items=list(root.skills?.skills).filter(s=>Number.isFinite(s?.BaseId));
  const occupied=new Set(record.skills.map(s=>s.Index));
  for(const [i,{slot,observedSkillRef}] of record.skillLayout.entries()){
    if(occupied.has(slot)||!Number.isInteger(slot)||!skillSlot(slot)||!observedSkillRef?.startsWith('alternate-skill-'))continue;
    const id=slots[i]?.value?.skillId;
    if(!(Number.isSafeInteger(id)&&id>0||typeof id==='string'&&id.length>0&&id.length<=128&&id!=='0'))continue;
    if(slots.filter(s=>s.key===slot||s.value?.skillId===id).length!==1||items.filter(item=>item.Id===id).length!==1)continue;
    const item=record.alternateSkills.find(row=>row.ref===observedSkillRef);
    if(!item||!Number.isInteger(item.Level)||!Number.isInteger(item.BaseId))continue;
    record.skills.push({PageId:-6,Index:slot,BaseId:item.BaseId,Level:item.Level});
  }
}

function heroIdentity(root) {
  const h=root.heroCharacterv3OverView??root.heroCharacterV3OverView;
  const overview=h&&{
    heroPurchaseId:h.heroPurchaseId,
    treeActivatedNodes:list(h.treeActivatedNodes),
    pointOverView:{activeId:list(h.pointOverView?.activeId)},
    extraTraitAffixState:h.extraTraitAffixState,
  };
  const heroPurchaseId=root.player?.HeroPurchaseId;
  const identity=heroOf({baseInfo:{heroPurchaseId}},{heroCharacterV3OverView:overview});
  return {identity,memories:h?.reminiscenceOverView?.reminiscence,extra:h?.defaultReminis};
}

function careers(root,warn) {
  return list(root.geniusInfos?.info).map((tree,index)=>{
    // In login replies the first (god) board has a single-digit career ID.
    // Every actual node must still match the normalized 2-digit board code.
    const id=tree?.geniusCareerId;
    const geniusCareerId=Number.isInteger(id)&&id>=1&&id<=6?id*10:id;
    const spent=list(tree?.geniusList).filter(n=>n?.point!==undefined);
    // A prism grants extra effects. The spent points and chosen core are
    // explicit in the login record even when a modifier isn't supported.
    if(list(tree?.Modifiers).length||!tree?.prismInfo?.item&&spent.some(n=>n.inPrismArea||list(n.extAffix).length))
      warn('talents',`재능 보드 ${index+1} · 추가 효과는 별도 확인이 필요합니다.`);
    const geniusList=spent.map(n=>({geniusId:n.geniusId,point:n.point,disable:n.disable}));
    return {geniusCareerId,geniusList,bonusGeniusInfo:list(tree?.bonusGeniusInfo)};
  });
}

function applyPrism(doc,root,warn) {
  const equipped=list(root.geniusInfos?.info).map((t,slotIndex)=>({slotIndex,prism:t?.prismInfo}))
    .filter(e=>e.prism?.item?.BaseId);
  if(!equipped.length)return doc;
  const [{slotIndex,prism}]=equipped;
  const skip=()=>{warn('talents','프리즘의 종류·옵션 또는 장착 위치를 확인할 수 없어 재능만 가져왔습니다.');return doc;};
  const {item,geniusId}=prism;
  if(equipped.length!==1||!Number.isSafeInteger(geniusId)||!Number.isSafeInteger(item.BaseId))return skip();
  const slug=SS14_LOGIN_IDS.prisms[item.BaseId],rarity=item.RareValue===100?'legendary':item.RareValue===3?'rare':null;
  const {affixes}=itemFields(item);
  const prefixes=affixes.Prefix??[],bases=affixes.BaseAffix??[];
  if(!slug||!rarity||bases.length!==1||prefixes.length!==(rarity==='legendary'?3:2)||
      [...bases,...prefixes].some(a=>a.invalid||!Number.isSafeInteger(a.Id)||a.DynArgs?.length))return skip();
  const choices=seasonPrismChoices(slug,rarity),base=String(bases[0].Id),draft={slug,rarity,base};
  for(const {Id} of prefixes){
    const id=String(Id);
    const matches=['area','rare','legendary'].flatMap(kind=>{
      const mapped=rarity==='legendary'&&kind!=='legendary'?prismBaseChoice(id,base,kind):null;
      const option=choices[kind].find(o=>o.id===id||o.id===mapped);
      return option?[{kind,value:option.id}]:[];
    });
    if(matches.length!==1||Object.hasOwn(draft,matches[0].kind))return skip();
    const [{kind,value}]=matches;
    draft[kind]=value;
    if(kind==='rare'&&value!==id)draft.appliedRareId=id;
  }
  try{
    const key='login-prism';
    const created=edit(doc,{kind:'prism-create',slotIndex,key,value:draft});
    const placed=edit(created,{kind:'prism-place',slotIndex,key,value:'talents-'+geniusId});
    const prismItem=placed.targetBuild.talents.prismInventory.find(p=>p.instanceId===key);
    const plan=inspectSeasonPrism(placed.targetBuild,prismItem,SS14_EXTENSIONS.pages['en/Ethereal_Prism']);
    if(!plan.coordinates?.length)return skip();
    if(!plan.supported||list(item.BaseAttrAffix).length||list(prism.extAffix).length)
      warn('talents',`재능 보드 ${slotIndex+1} · 프리즘을 배치했습니다. 추가 효과 일부는 계산 미지원입니다.`);
    return placed;
  }catch{return skip();}
}

function contracts(root,history) {
  const c=root.ContractInfosV2;
  return {baseInfo:{Level:root.player.Level},featuresInfo:{ContractInfosV2:{
    ContractDatas:list(c.ContractDatas).map(d=>({areaId:d?.areaId,servantId:d?.servantId})),pointDatas:history.points,
  }},servantInfo:{viewServants:history.roster}};
}

// Only selections made through the editor and compact, curated messages may
// leave this function. No account, instance, source line or raw record persists.
export async function readLoginBuild(file,current,isCurrent,options={}) {
  const active=()=>!options.signal?.aborted&&(!isCurrent||isCurrent());
  const checkpoint=async percent=>{
    options.progress?.(percent);
    if(typeof window!=='undefined'){
      if(globalThis.scheduler?.yield)await globalThis.scheduler.yield();
      else await new Promise(resolve=>setTimeout(resolve,0));
    }
    return active();
  };
  const result=await readLoginPair(file,isCurrent,{
    signal:options.signal,progress:percent=>options.progress?.(Math.floor(percent*.7)),
    beforeRecovery:options.flameReference?flameLoginStamp:undefined,
  });
  if(!result||!active())return null;
  const {snapshot,history}=result;
  const {root}=snapshot;
  if(root.player?.SeasonId!==1601)throw Error('SS14 로그인 기록을 확인할 수 없습니다. SS14 캐릭터에 다시 접속하세요.');
  const level=root.player.Level;
  if(!Number.isInteger(level)||level<1||level>100)throw Error('로그인 기록에서 캐릭터 레벨을 확인할 수 없습니다.');
  const bag=root.bag;
  if(list(bag?.wearItems).length>128||list(bag?.dressSkillItems).length>128||
      list(bag?.dressingTalentBlocks).length>48||list(root.skillLayout?.slots).length>128||
      list(root.skills?.skills).length>2048||list(root.geniusInfos?.info).length>4)
    throw Error('로그인 기록이 허용된 장착 칸 수를 초과했습니다.');
  let doc=openSharedSeasonBuild(shareableSeasonBuild(resetSeasonWorkspace(current)));
  doc=edit(doc,{kind:'hero-level',value:level});
  const counts={hero:0,traits:0,memories:0,talents:0,pact:0,gear:0,skills:0,slates:0};
  const gaps=new Set(),warnings=new Set();
  const warn=(key,text)=>{gaps.add(key);warnings.add(text);};
  const collect=(key,label,kind,apply)=>{
    const rows=[];
    try{doc=apply(doc,rows);}
    catch{warn(key,label+'의 기록이 일치하지 않아 제외했습니다.');return;}
    for(const row of rows){
      if(row.reason)warn(key,row.label+' · '+row.reason);
      else counts[kind]++;
    }
  };
  let title='SS14',hero;
  try{
    hero=heroIdentity(root);
    const choice=hero.identity.hero;
    doc=edit(doc,{kind:'hero-selection',value:choice.id});
    title=choice.name.split('|').at(-1).trim()+' · '+choice.title;
    counts.hero=1;
  }catch{warn('hero','히어로 분기를 확인할 수 없습니다.');}
  if(counts.hero){
    if(!hero.identity.overview||omitted(snapshot,'heroCharacterv3OverView')||omitted(snapshot,'heroCharacterV3OverView'))
      warn('hero','히어로 특성과 추억 기록이 일부 생략되었습니다.');
    collect('hero','히어로 특성','traits',(d,rows)=>applyTraits(d,hero.identity,rows));
    if(hero.memories===undefined&&level>=45)warn('hero','장착한 추억 기록이 없습니다.');
    if(hero.extra?.id||hero.extra?.detail?.BaseId)warn('hero','추가 추억의 효과를 확인하세요.');
    collect('hero','추억','memories',(d,rows)=>applyLoginMemories(d,list(hero.memories),rows));
  }
  const match=await options.spiritMemory?.read(root);
  if(!await checkpoint(76))return null;
  const boards=careers(root,warn);
  if(!boards.length||omitted(snapshot,'geniusInfos'))warn('talents',boards.length?'재능 목록이 잘려 보드에는 기록된 포인트만 반영했습니다.':'재능 보드 기록이 없습니다.');
  collect('talents','재능','talents',(d,rows)=>importReferenceTalents(d,boards,rows));
  doc=applyPrism(doc,root,warn);
  if(!await checkpoint(80))return null;
  if(root.ContractInfosV2?.ContractDatas===undefined)warn('pact','정령의 장착 기록이 없습니다.');
  else{
    if(omitted(snapshot,'ContractInfosV2'))warn('pact','정령의 계약 포인트 일부가 생략되었습니다.');
    if(result.olderSockets)warn('pact','계약 칸 '+result.olderSockets+'개의 운명은 같은 정령·계약 설정의 이전 로그 기준입니다. 장착 상태를 확인하세요.');
    collect('pact','전투 정령','pact',(d,rows)=>applyPetContracts(d,contracts(root,history),rows,{login:true}));
    if(match)for(const [slotIndex,slot] of doc.targetBuild.pact.slots.entries()){
      const spirit=slot?.spirit;
      if(!spirit?.assumedMaxLevel)continue;
      const value=match.levels?.[spirit.spiritId];
      if(Number.isInteger(value)&&value>=1&&value<=6)
        doc=edit(doc,{kind:'spirit-level',slotIndex,value,rememberedLevel:true});
    }
    if(history.farming.pets.some(([id])=>id))doc=edit(doc,{kind:'farming',value:history.farming});
    if(history.unknownDrops.length)warnings.add('드롭 정령 '+history.unknownDrops.join('·')+'번의 장착 또는 승급 기록이 불완전합니다.');
  }
  if(!await checkpoint(86))return null;
  const record=extractSnapshot(snapshot,{source:'local',sha256:'local-only'});
  const viewBoard=!!history.viewSlates&&!record.slatesObserved;
  if(viewBoard){
    record.slates=history.viewSlates;
    record.slatesObserved=true;
    record.groupCompleteness.slates=true;
  }
  recoverLoginEquipment(record,snapshot,result.previous,warn);
  supplementSkills(record,root);
  const preview=previewLocalGameLog(record);
  for(const [key,label] of [['gear','장비'],['skills','스킬·보조']]){
    const selected=preview.rows.filter(row=>(row.category==='gear')===(key==='gear'));
    if(!record.groupCompleteness[key]||selected.length!==record[key].length)
      warn(key,label+' 기록이 일부 생략되었거나 장착 위치가 불분명합니다.');
    collect(key,label,key,(d,rows)=>applyCharacterEquipment(d,selected,rows));
    if(!await checkpoint(key==='gear'?90:94))return null;
  }
  bindActivationMedia(doc.targetBuild,snapshot);
  if(snapshot.flameFollower&&doc.targetBuild.skills.active?.[0]?.skillId===GRANTED_FLAME){
    doc.targetBuild.ss14Inputs.flameFollower=snapshot.flameFollower;
    if(snapshot.flameFollower.previous)warn('skills','추종자 스킬은 같은 캐릭터의 이전 접속 기록으로 추정합니다. 장착 변경 시 허수아비 비교에서 제외할 수 있습니다.');
  }
  if(doc.targetBuild.skills.active?.[0]?.skillId===GRANTED_FLAME){
    const estimates={};
    if(clippedOriginPrism(snapshot,doc.targetBuild)){
      estimates.prism=true;
      warn('talents','프리즘 범위의 마지막 두 재능이 잘렸습니다. 화염의 정수 계산에서만 두 칸을 활성화한 것으로 추정합니다.');
    }
    if(snapshot.flameFollower?.circle&&snapshot.flameFollower.beam){
      estimates.chant=true;
      warn('skills','추종자의 두 주술 스킬을 확인했습니다. 이름과 초기 스킬은 로그에 없어 이슈타르와 블랙홀3을 추정합니다. 화염의 정수 → 자동 계산에서 변경할 수 있습니다.');
    }
    if(Object.keys(estimates).length)doc.targetBuild.ss14Inputs.flameEstimates=estimates;
  }
  doc=applyLoginIngredients(doc,snapshot,warn);
  if(doc.targetBuild.skills?.active?.[0]?.skillId===GRANTED_FLAME)
    warnings.add('타오르는 세계가 부여한 화염의 정수는 축복 소모량과 시전 속도로 계산합니다.');
  const slates=preview.slates;
  if(slates?.selected&&!slates.blocked){
    doc=edit(doc,{kind:'slate-log',value:slates});
    counts.slates=slates.rows.length;
    if(slates.rows.some(s=>s.growing))warn('divinity','성장 중인 명왕의 신격은 현재 배치와 재능을 불러왔습니다. 고유 효과는 계산 미지원입니다.');
  }else if(slates?.reasons.length){
    for(const reason of slates.reasons.slice(0,5))warn('divinity','신격 석판 배치 제외 · '+reason);
  }else warn('divinity','신격 석판 · 배치 기록이 없습니다.');
  if(!Object.values(counts).some(Boolean))throw Error('SS14에서 불러올 수 있는 항목이 없습니다. 기존 빌드는 유지됩니다.');
  if(gaps.size)doc=edit(doc,{kind:'login-gaps',value:[...gaps]});
  doc=edit(doc,{kind:'name',value:`${title} · Lv.${level} · 로그인${gaps.size?' (일부 반영)':''}`});
  if(!await checkpoint(97))return null;
  let flameLogin,flameBackup=false;
  if(options.flameReference&&doc.targetBuild.skills?.active?.[0]?.skillId===GRANTED_FLAME){
    const ref=options.flameReference;
    const clipped=!record.groupCompleteness.gear||!record.groupCompleteness.skills||!record.groupCompleteness.slates;
    if(result.previous&&clipped){
      flameLogin=await ref.capture(doc,result.stamp,counts);
    }else if(!result.previous&&clipped&&ref.available()){
      const stamp=await flameLoginStamp(result);
      const restored=await ref.recover(stamp,doc.targetBuild);
      if(!active())return null;
      if(restored){
        doc=restored.doc;
        Object.assign(counts,restored.counts);
        flameBackup=true;
        warnings.add('같은 로그의 장비·스킬·석판·계약을 이 브라우저에 저장한 빌드로 복원했습니다. 이전 로그인에서 가져온 옵션과 레벨을 확인하세요.');
        flameLogin=await ref.capture(doc,stamp,counts);
      }
    }
    if(!active())return null;
  }
  const ingredients=(doc.targetBuild.skills.elixirs??[]).reduce((n,b)=>n+(b?.ingredientIds?.length??0),0);
  const pactSlots=doc.targetBuild.pact.slots;
  const slots=pactSlots.filter(slot=>slot?.spirit);
  // A chosen default can be calculated, but is never evidence from the log.
  const defaultSlots=pactSlots.flatMap((slot,i)=>slot?.spirit?.assumedMaxLevel?[i+1]:[]);
  if(defaultSlots.length)warnings.add('전투 정령 '+defaultSlots.join('·')+'번은 승급 기록이 없어 6레벨을 기본값으로 적용했습니다. 정령을 눌러 레벨을 바꿀 수 있습니다.');
  const total=fn=>slots.reduce((sum,slot)=>sum+fn(slot),0);
  const details={
    ...(flameBackup?{flameBackup}:{}),
    ...(ingredients?{ingredients}:{}),
    ...(Number.isFinite(snapshot.panelDps)?{panelDps:snapshot.panelDps}:{}),
    ranks:slots.filter(s=>s.spirit.level!=null&&!s.spirit.assumedMaxLevel&&!s.spirit.rememberedLevel).length,
    rememberedRanks:slots.filter(s=>s.spirit.rememberedLevel).length,
    defaultRanks:defaultSlots.length,
    viewRanks:counts.pact?history.viewRanks:0,
    viewPoints:counts.pact?history.viewPoints:0,
    viewBoard:viewBoard&&counts.slates>0,
    drops:doc.targetBuild.ss14Inputs.farming?.pets.filter(([id])=>id).length??0,
    earlierRanks:slots.filter(s=>s.spirit.earlierLogin).length,
    contracts:total(s=>pactAllocationKeys(s).filter(k=>pactNodeActive(s,k)).length),
    prerequisites:total(s=>s.loginPoints?.prerequisites?.length??0),
    earlierPoints:total(s=>s.loginPoints?.earlier?.length??0),
  };
  if(options.flameReference&&doc.targetBuild.skills?.active?.[0]?.skillId===GRANTED_FLAME){
    const panel=await options.flameReference.match(doc.targetBuild);
    if(!active())return null;
    if(panel){
      doc=edit(doc,{kind:'flame-panel',value:panel});
      details.flameReference=true;
      warnings.add('같은 구성에 대해 이 브라우저에 기억한 개인 정보창 수치를 적용했습니다. 화염의 정수에서 로그 계산값으로 복원할 수 있습니다.');
    }
  }
  return {document:doc,counts,details,warnings:[...warnings],...(flameLogin?{flameLogin}:{}),...(match?{match:{salt:match.salt,key:match.key}}:{})};
}
