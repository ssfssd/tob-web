import {extractSnapshot,itemFields} from './gameLogSnapshot.js';
import {loginOwner,recoverPactSockets} from './seasonLoginPact.js';
import {readLoginSnapshot} from './seasonLoginReader.js';
import {skillSlot} from './localGameLogImport.js';

const list=o=>Object.values(o??{});
const omitted=(snapshot,name)=>snapshot.truncated.some(({path})=>path[0]==='bag'&&(!path[1]||path[1]===name));
const eq=(snapshot,index,id)=>snapshot.pages?.['-1']?.[index]===id;

// A level or roll can only follow the same instance in the same slot.
// Never take the equipped layout from a backup. A repeated/truncated page,
// conflicting layout, or a more recent item with differing data wins.
function exactSkill(s,index,id,allowWorn=false){
  const page=s?.pages?.[-6];
  if(!id||!s||(!page&&!allowWorn))return false;
  if(page&&(page[index]!==id||list(page).filter(x=>x===id).length!==1))return false;
  const slots=list(s.root.skillLayout?.slots),worn=list(s.root.bag?.dressSkillItems);
  if(slots.length>128||worn.length>128)return false;
  const layouts=slots.filter(x=>x.key===index||x.value?.skillId===id);
  const equipped=worn.filter(x=>x.Index===index||x.Item?.Id===id);
  return layouts.length<=1&&layouts.every(x=>x.key===index&&x.value?.skillId===id)
    &&(page?equipped.length<=1:equipped.length===1)
    &&equipped.every(x=>x.PageId===-6&&x.Index===index&&x.Item?.Id===id);
}

function priorSkill(s,index,id){
  const worn=list(s.root.bag?.dressSkillItems).filter(x=>x.Index===index);
  const stock=list(s.root.skills?.skills);
  if(worn.length>1||worn.some(x=>x.PageId!==-6)||stock.length>2048)return null;
  const inventory=stock.filter(x=>x.Id===id);
  if(inventory.length>1)return null;
  const rows=[...worn.map(x=>x.Item),...inventory];
  if(!rows.length){
    const earlier=s.earlier?.filter(x=>x.index===index||x.Id===id)??[];
    if(!earlier.length)return undefined;
    return earlier.length===1&&earlier[0].index===index&&earlier[0].Id===id?earlier[0]:null;
  }
  if(rows.some(x=>x.BaseId!==parseInt(id,10)||x.Level!==rows[0].Level||
    x.BaseId===8005&&JSON.stringify(x.Prefix)!==JSON.stringify(rows[0].Prefix)))return null;
  return rows[0];
}

function recoverFlameSkills(now,previous,oldest){
  const page=now.pages?.[-6],prior=previous.pages?.[-6];
  if(parseInt(page?.[1],10)!==7352||page[1]!==prior?.[1])return;
  if(omitted(now,'dressSkillItems')){
    for(const [slot,id] of Object.entries(page)){
      const index=Number(slot);
      if(index===1||!skillSlot(index)||!exactSkill(now,index,id)||!exactSkill(previous,index,id)
        ||now.earlier.some(x=>x.index===index||x.Id===id)
        ||list(now.root.bag?.dressSkillItems).some(x=>x.Index===index)
        ||list(now.root.skills?.skills).some(x=>x.Id===id))continue;
      let row=priorSkill(previous,index,id);
      if(row===undefined&&omitted(previous,'dressSkillItems')&&exactSkill(oldest,index,id))
        row=priorSkill(oldest,index,id);
      if(!row||row.BaseId!==parseInt(id,10)||!Number.isInteger(row.Level)||row.Level<1||row.Level>100)continue;
      now.earlier.push({index,Id:id,Level:row.Level,BaseId:row.BaseId,...(row.BaseId===8005?{Prefix:row.Prefix}:{})});
    }
  }
  if(now.flameFollower||now.unmatchedSkillTrace||!previous.flameFollower?.beam||!previous.flameFollower.circle)return;
  // Only the optional linked cooldown gem can be absent on either side.
  // The player skill and equipment rosters must otherwise be identical.
  const gear=now.pages?.[-1],oldGear=previous.pages?.[-1];
  if(!gear?.[5]||list(gear).length!==list(oldGear).length||Object.keys(gear).some(k=>gear[k]!==oldGear[k]))return;
  const slots=new Set([...Object.keys(page),...Object.keys(prior)]);
  for(const slot of slots){
    const id=page[slot],old=prior[slot];
    if(id===old&&exactSkill(now,+slot,id)&&exactSkill(previous,+slot,id))continue;
    if(slot!=='101'||id&&old||parseInt(id??old,10)!==7478||
      !exactSkill(id?now:previous,+slot,id??old))return;
  }
  now.flameFollower={beam:true,circle:true,previous:true};
}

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
  // Only the immediately preceding file may supply gear rolls.
  const bag=previous.snapshot.root.bag;
  if(list(bag?.wearItems).length>128||list(bag?.dressSkillItems).length>128||
     list(bag?.dressingTalentBlocks).length>48)throw Error('백업 로그의 장착 기록이 허용 범위를 초과했습니다.');
  // Recovery mutates the prerequisite nodes. Identify the original reply
  // first, so a later single-file read can match only that exact login.
  const stamp=await options.beforeRecovery?.(latest);
  recoverFlameSkills(latest.snapshot,previous.snapshot,oldest?.snapshot);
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
    if(!skillSlot(index)||record.skills.some(x=>x.Index===index)||!exactSkill(snapshot,index,id))continue;
    const hits=items.filter(x=>x.Id===id);
    const earlier=snapshot.earlier?.find(x=>x.index===index&&x.Id===id);
    const prior=previousSkills.find(x=>x.Index===index);
    let row=hits.length?hits.length===1&&hits[0]:earlier??(prior&&exactSkill(previous,index,id,true)?priorSkill(previous,index,id):null);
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
