import {extractSnapshot,itemFields} from './gameLogSnapshot.js';
import {loginOwner,recoverPactSockets} from './seasonLoginPact.js';
import {readLoginSnapshot} from './seasonLoginReader.js';
import {skillSlot} from './localGameLogImport.js';

const list=o=>Object.values(o??{});
const omitted=(snapshot,name)=>snapshot.truncated.some(({path})=>path[0]==='bag'&&(!path[1]||path[1]===name));
const eq=(snapshot,index,id)=>snapshot.pages?.['-1']?.[index]===id;

export async function readLoginPair(input,current,options){
  const files=Array.isArray(input)?input:[input];
  if(files.length<1||files.length>3)throw Error('같은 캐릭터의 게임 로그를 1~3개 선택하세요.');
  const replies=[];
  for(const file of files){
    const reply=await readLoginSnapshot(file,current,{signal:options.signal,
      progress:n=>options.progress?.(Math.floor((100*replies.length+n)/files.length))});
    if(!reply)return null;
    replies.push(reply);
  }
  if(replies.length===1)return replies[0];
  const [latest,previous,oldest]=replies.sort((a,b)=>b.snapshot.time-a.snapshot.time);
  const {root}=latest.snapshot,owner=loginOwner(root);
  if(!owner||root.player.UserId==null||replies.slice(1).some(({snapshot:s},i)=>
    owner!==loginOwner(s.root)||s.root.player.Level>replies[i].snapshot.root.player.Level||
    !(replies[i].snapshot.time>s.time)))
    throw Error('같은 캐릭터의 서로 다른 로그인 시점을 확인할 수 없습니다. 최신 로그 한 개를 선택하세요.');
  // Only the immediately preceding file may supply item rolls or skill levels.
  const bag=previous.snapshot.root.bag;
  if(list(bag?.wearItems).length>128||list(bag?.dressSkillItems).length>128||
     list(bag?.dressingTalentBlocks).length>48)throw Error('백업 로그의 장착 기록이 허용 범위를 초과했습니다.');
  // Recovery mutates the prerequisite nodes. Identify the original reply
  // first, so a later single-file read can match only that exact login.
  const stamp=await options.beforeRecovery?.(latest);
  const olderSockets=recoverPactSockets(latest,previous.snapshot,oldest?.snapshot);
  return {...latest,previous:previous.snapshot,olderSockets,...(stamp?{stamp}:{})};
}

