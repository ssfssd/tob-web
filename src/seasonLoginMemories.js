import {itemFields} from './gameLogSnapshot.js';
import {editSeasonWorkspace as edit} from './seasonWorkspace.js';
import {seasonMemoryOptions} from './seasonNativeSelections.js';
import {seasonMemoryRows} from './seasonMemories.js';
import {enhancedMemoryBase,memoryQuality} from './seasonMemoryQuality.js';
import {SS14_MEMORIES} from './data/ss14Memories.generated.js';

// The server supplies both the enhancement level and the resulting modifier.
// Accept the base only if the slot, rarity, level, modifier and value agree.
function memoryBase(options,base,quality,level) {
  if(!quality||!Number.isInteger(level)||level<1||level>quality.maxLevel||
    !base||base.invalid||base.DynArgs?.length!==1)return;
  const matches=options.baseGroups.filter(group=>{
    const line=enhancedMemoryBase(group,quality.id,level);
    const value=line?.ko.match(/\+(\d+(?:\.\d+)?)\s*%?$/u)?.[1];
    return line?.record==='installed-modifier:'+base.Id && Number(value)===base.DynArgs[0];
  });
  // Both legacy minion speed labels point to a single combined SS14 modifier.
  return matches[0];
}

function addAffix(copy,options,slotIndex,affix,used) {
  const matches=options.affixGroups.flatMap(group=>group.tiers
    .filter(tier=>tier.ref?.modifierId===String(affix.Id)).map(tier=>({group,tier})));
  if(affix.invalid||matches.length!==1)throw Error('SS14에서 확인되지 않은 옵션입니다.');
  const [{group,tier}]=matches;
  if(used.has(group.id))throw Error('같은 추억 옵션이 중복되었습니다.');
  const key=group.id+'|'+tier.tierId;
  let next=edit(copy,{kind:'memory-affix',slotIndex,key,value:1});
  const path=`hero.memories.${slotIndex}.${group.kind}.${group.id}`;
  const row=seasonMemoryRows(next.targetBuild).find(r=>r.path===path);
  if(!row?.record)throw Error('추억 옵션의 근거를 찾을 수 없습니다.');
  const controls=row.memoryRollControls??[], values=affix.DynArgs??[];
  if(controls.length){
    if(controls.length!==values.length)throw Error('추억 옵션의 수치 개수가 다릅니다.');
    for(const [i,control] of controls.entries())
      next=edit(next,{kind:'memory-roll',key:control.key,value:values[i]});
  }else if(values.length){
    const page=SS14_MEMORIES.pages['en/'+tier.ref.slug];
    const source=page?.rows.find(r=>r.id===tier.ref.modifierId);
    const numbers=(source?.rollFragments??[]).map(Number);
    if(values.length!==numbers.length||values.some((value,i)=>value!==numbers[i]))
      throw Error('추억의 고정 수치가 SS14와 다릅니다.');
  }
  used.add(group.id);
  return next;
}

export function applyLoginMemories(copy,entries,rows) {
  for(const [slotIndex,slot] of [1,2,3].entries()){
    const options=seasonMemoryOptions(slotIndex),label=options.name;
    const matches=entries.filter(v=>v?.index===slot);
    if(!matches.length)continue;
    const [entry]=matches;
    if(matches.length!==1){rows.push({label,reason:'같은 추억 칸이 중복되었습니다.'});continue;}
    if(entry.state!=='Active'){
      if(entry.detail?.BaseId||entry.Id)rows.push({label,reason:'활성 상태를 확인할 수 없습니다.'});
      continue;
    }
    const detail=entry.detail;
    if(!detail||detail.BaseId!==71000+slot||!copy.targetBuild.hero?.branchId||
       (entry.Id&&detail.Id&&entry.Id!==detail.Id)||detail.BaseAttrBoostValue||detail.UniqueItmId||
       Object.keys(detail.AwakenAffix??{}).length){
      rows.push({label,reason:'장착 칸이나 각성 및 추가 배율을 확인해야 합니다.'});
      continue;
    }
    const {affixes}=itemFields(detail);
    const quality=memoryQuality(detail.RareValue),level=detail.ReminiscenceLevel;
    const base=affixes.BaseAttrAffix?.length===1&&memoryBase(options,affixes.BaseAttrAffix[0],quality,level);
    if(!base){rows.push({label,reason:'희귀도와 강화 단계에 맞는 기본 옵션을 확인할 수 없습니다.'});continue;}
    let next=edit(copy,{kind:'memory-selection',slotIndex,value:base.id,enhancedBase:true});
    next=edit(next,{kind:'memory-quality',slotIndex,value:quality.id,enhancedBase:true});
    next=edit(next,{kind:'memory-enhancement',slotIndex,value:level,enhancedBase:true});
    const used=new Set();
    for(const key of ['FixedBaseAffix','BaseAffix','Prefix','Suffix']){
      for(const affix of affixes[key]??[]){
        try{next=addAffix(next,options,slotIndex,affix,used);}
        catch{rows.push({label,reason:'확인할 수 없는 추억 옵션 하나를 제외했습니다.'});}
      }
    }
    copy=next;
    rows.push({label,name:quality.name+' +'+level+' · 옵션 '+used.size+'개'});
  }
  return copy;
}
