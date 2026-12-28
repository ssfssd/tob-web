// SS14 skill item 8005. A cooldown suffix and a duration suffix have the
// same roll range, so a naked number is insufficient to identify the effect.
const life='supports-ss14-current-activation-medium-life';
const list=value=>Object.values(value??{});
const inRange=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;

export function validActivation(binding){
  const a=binding?.activation;
  return a===undefined||binding.itemId===life&&a!==null&&typeof a==='object'&&!Array.isArray(a)
    &&Object.keys(a).length===3&&inRange(a.threshold,20,95)
    &&['duration','recovery'].includes(a.kind)&&inRange(a.value,12,19);
}

function readActivation(item){
  if(item?.BaseId!==8005)return;
  const rows=list(item.Prefix);
  const single=row=>list(row?.DynArgs).length===1?list(row.DynArgs)[0]:undefined;
  if(rows.length!==2)return;
  const trigger=rows.find(x=>x.Id===771005001);
  const effect=rows.find(x=>x.Id===771005021||x.Id===771005011);
  if(!trigger||!effect)return;
  const activation={threshold:single(trigger),kind:effect.Id===771005021?'duration':'recovery',value:single(effect)};
  if(validActivation({itemId:life,activation}))return activation;
}

// Only emit bounded rolls. Do not copy instance IDs or raw item structures
// into a document. A clipped bag can be joined to the refreshed skill page.
export function bindActivationMedia(build,{root,pages,earlier}){
  const equipped=list(root.bag?.dressSkillItems),layout=list(root.skillLayout?.slots);
  const skills=list(root.skills?.skills),page=pages?.[-6];
  for(const index of [1,2]){
    const key=index+':0',position=(index+1)*100+1;
    const binding=build.ss14Inputs.supports?.[key];
    if(binding?.itemId!==life)continue;
    const worn=equipped.filter(r=>r.Index===position&&r.PageId===-6);
    if(worn.length>1)continue;
    const item=worn[0]?.Item;
    const id=page?.[position]??item?.Id;
    if(id&&((item&&item.Id!==id)||parseInt(id,10)!==8005||list(page).filter(v=>v===id).length>1
      ||layout.some(x=>x.key===position&&x.value?.skillId!==id||x.key!==position&&x.value?.skillId===id)))continue;
    const inventory=id?skills.filter(r=>r.Id===id):[];
    if(inventory.length>1||!item&&!page?.[position])continue;
    const matches=[item,...inventory].filter(Boolean);
    if(!matches.length){
      const prior=earlier?.find(r=>r.index===position&&r.Id===id&&r.BaseId===8005&&r.Prefix);
      if(prior)matches.push(prior);
    }
    const first=readActivation(matches[0]);
    if(!first||matches.some(row=>row.Level!==build.skills.active[index]?.supports?.[0]?.level
      ||JSON.stringify(readActivation(row))!==JSON.stringify(first)))continue;
    binding.activation=first;
  }
}
