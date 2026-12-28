import { SS14_CARDS_EN } from './data/ss14Cards.en.generated.js';
import { SS14_EXTENSIONS } from './data/ss14Extensions.generated.js';
import { inspectSeasonPrism } from './seasonPrismPlacement.js';

// SS14 Phantasmagoria. Only the resolved 121 tier has these affixes.
// scripts/verify-ss14-prism-effects.mjs checks the nested modifiers, tags and help.
const rules=new Map([
  ['1214300431',['steep_strike_chance','add_percent',9,'+9 % Steep Strike chance.','슬래시 확률']],
  ['1214300441',['additional_shadow_damage','more',6,'+6 % additional Shadow Damage','환영 대미지 추가']],
  ['1214300451',['demolisher_charge_recovery_speed','add_percent',30,'+30 % Demolisher Charge Restoration Speed','파괴 에너지 회복 속도']],
  ['1214300471',['deterioration_chance','add_percent',16,'+16 % Deterioration Chance','악화 확률']],
  ['1214300481',['multistrike_damage_increment','add_percent',12,'Multistrikes deal 12 % increasing damage','연속 공격 대미지 증가']],
  ['1214300491',['command_per_second','add',3,'+ 3 Command per second','초당 통솔']],
  ['1214300501',['spirit_magus_initial_growth','add',24,'+24 initial Growth for Spirit Magi','마령의 최초 성장치']],
  ['1214300551',['spirit_magus_origin_effect','add_percent',12,'+12 % Origin of Spirit Magus effect','마령의 근원 효과']]
]);
export const prismLabels=Object.fromEntries([...rules.values()].map(([stat,,,,label])=>[stat,label]));

export function applyPrismEffect(row,item,plan){
  const prismModifier=item.rareRandomAffixModifierId;
  const rule=rules.get(prismModifier);
  if(!rule)return false;
  const [stat,operation,base,sourceText]=rule;
  if(plan.type!=='legendary'||plan.effectText!==sourceText||!Number.isFinite(plan.multiplier)||plan.multiplier<0){
    row.blockers.push({reason:'프리즘의 레전드 중위 재능 옵션을 확인하세요.'});
  }else if(plan.multiplier>0){
    row.effects.push({stat,operation,sourceText,value:base*plan.multiplier,unit:operation==='add'?'flat':'percent',
      prismModifier,path:row.path,group:row.group,receipt:row.receipt});
    if(plan.tenacityBonus)row.effects.push({stat:'max_tenacity_blessing_stacks',operation:'add',unit:'flat',
      sourceText:plan.blessingText,value:plan.tenacityBonus,path:row.path,group:row.group,receipt:row.receipt});
  }
  return true;
}

export function isPrismEffect(effect){
  const rule=rules.get(effect.prismModifier);
  return effect.path==='talents.placedPrism'&&effect.group==='talents'&&!!rule
    &&effect.stat===rule[0]&&effect.operation===rule[1]&&effect.sourceText===rule[3]
    &&Number.isFinite(effect.value)&&effect.value>0;
}

export function prismValue(effects,stat){
  return effects.find(e=>e.stat===stat&&isPrismEffect(e))?.value??0;
}

// A measured final value must never gain a second copy of the modifier.
// These choices describe the input, not conditional buffs for the uptime preset.
function choose(row,build,mode,label,options){
  const conditionGroup='prism-'+mode,key=row.path+':'+conditionGroup;
  const sourcePageSha256=row.receipt.sourcePageSha256;
  const binding=build.ss14Inputs?.componentConditions?.[key];
  const value=binding?.sourcePageSha256===sourcePageSha256&&[0,1].includes(binding.value)?binding.value:'';
  row.conditionControls.push({key,conditionGroup,sourcePageSha256,label,expression:label,
    kind:'boolean',fixedScenarioOnly:true,options,value,max:1,sourceText:row.detail});
  if(value===''){
    row.blockers.push({reason:label+'을 선택하세요.'});
    row.status='partial';
  }
  return value;
}

export function fixedSlash(slot){
  return slot?.supports?.some(s=>['supports-ss14-current-focused-slash-behead-noble',
    'supports-ss14-current-whirlwind-wind-barrier-magnificent'].includes(s?.supportId));
}

