import {SS14_COMPONENTS} from './data/ss14Components.generated.js';
import {SS14_CARDS_EN} from './data/ss14Cards.en.generated.js';
import {SS14_SUPPORTS_EN} from './data/ss14Supports.en.generated.js';
import {SS14_LOG_COMPLETION} from './data/ss14LogCompletion.generated.js';
import {SS14_RULES} from './data/ss14Rules.generated.js';
import {SS14_EXTENSIONS} from './data/ss14Extensions.generated.js';
import {seasonEffectLevelBonus} from './seasonSkillLevels.js';
import {validEternityStacks} from './seasonNativeSpellOptions.js';

const total=items=>items.reduce((n,x)=>n+x,0);
const more=items=>items.reduce((n,x)=>n*(1+x/100),1);
const matched=(binding,card,id)=>binding?.itemId===id&&card?.season==='SS14'&&
  card.status==='collected-preview'&&binding.sourcePageSha256===card.sourcePageSha256;
const byId=(group,id)=>SS14_COMPONENTS.pages['https://tlidb.com/en/'+group]?.parsed.entries.find(e=>e.id===String(id));

function levelRow(card,id,level){
  const page=SS14_LOG_COMPLETION.levels[id];
  if(!card||!Number.isInteger(level)||level<1||level>40||page?.season!=='SS14'||page.sourceUrl!==card.sourceUrl||
      !page.acceptedCards?.some(x=>x.hash===card.sourcePageSha256&&x.detail===card.detail))return;
  return page.rows.find(x=>Number(x[0])===level)?.[1];
}

