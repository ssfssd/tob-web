import {SS14_EXTENSIONS} from './data/ss14Extensions.generated.js';
import {memoryTraitTier} from './seasonMemories.js';
import {editSeasonWorkspace as edit} from './seasonWorkspace.js';

// Each entry is a row family in the SS14 custom-slot table. Only identities
// and tiers come from it. The client archive also contains pre-patch values.
export const materialFamilies=[
  [['sharp-leaf-grass','double-thorn-flower','diffuse-spores'],
    ['tenacious-moss','ghost-pistil','chameleon-vine'],
    ['pod-shell','gladiolus-leaf','tumbleweed-seed']],
  [['fairy-tears','thunder-dragon-scale','gargoyle-horn'],
    ['pod-shell','gladiolus-leaf','tumbleweed-seed']],
];
const values=x=>x&&typeof x==='object'?Object.values(x):[];
const active='CustomSlotState_Active';

function resolveMaterial(build,bottle,{key,value}){
  const family=materialFamilies[bottle][key-1];
  if(!Number.isInteger(key)||!family||value?.index!==key||value.state!==active)return;
  const id=value.chooseOptionId, effects=values(value.effectOptionIds),options=values(value.optionIds);
  if(!Number.isSafeInteger(id)||effects.length!==1||effects[0]!==id||options.length!==3)return;
  const tier=id%10,base=(bottle+1)*1000+key*100+tier;
  if(tier<1||tier>5||![10,20,30].every(i=>options.includes(base+i)))return;
  const item=family[(id-base)/10-1];
  const level=key===materialFamilies[bottle].length?45:bottle===1?75:1;
  const slot=[45,60,75].indexOf(level);
  const memory=slot>=0&&build.hero?.memories?.[slot];
  if(!item||memory&&memoryTraitTier(build,level).tier!==tier)return;
  return {key,item,tier,manual:!memory};
}

function fillBottle(doc,i,row){
  const build=doc.targetBuild,slot=build.skills.elixirs?.[i];
  const skill=SS14_EXTENSIONS.elixirs.find(e=>e.id===slot?.skillId);
  if(!skill||build.skills.active[i+1]?.skillId!==skill.itemId||slot.ingredientIds?.length)return;
  const entries=values(row.materialSlots);
  if(!entries.length||entries.length>materialFamilies[i].length)return;
  const selected=entries.map(e=>e&&resolveMaterial(build,i,e));
  if(!selected.every(Boolean)||new Set(selected.map(m=>m.key)).size!==entries.length)return;
  let next=doc;
  for(const [key,m] of selected.sort((a,b)=>a.key-b.key).entries())
    next=edit(next,{kind:'elixir-ingredient',slotIndex:i,key,value:m.item});
  // The control fingerprint includes the entire bottle. Bind its tier after
  // completing the slot, so appending a second material cannot stale the first.
  for(const m of selected)if(m.manual)
    next=edit(next,{kind:'extension-input',key:'ingredient:'+i+':'+m.item+':tier',value:m.tier});
  return next;
}

export function applyLoginIngredients(doc,snapshot,warn){
  if(doc.targetBuild.hero?.branchId!=='hero-tlidb-com-cn-licorice-note')return doc;
  const rows=values(snapshot.root.customSkillSlots?.customSkillSlots);
  if(snapshot.truncated.some(t=>t.path[0]==='customSkillSlots')||rows.length>2){
    warn('skills','약재 기록이 잘리거나 중복되어 제외했습니다.');
    return doc;
  }
  for(const i of [0,1]){
    const matching=rows.filter(r=>r?.id===i+2||r?.customId===i+1);
    if(!matching.length)continue;
    const [row]=matching;
    let next;
    if(matching.length===1&&row.customId===i+1&&row.id===i+2&&row.state===active){
      try{next=fillBottle(doc,i,row);}catch{ /* A stale trait or an incompatible skill invalidates this bottle only. */ }
    }
    if(next)doc=next;
    else warn('skills',(i?'특수':'기본')+' 약병의 약재·특성 단계 또는 장착 칸이 일치하지 않아 약재를 제외했습니다.');
  }
  return doc;
}