// Raw instance IDs live only in the transient parse trees. A shared base type
// proves neither the identity of an item nor that its rolls have stayed the same.
export function recoverLoginEquipment(record,snapshot,previous,warn){
  const {root,pages}=snapshot;
  const old=previous?.root.bag;
  const items=list(root.skills?.skills),layout=list(root.skillLayout?.slots);
  const before=previous?extractSnapshot(previous,{source:'local',sha256:'local-only'}):null;
  const matches=(rows,page)=>list(rows).filter(x=>x?.PageId===page&&Number.isSafeInteger(x.Index)
    &&x.Item?.Id&&x.Item.Id===pages?.[page]?.[x.Index]&&parseInt(x.Item.Id,10)===x.Item.BaseId
    &&list(rows).filter(y=>y?.Index===x.Index||y?.Item?.Id===x.Item.Id).length===1
    &&list(pages[page]).filter(id=>id===x.Item.Id).length===1);
  const missing=(key,name)=>!record.groupCompleteness[key]&&omitted(snapshot,name);
  const previousGear=missing('gear','wearItems')&&before?.groupCompleteness.gear?
    matches(old.wearItems,-1).filter(x=>!record.gear.some(g=>g.Index===x.Index)):[];
  for(const row of previousGear)record.gear.push({PageId:-1,Index:row.Index,...itemFields(row.Item)});
  if(previousGear.length)warn('gear','장비 '+previousGear.length+'개는 동일한 장착품의 이전 로그 수치입니다. 옵션 변경 여부를 확인하세요.');
  if(!record.slatesObserved&&missing('slates','dressingTalentBlocks')&&before?.groupCompleteness.slates
    &&!before.slatesMalformed&&before.slates.length&&before.slates.length<=48
    &&list(pages?.[-4]).length===before.slates.length&&matches(old.dressingTalentBlocks,-4).length===before.slates.length){
    record.slates=before.slates;
    record.slatesObserved=true;
    record.groupCompleteness.slates=true;
    warn('divinity','같은 칸의 석판이 모두 일치해 이전 로그 배치를 사용했습니다. 회전과 옵션을 확인하세요.');
  }
  if(!missing('skills','dressSkillItems'))return;
  // A clipped list can still have fully specified individual skill rows.
  const previousSkills=old&&list(old.dressSkillItems).length<=128?matches(old.dressSkillItems,-6):[];
  const stock=list(previous?.root.skills?.skills);
  let borrowed=0,fromStock=0;
  for(const [key,id] of Object.entries(pages?.[-6]??{})){
    const index=Number(key);
    if(!skillSlot(index)||record.skills.some(x=>x.Index===index)||list(pages[-6]).filter(v=>v===id).length!==1)continue;
    if(layout.some(row=>row.key===index&&row.value?.skillId!==id||row.key!==index&&row.value?.skillId===id))continue;
    const hits=items.filter(x=>x.Id===id);
    const earlier=snapshot.earlier?.find(x=>x.index===index&&x.Id===id);
    let row=hits.length?hits.length===1&&hits[0]:earlier??previousSkills.find(x=>x.Index===index)?.Item;
    // Only the new session can establish the equipped slot. An old inventory
    // may supply the level of that exact instance, never an equip decision.
    if(!row&&!hits.length&&stock.length<=2048&&skillSlot(index).supportIndex!==null
      &&layout.filter(x=>x.key===index&&x.value?.skillId===id).length===1
      &&!list(old?.dressSkillItems).some(x=>x.Item?.Id===id)){
      const candidates=stock.filter(x=>x.Id===id);
      if(candidates.length===1)row=candidates[0];
    }
    if(!row||row.BaseId!==parseInt(id,10)||!Number.isInteger(row.Level)||row.Level<1||row.Level>100)continue;
    if(row.BaseId===7352){
      if(index!==1||!hits.length||row.Level!==20||row.ServerAffixSourceId!==1||
        !row.EquipID?.startsWith?.('4537_')||!eq(snapshot,5,row.EquipID)||
        list(pages[-1]).filter(v=>v===row.EquipID).length!==1)continue;
      const worn=list(root.bag?.wearItems).filter(z=>z?.Index===5||z?.Item?.Id===row.EquipID);
      if(worn.length>1||worn.some(z=>z.PageId!==-1||z.Index!==5||z.Item?.Id!==row.EquipID||
        z.Item.BaseId!==4537||z.Item.UniqueItmId!==113287))continue;
      if(!record.gear.some(x=>x.Index===5)&&missing('gear','wearItems')){
        record.gear.push({PageId:-1,Index:5,BaseId:4537,UniqueItmId:113287});
        warn('gear','화염의 정수와 장착 기록으로 타오르는 세계를 확인했습니다. 생략된 장비 옵션은 미확인입니다.');
      }
    }
    if(stock.includes(row))fromStock++;
    else if(!hits.length)borrowed++;
    record.skills.push({PageId:-6,Index:index,BaseId:row.BaseId,Level:row.Level});
  }
  if(borrowed)warn('skills','스킬·보조 '+borrowed+'개는 같은 칸의 동일한 스킬에 기록된 이전 로그인 레벨입니다.');
  if(fromStock)warn('skills','장착이 확인된 보조 '+fromStock+'개의 레벨은 백업의 동일한 보조 기록을 사용했습니다.');
}
