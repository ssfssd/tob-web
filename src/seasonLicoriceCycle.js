import {SS14_EXTENSION_NATIVE} from './data/ss14ExtensionNative.generated.js';
import {SS14_COMPONENTS} from './data/ss14Components.generated.js';
import {validActivation} from './seasonActivationMedium.js';

const pct=n=>1+n/100;
const number=(s,re)=>{const m=s?.match(re);return m?Number(m[1]):undefined;};
const lines=row=>(row?.blockers??[]).map(b=>b.sourceText).filter(Boolean).join('\n');
const heroUrl='https://tlidb.com/en/Licorice_Note';

function bottleIngredients(p,slot,index){
  const rows=[];
  for(const id of slot.ingredientIds??[]){
    const matched=p.ingredients.filter(r=>r.itemId===id&&r.path==='skills.elixirs.'+(index-1)+'.ingredients.'+id);
    if(matched.length!==1||rows.some(r=>r.id===id)){p.missing('약재의 특성과 단계');continue;}
    const [row]=matched,text=row.ingredientText;
    const item={id,name:row.name,tier:row.ingredientTraitState.tier};
    const crit=number(text,/\+([\d.]+) % additional damage when you or your Minions land a Critical Strike$/u);
    const husk=text.match(/gains (\d+) Charging Progress on Critical Strike\. Interval: ([\d.]+) s/u);
    const dragon=number(text,/\+ ([\d.]+) % additional damage for you and your Minions \(not affected by the effects of Elixir Skills\)$/u);
    const spore=text.match(/\+([\d.]+) % additional damage taken by enemies within 15m when casting this skill\. Stacks up to (\d+) times\. Lasts for ([\d.]+)s/u);
    if(id==='sharp-leaf-grass'&&crit)item.critical=crit;
    else if(id==='thunder-dragon-scale'&&dragon)item.more=dragon;
    else if(id==='diffuse-spores'&&spore)item.spore={value:+spore[1],limit:+spore[2],duration:+spore[3]};
    else if(row.charging)item.measured=row.charging.perSecond;
    else if(id==='pod-shell'&&husk&&+husk[2]>0)item.husk={value:+husk[1],interval:+husk[2]};
    else if(id==='thunder-dragon-scale'&&item.tier===1
      ||['ghost-pistil','tenacious-moss','chameleon-vine','gargoyle-horn','double-thorn-flower'].includes(id))
      item.nonHit=true;
    else p.missing(row.name+' 발동 조건 또는 추가 수치');
    rows.push(item);
  }
  return rows;
}

// At a constant hit cadence the next eligible hit occurs ceil(interval * rate)
// beats after the last proc. Further misses follow a geometric distribution.
export function criticalRecharge(rate,chance,interval){
  if(!(rate>0&&chance>0&&chance<=1&&interval>0))return 0;
  const beats=Math.max(1,Math.ceil(rate*interval-1e-9));
  return Math.min(1/interval,rate/(beats-1+1/chance));
}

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
  if(trait('011')&&(!prepare||!transfer))p.missing('스멜링 솔트의 장착 단계와 저주 효과');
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
    const ingredients=bottleIngredients(p,slot,index);
    const charge=passive+(perSecond??0)+ingredients.reduce((v,r)=>v+(r.measured??0),0);
    const netCost=cost*(1-(refund??0)/100);
    const period=charge>0?Math.max(.5,netCost/charge):null;
    const automatic=!!p.support(index,'Activation_Medium_Life');
    const binding=build.ss14Inputs.supports?.[index+':0'];
    const activation=automatic&&validActivation(binding)?binding?.activation:null;
    const extraDuration=activation?.kind==='duration'?activation.value:0;
    if(automatic&&!activation)p.missing('발동 매개체의 HP 조건과 지속 시간 또는 쿨타임 옵션');
    bottles.push({index,level:source.level,kind:scorpion?'cast':'penetration',value,charge,netCost,ingredients,refund,period,automatic,
      threshold:activation?.threshold,extraDuration,duration:duration*pct(shorter??0)*pct(extraDuration),
      infiltration:butterfly&&source.text.includes('Inflicts all Infiltration Effects')});
  }
  if(!bottles.length)return null;
  if(!bottles.every(z=>z.period>0&&z.automatic))p.missing('영약의 수동 사용 시점 또는 추가 충전 수단');
  if(build.ss14Inputs.logReview&&bottles.some(b=>!b.ingredients.length))p.missing('장착 여부를 확인하지 못한 약재');
  return {bottles,base:p.sum('elixir_skill_effect','elixir_effect'),tailored:!!p.talent(62001400),
    extraDamage:12*p.talent(62050400),moreDamage:bonus,
    recent:recent&&{per:+recent[1],limit:+recent[2]},prepare,
    transfer:transfer&&{fraction:+transfer[1]/100,limit:+transfer[2]},
    aroma:proc&&{effect:+proc[1],casts:+proc[2],duration:+proc[3]},durationBonus:shorter};
}