// Each layer is read once. In particular do not add a parsed tooltip to the
// same item's numeric log option, or apply a conditional stack a second time.
export function immolationSources(build,report){
  const inputs=build.ss14Inputs;
  const gaps=new Set(),missing=reason=>gaps.add(reason);
  const rows=report.componentProjection.rows.filter(r=>['hero','talents','divinity','pact'].includes(r.group)
    &&r.receipt?.season==='SS14'&&r.receipt.sourcePageSha256&&inputs.componentReceipts?.[r.receipt.sourceUrl]===r.receipt.sourcePageSha256&&
    !r.blockers?.some(b=>/원문.*(?:변경|미확보)|다시 선택|다시 배치|다시 이전/u.test(b.reason)));
  const usable=e=>Number.isFinite(e.value)&&!e.target&&!e.per&&
    !e.condition&&!e.conditionRequirements&&!e.conditionGroup;
  const effects=rows.flatMap(r=>r.effects).filter(usable);
  const breakdown=(...stats)=>{
    const parts={hero:0,talents:0,divinity:0,pact:0};
    for(const r of rows)for(const e of r.effects)
      if(usable(e)&&stats.includes(e.stat)&&e.operation==='add_percent')parts[r.group]+=e.value;
    return parts;
  };
  const ingredients=report.componentProjection.rows.filter(r=>r.path?.startsWith('skills.elixirs.')
    &&r.ingredientTraitState&&r.ingredientText&&r.receipt?.season==='SS14'
    &&r.receipt.sourceUrl==='https://tlidb.com/en/Licorice_Note'&&r.receipt.sourcePageSha256
    &&SS14_EXTENSIONS.pages['en/Licorice_Note'].sourcePageSha256===r.receipt.sourcePageSha256);
  const values=(stat,op)=>effects.filter(e=>e.stat===stat&&e.operation===op).map(e=>e.value);
  const sum=(...stats)=>total(stats.flatMap(stat=>values(stat,'add_percent')));
  const add=stat=>total(values(stat,'add'));
  const mult=(...stats)=>more(stats.flatMap(stat=>values(stat,'more')));
  const audit={total:0,known:0,fixed:0,incomplete:0,unbound:false};
  const gear=report.components.filter(c=>c.category==='gear').flatMap(c=>(c.calculations??[]).flatMap(calc=>{
    const index=calc.slotIndex,binding=inputs.gear?.[index];
    if(!binding||binding.itemId!==c.id||binding.itemId!==build.gear.slots[index]?.itemId||!calc.logOptions){
      audit.unbound=true;
      missing('직접 선택한 장비의 미확인 옵션');return [];
    }
    if(!binding.logGear?.complete){
      audit.incomplete++;
      missing('현재 로그인에서 일부 생략된 장비 또는 이전 장착 기록');
    }
    audit.total+=calc.logOptions.length;
    audit.known+=calc.logOptions.filter(o=>o.spellOption).length;
    audit.fixed+=calc.logOptions.filter(o=>o.spellOption?.fixed).length;
    if(calc.logOptions.some(o=>o.reason&&!o.spellOption))missing('설치된 수치표와 연결되지 않은 장비 옵션');
    return calc.logOptions.flatMap(o=>o.spellOption?[{...o.spellOption,index}]:[]);
  }));
  const options=kind=>gear.filter(o=>o.kind===kind).map(o=>o.args);
  const limits=Object.fromEntries(gear.filter(o=>o.index===6&&['morale','nightmare','reign'].includes(o.kind))
    .map(o=>[o.kind,o.kind==='reign'?10:o.args[2]]));
  const stacks=validEternityStacks(build)?inputs.eternityStacks??{}:{};
  const eternal=Object.fromEntries(Object.keys(limits).map(key=>[key,stacks[key]??0]));
  const stat=kind=>total(options(kind).map(args=>args[0]));
  const chosen=(group,id,omitProjected)=>{
    const category=group==='Talent'?'talents':'divinity';
    const selected=rows.filter(r=>r.group===category&&
      ['data-id:','data-talent-id:'].some(prefix=>r.receipt.sourceRecordKey?.startsWith(prefix+id+':'))
      &&(category==='talents'?r.itemId==='talents-'+id:r.receipt.sourceUrl==='https://tlidb.com/en/'+group)
      &&SS14_COMPONENTS.pages[r.receipt.sourceUrl]?.sourcePageSha256===r.receipt.sourcePageSha256
      &&inputs.componentReceipts?.[r.receipt.sourceUrl]===r.receipt.sourcePageSha256);
    if(!selected.length)return 0;
    const text=byId(group,id)?.detail;
    if(!text)return 0;
    const count=total(selected.map(x=>x.selectionCount));
    const max=text.match(/Max Active Divinity: (\d+)/u);
    const active=group==='Divinity_Slate'&&max?Math.min(count,+max[1]):count;
    if(!omitProjected)return active;
    // The specialised path only supplies the part not already projected.
    const [stat,op]=omitProjected;
    const projected=total(selected.filter(r=>r.effects.some(e=>usable(e)&&e.stat===stat&&e.operation===op))
      .map(r=>r.selectionCount));
    return Math.max(0,active-projected);
  };
  const talent=id=>chosen('Talent',id),slate=id=>chosen('Divinity_Slate',id);
  const remainder=(id,stat,op)=>chosen('Talent',id,[stat,op])+chosen('Divinity_Slate',id,[stat,op]);
  const focusDamage=10*total([30060400,32060200,34060400].map(id=>remainder(id,'damage','add_percent')));
  // Explicit blessing inputs can already have materialised these lines in
  // the component projection. Count the unprojected copies per source.
  const focusSpellPerStack=3*remainder(31001100,'spell_damage','more');
  const focusCritPerStack=5*remainder(31070200,'spell_critical_strike_damage','add_percent');
  const focusCast=4*remainder(31060200,'cast_speed','add_percent');
  const elixirDamage=12*remainder(62050400,'damage','add_percent');
  const afflictionGain=add('affliction_per_second')+total([
    [13060500,8],[50050100,6],[50060100,12],[52040200,6],[52050200,18],[50001300,30],[92100009,48]
  ].map(([id,value])=>value*remainder(id,'affliction_per_second','add')));
  const afflictionMore=mult('affliction_effect')*1.3**remainder(50001300,'affliction_effect','more')
    *1.08**remainder(92100009,'affliction_effect','more');
  const skillLevel=(card,index)=>seasonEffectLevelBonus(effects,card,false,index)
    +(card.tags.includes('Spell')?stat('spellLevel'):0)+(index<5?stat('activeLevel'):0);
  const slots=[...build.skills.active,...build.skills.passive];
  function levelLink(itemId,level,index=-1,supportIndex=-1){
    const support=supportIndex>=0;
    const card=(support?SS14_SUPPORTS_EN:SS14_CARDS_EN).records[itemId];
    const binding=support?inputs.supports?.[index+':'+supportIndex]:inputs.skills?.[index];
    if(!matched(binding,card,itemId)){missing('저장된 스킬과 SS14 원문 연결');return;}
    const actual=level+(support?seasonEffectLevelBonus(effects,card,true,index):skillLevel(card,index));
    const key=card.sourceRecordKey;
    const text=levelRow(card,itemId,actual);
    return {key,level:actual,text,card,index};
  }
  const skill=index=>{
    const slot=slots[index];
    return slot?.skillId?levelLink(slot.skillId,slot.level,index):undefined;
  };
  const support=(index,key)=>{
    const links=slots[index]?.supports??[];
    const found=links.flatMap((slot,i)=>slot?.supportId&&SS14_SUPPORTS_EN.records[slot.supportId]?.sourceRecordKey===key?[i]:[]);
    if(!found.length)return;
    if(found.length!==1||found[0]>=slots[index].unlockedSupportCount){
      missing('보조 연결 중복 또는 미개방 칸');return;
    }
    const i=found[0];
    return levelLink(links[i].supportId,links[i].level,index,i);
  };
  const granted=(id,level)=>levelRow(SS14_SUPPORTS_EN.records[id],id,level);
  const attribute=(key,flat,increase)=>{
    const base=inputs.character?.[key];
    const supplied=Number.isFinite(base)&&base>=0&&base<=100000;
    const page=SS14_RULES.pages['en/'+key[0].toUpperCase()+key.slice(1)];
    const known=supplied&&page?.season==='SS14'&&page.sourcePageSha256===inputs.ruleReceipts?.[page.sourceUrl];
    const bonus=flat+add(key)+add('all_stats')+add('all_attributes');
    const scale=1+(increase+sum(key,'all_stats','all_attributes'))/100;
    return {value:known?(base+bonus)*scale:null,contribution:known?(base+bonus)*scale:bonus*scale,
      rate:page?.body.match(/as a main stat by ([\d.]+)%/u)?.[1]};
  };
  const int=attribute('intelligence',stat('int'),stat('intPct'));
  const str=attribute('strength',0,0);
  const dex=attribute('dexterity',0,0);
  const magusMore=more(values('additional_spirit_magus_skill_damage','more_percent'));
  if(int.value===null||str.value===null)missing('입력하지 않은 기본 힘·지혜의 주 속성 보너스');
  return {rows,gear,slots,int,str,dex,magusMore,ingredients,limits,eternal,audit,options,stat,sum,add,mult,talent,slate,skill,support,granted,skillLevel,
    breakdown,focusDamage,focusSpellPerStack,focusCritPerStack,focusCast,elixirDamage,afflictionGain,afflictionMore,
    missing,gaps,effectCount:effects.length};
}
