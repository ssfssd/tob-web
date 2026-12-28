import {SS14_EXTENSION_NATIVE} from './data/ss14ExtensionNative.generated.js';
import {SS14_COMPONENTS} from './data/ss14Components.generated.js';

const pct=n=>1+n/100;
const number=(s,re)=>{const m=s?.match(re);return m?Number(m[1]):undefined;};
const lines=row=>(row?.blockers??[]).map(b=>b.sourceText).filter(Boolean).join('\n');
const heroUrl='https://tlidb.com/en/Licorice_Note';

export function licoriceProfile(build,p){
  const hero=build.ss14Inputs.heroSelection;
  const page=SS14_COMPONENTS.pages[heroUrl];
  if(hero?.heroId!=='hero-tlidb-com-cn-licorice-note'||page?.season!=='SS14'||
     page.sourcePageSha256!==hero.sourcePageSha256)return null;
  const trait=code=>p.rows.find(r=>r.group==='hero'&&r.itemId===hero.heroId&&
    r.receipt.sourcePageSha256===hero.sourcePageSha256&&r.receipt.sourceRecordKey==='hero-trait:Licorice_Note:ui_sage'+code+'.webp#1');
  if(!trait('001'))return null;
  const aroma=lines(trait('022'));
  const proc=aroma.match(/\+([\d.]+) % additional Elixir Skill Effect after casting Elixir Skill (\d+) time\(s\). Lasts for ([\d.]+) s/u);
  const shorter=number(aroma,/(-[\d.]+) % additional Elixir Skill Effect Duration/u);
  if(trait('022')&&(!proc||shorter===undefined))p.missing('야심가의 아로마의 장착 단계');
  const salts=lines(trait('011'));
  const prepare=number(salts,/Every ([\d.]+) s, randomly prepares/u);
  const transfer=salts.match(/([\d.]+) % of the Skill Effect Bonus .*prepared Curse Skills, up to \+([\d.]+) %/u);
  const fairy=p.rows.find(r=>r.itemId==='spirits-tlidb-com-cn-elixir-fairies'&&r.receipt.sourceRecordKey?.startsWith('level:'));
  const pet=lines(fairy);
  const recent=pet.match(/([\d.]+) % Elixir Skill Effect for every Elixir Skill cast recently. Stacks up to (\d+) time/u);
  const bonus=number(pet,/\+([\d.]+) % additional damage and Minion Damage while an Elixir Skill is active/u);
  const passive=.5*p.talent(62030500)+2.5*p.talent(62040500);
  const bottles=[];
  for(const index of [1,2]){
    const slot=build.skills.elixirs?.find(x=>x.bottleId===(index===1?'base':'special'));
    if(!slot?.skillId||index===2&&!trait('032'))continue;
    const source=p.skill(index);
    const scorpion=source?.key==='Scorpion_Stinger_Distillate'&&slot.skillId==='scorpion-stinger-distillate';
    const butterfly=source?.key==='Prism_Butterfly_Distillate'&&slot.skillId==='iridescent-butterfly-distillate';
    if(!scorpion&&!butterfly){p.missing('다른 종류의 영약 효과');continue;}
    const value=number(source.text,scorpion?/([\d.]+) % Attack and Cast Speed/u:/([\d.]+) % Elemental Resistance Penetration for Spell Skills/u);
    const duration=number(source.text,/Lasts for ([\d.]+) s/u);
    const cost=number(source.text,/At ([\d.]+) Charging Progress, gains 1 Charge/u);
    if(!value||!duration||!cost){p.missing('해당 레벨 영약의 충전·효과 수치');continue;}
    const hyper=p.support(index,'Hyper_Metabolism'),buildup=p.support(index,'Medicinal_Buildup');
    const perSecond=number(hyper?.text,/gains ([\d.]+) Charging Progress every second/u);
    const refund=number(buildup?.text,/gains ([\d.]+) % of the skill's Charging Progress/u);
    if(hyper&&perSecond===undefined||buildup&&refund===undefined)p.missing('영약 충전 보조 레벨');
    const charge=passive+(perSecond??0);
    const period=charge>0?cost*(1-(refund??0)/100)/charge:null;
    const automatic=!!p.support(index,'Activation_Medium_Life');
    bottles.push({index,level:source.level,kind:scorpion?'cast':'penetration',value,charge,refund,period,automatic,
      duration:duration*pct(shorter??0),infiltration:butterfly&&source.text.includes('Inflicts all Infiltration Effects')});
  }
  if(!bottles.length)return null;
  if(!bottles.every(z=>z.period>0&&z.automatic))p.missing('영약의 수동 사용 시점 또는 추가 충전 수단');
  if(build.skills.elixirs.some(z=>z.ingredientIds?.length))p.missing('약재의 추가 효과와 충전 조건');
  else if(build.ss14Inputs.logReview)p.missing('로그에 기록되지 않은 약재');
  return {bottles,base:p.sum('elixir_skill_effect','elixir_effect'),tailored:!!p.talent(62001400),
    extraDamage:12*p.talent(62050400),moreDamage:bonus,
    recent:recent&&{per:+recent[1],limit:+recent[2]},prepare,
    transfer:transfer&&{fraction:+transfer[1]/100,limit:+transfer[2]},
    aroma:proc&&{effect:+proc[1],casts:+proc[2],duration:+proc[3]},durationBonus:shorter};
}

// Integrate the union of effect windows, not the product of independent
// uptimes. Charge-neutral cadence starts with one use of each bottle. No kill
// charges, hidden ingredients or unobserved HP trigger are credited as facts.
export function licoriceWindows(profile,seconds=60,repeat){
  const bottles=profile?.bottles??[];
  if((!bottles.length&&!repeat)||!bottles.every(z=>Number.isFinite(z.period)&&z.period>=.05&&z.automatic&&z.duration>0)
     ||!Number.isFinite(seconds)||seconds<=0||seconds>300)return null;
  if(repeat&&(!Number.isFinite(repeat.cycle)||repeat.cycle<.05||!Number.isFinite(repeat.duration)||repeat.duration<=0))return null;
  const changes=new Set([0,seconds]),uses=[],end=t=>{if(t>0&&t<seconds)changes.add(t);};
  const fire=SS14_EXTENSION_NATIVE.infiltration.fire;
  for(const z of bottles)for(let i=0;i*z.period<seconds;i++){
    const t=i*z.period;
    uses.push({t,finish:t+z.duration,bottle:z});
    end(t);end(t+z.duration);end(t+4);
  }
  uses.sort((a,b)=>a.t-b.t);
  // A hit while Butterfly is active can refresh the target's ten-second
  // debuff once per second. It does not end with the caster's elixir.
  const refresh=[];
  for(const {t,finish,bottle} of uses){
    if(!bottle.infiltration)continue;
    const first=Math.max(t,(refresh.at(-1)??-1)+1);
    for(let at=first;at<Math.min(finish,seconds)-1e-8;at++){
      refresh.push(at);end(at);end(at+fire.duration);
    }
  }
  if(profile?.aroma)uses.forEach(({t},i)=>{
    if((i+1)%profile.aroma.casts===0)end(t+profile.aroma.duration);
  });
  if(repeat)for(let i=0;i*repeat.cycle<seconds;i++){
    const at=i*repeat.cycle;
    end(at);end(at+repeat.duration);end(at+2);
  }
  const boundaries=[...changes].sort((a,b)=>a-b);
  const phases=new Map(),until=new Map();
  let next=0,old=0,procEnd=0,hit=0;
  for(let i=1;i<boundaries.length;i++){
    const start=boundaries[i-1],stop=boundaries[i],t=(start+stop)/2;
    if(stop-start<1e-8)continue;
    while(next<uses.length&&uses[next].t<=t){
      const use=uses[next++];
      until.set(use.bottle,use.finish);
      if(profile?.aroma&&next%profile.aroma.casts===0)procEnd=use.t+profile.aroma.duration;
    }
    while(old<next&&t>=uses[old].t+4)old++;
    while(hit<refresh.length&&refresh[hit]<=t)hit++;
    const infiltrated=hit>0&&t<refresh[hit-1]+fire.duration;
    const active=bottles.filter(b=>t<until.get(b));
    const recent=profile?.recent?Math.min(profile.recent.limit,next-old):0;
    const aroma=t<procEnd;
    const age=repeat?t%repeat.cycle:0;
    const curse=repeat&&age<repeat.duration?(age>=2||t>=2&&repeat.duration>=repeat.cycle?2:1):0;
    const key=[active.map(x=>x.index).join(','),recent,aroma,infiltrated,curse].join('/');
    const phase=phases.get(key)??{active,recent,aroma,infiltrated,curse,seconds:0};
    phase.seconds+=stop-start;
    phases.set(key,phase);
  }
  return [...phases.values()];
}

export function bottleBonuses(profile,phase,weakness){
  const {active=[],recent=0,aroma=false}=phase??{};
  const scale=profile?pct(profile.base+(profile.recent?.per??0)*recent)
    *(profile.tailored&&active.length<=2?1.6:1)*(aroma?pct(profile.aroma.effect):1):1;
  const value=kind=>Math.max(0,...active.filter(b=>b.kind===kind).map(b=>b.value*scale));
  const infiltration=(phase?.infiltrated??active.some(b=>b.infiltration))?SS14_EXTENSION_NATIVE.infiltration.fire.moreTaken*pct(weakness):0;
  return {scale,cast:value('cast'),penetration:value('penetration'),infiltration,
    damage:active.length?profile.extraDamage:0,more:active.length?profile.moreDamage??0:0,
    curse:active.some(b=>b.index===1)&&profile.transfer?
      Math.min(profile.transfer.limit,100*(scale-1)*profile.transfer.fraction):0};
}