export function bindPrismModes(rows,build){
  const row=rows.find(r=>r.path==='talents.placedPrism'&&r.talentTransform);
  const effect=row?.effects.find(isPrismEffect);
  if(!effect)return;
  const slots=[...(build.skills?.active??[]),...(build.skills?.passive??[])];
  const cards=slots.map(s=>SS14_CARDS_EN.records[s?.skillId]);
  const variableSlash=cards.some((c,i)=>['Focused_Slash','Berserking_Blade','Icy_Blade','Whirlwind','Flame_Slash']
    .includes(c?.sourceRecordKey)&&!fixedSlash(slots[i]));
  if(effect.stat==='steep_strike_chance'&&variableSlash){
    effect.applyToShare=choose(row,build,'slash','슬래시 비율 입력 기준',['프리즘 포함 실측 비율','프리즘 전 확률에 합산']);
  }
  if(effect.stat==='deterioration_chance'){
    const measured=cards.some((c,i)=>c?.sourceRecordKey==='Wilt_Spike'&&build.ss14Inputs?.dps?.skills?.[i]?.settledPerHit>0)
      ||slots.some(slot=>slot?.supports?.some(s=>/-(?:rising-evil|crescent-slash-vile-magnificent)$/u.test(s?.supportId??'')));
    if(measured)effect.addToSettled=choose(row,build,'settled','악화 정산 수 입력 기준',['프리즘 포함 실측값','다른 출처만 입력']);
  }
  const tag=name=>cards.some((c,i)=>c?.tags.includes(name)&&build.ss14Inputs?.dps?.skills?.[i]?.minionCount!==0);
  if(effect.stat==='command_per_second'&&tag('Synthetic Troop')){
    effect.beforeGain=choose(row,build,'command','통솔 입력 기준',['획득 후 현재 수치','획득 직전 수치에 1초분 추가']);
  }
  if(effect.stat==='spirit_magus_initial_growth'&&tag('Spirit Magus')){
    effect.beforeGain=choose(row,build,'growth','마령 성장치 입력 기준',['프리즘 포함 현재 수치','프리즘 제외 수치에 최초 한 번 추가']);
  }
}

// This lookup only enables relevant fields. Calculation always requires a validated projection.
export function selectedPrismStat(build,expected){
  const placed=build?.talents?.placedPrism;
  const inventory=build?.talents?.prismInventory;
  if(!placed||!Array.isArray(inventory))return;
  const [item,duplicate]=inventory.filter(p=>p&&(p.instanceId??p.id)===placed.instanceId);
  const rule=rules.get(item?.rareRandomAffixModifierId);
  if(duplicate||!rule||expected&&rule[0]!==expected)return;
  const plan=inspectSeasonPrism(build,item,SS14_EXTENSIONS.pages['en/Ethereal_Prism']);
  if(plan.supported&&plan.type==='legendary'&&plan.effectText===rule[3]&&plan.multiplier>0)return rule[0];
}

const resources={
  command_per_second:['Synthetic Troop','command',-100,100],
  spirit_magus_initial_growth:['Spirit Magus','growth',100,1000],
};

// Growth is an initial flat amount. Command is one observed gain, not a net
// steady-state value. Other changes including natural return precede the input.
// Feed the same derived binding to supports, owner effects, minions and modules.
// Never send it back to persistence or use it to seed another simulation.
export function prismResources(build,project){
  const stat=selectedPrismStat(build);
  const resource=resources[stat];
  if(!resource)return {build};
  const effect=project(build).effects.find(e=>e.stat===stat&&isPrismEffect(e));
  if(effect?.beforeGain!==1&&effect?.beforeGain!==0)return {build};
  const [tag,field,min,max]=resource;
  const input=build.ss14Inputs,dps=input?.dps;
  const skills={...dps?.skills},changes={};
  const slots=[...(build.skills?.active??[]),...(build.skills?.passive??[])];
  for(const [index,slot] of slots.entries()){
    const card=SS14_CARDS_EN.records[slot?.skillId],binding=skills[index];
    if(!card?.tags?.includes(tag)||binding?.itemId!==card.itemId||binding.sourcePageSha256!==card.sourcePageSha256)continue;
    const before=binding[field];
    if(!Number.isFinite(before)||before<min||before>max)continue;
    const after=Math.min(max,before+(effect.beforeGain?effect.value:0));
    skills[index]={...binding,[field]:after};
    changes[index]={field,before,after};
  }
  return {build:{...build,ss14Inputs:{...input,dps:{...dps,skills}}},changes};
}