// Integrate the union of effect windows, not the product of independent
// uptimes. Charge-neutral cadence starts with one use of each bottle. No kill
// charges, hidden ingredients or unobserved HP trigger are credited as facts.
export function licoriceWindows(profile,seconds=60,repeat,events){
  const bottles=profile?.bottles??[];
  if((!bottles.length&&!repeat)||!bottles.every(z=>z.duration>0&&(events?.bottles?.[z.index]
      ||Number.isFinite(z.period)&&z.period>=.05&&z.automatic))
     ||!Number.isFinite(seconds)||seconds<=0||seconds>300)return null;
  if(repeat&&(!Number.isFinite(repeat.cycle)||repeat.cycle<.05||!Number.isFinite(repeat.duration)||repeat.duration<=0))return null;
  const earliest=events?.warmup===true?-30:0;
  const changes=new Set([0,seconds]),uses=[],end=t=>{if(t>=earliest&&t<seconds)changes.add(t);};
  const fire=SS14_EXTENSION_NATIVE.infiltration.fire;
  const times=(observed,period)=>observed??Array.from({length:Math.ceil(seconds/period)},(_,n)=>n*period);
  const valid=arr=>Array.isArray(arr)&&arr.length<=6000&&arr.every((t,i)=>Number.isFinite(t)&&t>=earliest&&t<seconds&&(!i||t>arr[i-1]));
  for(const z of bottles){
    const casts=times(events?.bottles?.[z.index],z.period);
    if(!valid(casts))return null;
    const spore=z.ingredients?.find(i=>i.spore)?.spore;
    for(const t of casts){
      uses.push({t,finish:t+z.duration,bottle:z,spore});
      end(t);end(t+z.duration);end(t+4);
      if(spore)end(t+spore.duration);
    }
  }
  uses.sort((a,b)=>a.t-b.t);
  // A hit while Butterfly is active can refresh the target's ten-second
  // debuff once per second. It does not end with the caster's elixir.
  const refresh=[];
  const mark=at=>{refresh.push(at);end(at);end(at+fire.duration);};
  if(events?.hits!==undefined){
    if(!Array.isArray(events.hits)||events.hits.length>seconds*30||events.hits.some((t,i)=>
      !Number.isFinite(t)||t<0||t>=seconds||i>0&&t<=events.hits[i-1]))return null;
    let cursor=0,activeUntil=0;
    for(const at of events.hits){
      while(cursor<uses.length&&uses[cursor].t<=at){
        const use=uses[cursor++];
        if(use.bottle.infiltration)activeUntil=Math.max(activeUntil,use.finish);
      }
      // The hit that inflicted the debuff does not benefit from it.
      if(at<activeUntil&&at+1e-7>=(refresh.at(-1)??-1)+1)mark(at+1e-7);
    }
  }else{
    for(const {t,finish,bottle} of uses){
      if(!bottle.infiltration)continue;
      const first=Math.max(t,(refresh.at(-1)??-1)+1);
      for(let at=first;at<Math.min(finish,seconds)-1e-8;at++)mark(at);
    }
  }
  if(profile?.aroma)uses.forEach(({t},i)=>{
    if((i+1)%profile.aroma.casts===0)end(t+profile.aroma.duration);
  });
  const casts=repeat?times(events?.curses,repeat.cycle):[];
  if(!valid(casts))return null;
  for(const at of casts){
    end(at);end(at+repeat.duration);end(at+2);
  }
  const boundaries=[...changes].sort((a,b)=>a-b);
  const phases=new Map(),until=new Map();
  let next=0,old=0,procEnd=-Infinity,hit=0,cast=0,curseEnd=-Infinity,deepStart=0,transfer=0;
  let spores=[];
  for(let i=1;i<boundaries.length;i++){
    const start=boundaries[i-1],stop=boundaries[i],t=(start+stop)/2;
    if(stop-start<1e-8)continue;
    let sporeProc;
    while(next<uses.length&&uses[next].t<=t){
      const use=uses[next++];
      until.set(use.bottle,use.finish);
      if(profile?.aroma&&next%profile.aroma.casts===0)procEnd=use.t+profile.aroma.duration;
      if(use.spore)sporeProc=use;
    }
    while(old<next&&t>=uses[old].t+4)old++;
    while(hit<refresh.length&&refresh[hit]<=t)hit++;
    const infiltrated=hit>0&&t<refresh[hit-1]+fire.duration;
    const active=bottles.filter(b=>t<until.get(b));
    const recent=profile?.recent?Math.min(profile.recent.limit,next-old):0;
    const aroma=t<procEnd;
    if(sporeProc){
      const {spore,t:at}=sporeProc;
      const {scale}=bottleBonuses(profile,{active,recent,aroma},0);
      spores.push({until:at+spore.duration,value:spore.value*scale});
      spores=spores.slice(-spore.limit);
    }
    const spore=spores.reduce((n,s)=>n+(t<s.until?s.value:0),0);
    while(cast<casts.length&&casts[cast]<=t){
      const at=casts[cast++];
      if(repeat.prepared&&!active.some(b=>b.index===1))continue;
      if(at>=curseEnd-1e-8)deepStart=at+2;
      curseEnd=at+repeat.duration;
      // The bonus belongs to the prepared cast, even after the elixir expires.
      transfer=repeat.prepared?bottleBonuses(profile,{active,recent,aroma},0).curse:0;
    }
    if(start<0)continue;
    const curse=t<curseEnd?(t>=deepStart?2:1):0;
    const current={active,recent,aroma,infiltrated,curse,transfer:curse?transfer:0,spore};
    if(events?.ordered){
      phases.set(start,{...current,start,seconds:stop-start});
      continue;
    }
    const key=[active.map(x=>x.index).join(','),recent,aroma,infiltrated,curse,current.transfer,spore].join('/');
    const phase=phases.get(key)??{...current,seconds:0};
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
  const ingredients=active.flatMap(b=>b.ingredients??[]);
  const critical=ingredients.reduce((v,r)=>v*pct((r.critical??0)*scale),1);
  const extra=ingredients.reduce((v,r)=>v*pct(r.more??0),1);
  return {scale,cast:value('cast'),penetration:value('penetration'),infiltration,
    critical,extra,spore:phase?.spore??0,
    damage:active.length?profile.extraDamage:0,more:active.length?profile.moreDamage??0:0,
    curse:active.some(b=>b.index===1)&&profile.transfer?
      Math.min(profile.transfer.limit,100*(scale-1)*profile.transfer.fraction):0};
}
