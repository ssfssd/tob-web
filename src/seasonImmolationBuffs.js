const pct=n=>1+n/100;
function values(p,source,pattern,reason){
  if(!source)return;
  const match=source.text?.match(pattern);
  if(!match){p.missing(reason);return;}
  return match.slice(1).map(Number);
}

export function linkedImmolation(p){
  const read=(key,re)=>values(p,p.support(0,key),re,'주 스킬 보조의 해당 레벨 효과');
  const cooldown=read('Cooldown_Reduction',/([\d.]+) % Cooldown Recovery Speed for the supported skill/u);
  const fire=read('Fire_Explosion',/([\d.]+) % additional Fire Damage for the supported skill\n\+?([\d.]+) Affliction Per Second if the supported skill has dealt damage recently/u);
  const added=read('Added_Cold_Damage',/Adds ([\d.]+) - ([\d.]+) Cold Damage to the supported skill/u);
  const weakness=read('Weakness_Infiltration',/([\d.]+) % additional damage for the supported skill\n\+?([\d.]+) % Infiltration Effect taken/u);
  const critical=read('Critical_Strike_Damage_Increase',/([\d.]+) % additional damage for the supported skill when it lands a Critical Strike/u);
  const links=[cooldown,fire,added,weakness,critical].filter(Boolean).length;
  if(links<p.slots[0].supports.filter(x=>x?.supportId).length)p.missing('다른 주 스킬 보조 효과');
  function embedded(kind,pattern){
    const affix=p.options(kind)[0];
    if(!affix)return;
    const text=p.granted('supports-tlidb-com-cn-'+kind,affix[0]);
    return values(p,{text},pattern,'장비 부여 보조의 해당 레벨 효과');
  }
  const overload=embedded('overload',/([\d.]+) % additional damage for the supported skill for each stack of Focus Blessing\s*, stacking up to (\d+) time/u);
  const cataclysm=embedded('cataclysm',/Affliction grants an additional \+?([\d.]+) % effect to the supported skill/u);
  return {cooldown:cooldown?.[0],fire:fire?.[0],fireLevel:fire&&p.support(0,'Fire_Explosion').level,
    perSecond:fire?.[1],added,weakness:weakness?.[0],
    infiltration:weakness?.[1],critical:critical?.[0],overload,cataclysm:cataclysm?.[0],links};
}

export function immolationBuffs(p,estimates={}){
  const skills=p.slots.slice(1).map((_,i)=>p.skill(i+1)).filter(Boolean);
  const find=key=>skills.find(z=>z.key===key);
  const magi=new Set(skills.filter(z=>z.card.tags.includes('Spirit Magus')).map(z=>z.key));
  const auras=skills.filter(z=>z.card.tags.includes('Aura')).length;
  const read=(slot,key,re)=>values(p,p.support(slot.index,key),re,'부가 스킬의 보조 레벨');
  // The estimate requires the projected SS14 affix as well as its placement.
  // It supplements the three active nodes once, before the shared multiplier.
  const prism=p.rows.find(r=>r.path==='talents.placedPrism')?.effects?.find(e=>
    e.prismModifier==='1214300551'&&e.stat==='spirit_magus_origin_effect'&&e.operation==='add_percent');
  const prismExtra=estimates.prism&&prism?.value===63?prism.value/3*2:0;
  const originIncrease=p.sum('spirit_magus_origin_effect')+p.stat('origin')+prismExtra;
  const originMore=p.options('source').length||p.talent(63001100)?1.3:1;
  const originScale=pct(originIncrease)*originMore;
  function origin(slot){
    const precise=read(slot,'Precise_Superpower',/([\d.]+) % Origin of Spirit Magus effect for the supported skill/u);
    let extra=0;
    for(const key of ['Friend_of_Spirit_Magi','Precise_Friend_of_Spirit_Magi']){
      const friend=read(slot,key,/at least (\d+) type\(s\) of Spirit Magus .*supported skill \+?([\d.]+) % Effect/u);
      if(friend&&magi.size>=friend[0])extra+=friend[1];
    }
    return pct(originIncrease+extra+(precise?.[0]??0))*originMore;
  }
  const thunder=find('Summon_Thunder_Magus');
  const t=values(p,thunder,/Gains Origin of Thunder: \+?([\d.]+) % additional Attack and Cast Speed and \+?([\d.]+) % additional damage to the summoner/u,'천둥의 근원');
  const flame=find('Summon_Fire_Magus');
  const f=values(p,flame,/Gains Origin of Fire, giving the summoner \+?([\d.]+) Attack and Spell Critical Strike Rating/u,'열화의 근원');
  const aura=find('Spell_Amplification');
  const a=values(p,aura,/([\d.]+) % additional Spell Damage/u,'주술 증폭 레벨');
  const auraEffect=a?read(aura,'Aura_Amplification',/([\d.]+) % Aura effect for the supported skill/u):null;
  const concentrated=a?read(aura,'Precise_Concentrated',/([\d.]+) % Aura Effect when the character is affected by no more than (\d+) Auras/u):null;
  const scorch=find('Scorch');
  const candidates=skills.filter(s=>s.card.tags.some(t=>t==='Empower'||t==='Curse'));
  const soleScorch=!!scorch&&candidates.length===1&&candidates[0]===scorch;
  const curse=values(p,scorch,/([\d.]+) % additional Fire Damage taken by Cursed enemies/u,'작열 레벨');
  const deep=curse?read(scorch,'Deepened_Curse',/Enemies take \+?([\d.]+) % additional damage .*at least 2 s/u):null;
  const extend=curse?read(scorch,'Extended_Duration',/([\d.]+) % Duration for the supported skill/u):null;
  const seconds=curse?values(p,scorch,/Lasts ([\d.]+) s/u,'작열 지속 시간'):null;
  const charge=curse&&p.support(scorch.index,'Terrain_of_Malice');
  const speed=p.sum('cooldown_recovery_speed')+p.stat('recovery');
  const cycle=charge?.text?.includes('CD of the supported skill is changed to 8s')?8/pct(speed):null;
  const fireScale=f?origin(flame):null,thunderScale=t?origin(thunder):null;
  return {magi:magi.size,originScale,originIncrease,originMore,prismExtra,fireScale,thunderScale,crit:f&&f[0]*fireScale,
    cast:t&&t[0]*thunderScale,damage:t&&t[1]*thunderScale,
    originFire:f&&p.stat('originFire')*fireScale,
    spell:a&&a[0]*pct((auraEffect?.[0]??0)+(concentrated&&auras<=concentrated[1]?concentrated[0]:0)+p.sum('aura_effect')),
    curse:curse?.[0],deep:deep?.[0],cycle,soleScorch,duration:seconds&&seconds[0]*pct(extend?.[0]??0)};
}
