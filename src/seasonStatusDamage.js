import {SEASON_SKILL_AILMENT_TAGS,netherMore,netherSum} from './seasonNetherRemaining.js';
import {isSeasonTargetDamageTaken} from './seasonGearEffects.js';
import {cardHelp} from './seasonLinkedHelp.js';

// Inputs describe the selected target after application, expiration and stack
// limits. A measured stack average is not multiplied by proc chance again.
export function statusDamage({key,b,links,combat,timed,effects,supports,tags,attribute,focuses=[],levelBonus=1,
  localTaken,afflictionMultiplier,affliction,resistanceBreakdown,reasons,hitChance,rate,profane}){
  const get=kind=>links.find(m=>m.kind===kind)?.value;
  const wilt=key==='Wilt_Spike'||key==='Corrosion_Focus'||key==='Corrosive_Shot'||get('ailment-wilt')!==undefined;
  const burning=key==='Burning_Shot';
  const melting=key==='Flame_Focus'&&get('melting-cost')!==undefined;
  const ignite=melting||burning||get('ailment-ignite')!==undefined;
  if(!(wilt||ignite))return null;
  if(combat||timed)reasons.push('시간별 상태 이상 발동과 평균 중첩을 동시에 적용할 수 없습니다.');
  const type=wilt?'erosion':'fire';
  let base=get('ailment-'+(wilt?'wilt':'ignite'));
  let count=get('status-count');
  const ailment=cardHelp(wilt?709:710);
  const buff=profane&&wilt?cardHelp(10000109):null;
  let bonus=1+(buff?.erosion??0)/100,seconds=ailment.seconds*(1+(buff?.duration??0)/100),extra=0;
  if(key==='Wilt_Spike'){
    base=5;count=b.wiltStacks;
    if(!get('wilt-replace'))bonus*=1.03**b.wiltBuff;
    extra=b.wiltBuff*(get('wilt-extra')??0);
  }else if(key==='Corrosion_Focus'){
    base=0;count=b.wiltStacks;
    if(get('orb-more'))bonus*=1+get('orb-more')/100;
  }else if(key==='Corrosive_Shot'){
    base=b.corrosionWiltBase;count=b.wiltStacks;
    bonus*=1.3*(b.corrosionOnTerra?1+.26*b.terraCharges:1)*(b.corrosionSplit?.5:1);
    extra=get('corrosion-extra-wilt')??0;
    const added=get('corrosion-observed-wilt');
    if(added!==undefined){
      if(count+added>ailment.limit||added>count*get('corrosion-limit-wilt'))
        reasons.push('실측 추가 몰락이 영역 수와 기본 중첩으로 가능한 범위 또는 최대 중첩을 초과했습니다.');
      count+=added;
    }
  }else if(melting){
    base=0;
    count=b.flameIgnited/100;
  }else if(burning){
    base=b.burnBase;
    seconds*=1+(get('burn-duration')??0)/100;
    bonus*=1.3*(1+(get('burn-taken')??0)/100);
    count=b.burnMode?seconds*b.burnObserved:b.burnObserved/100;
    if(count>1+1e-8)reasons.push('겹치지 않는 점화 횟수와 지속 시간을 확인하세요.');
    if(get('burn-trail')&&b.burnMode&&b.burnObserved>1/get('burn-trail'))reasons.push('화염 경로 부여 간격을 확인하세요.');
  }
  if(extra){
    if(extra>100||count*(1+extra/100)>ailment.limit)reasons.push('추가 몰락의 상한을 넘는 중첩 교체 순서는 미지원입니다.');
    count*=1+extra/100;
  }
  // Shotgun also affects ailments. A measured overall stack count cannot
  // determine how many were applied by an attenuated projectile.
  const falloff=key==='Chromatic_Shot'&&b.overlappingShots>1?80:
    key==='Hammer_of_Ash'&&b.hammerHits+b.hammerShots+b.hammerExplosions>1?70:
    key==='Corrosion_Focus'&&b.orbContacts>1?get('orb-falloff'):
    key==='Wilt_Spike'&&(b.wiltShadows>1||get('wilt-extra-shadows')>1)?cardHelp(136).falloff:0;
  if(count>0&&falloff){
    if(!(Number.isFinite(b.laterStatusShare)&&b.laterStatusShare>=0&&b.laterStatusShare<=100))
      reasons.push('같은 발사의 후속타에서 생긴 상태 이상 비율을 선택하세요.');
    else bonus*=1-falloff*b.laterStatusShare/10000;
  }
  bonus*=1+(get('ignite-extra-more')??0)/100;
  const eligible=new Set(['damage',type+'_damage','damage_over_time','ailment_damage']);
  if(ignite)eligible.add('elemental_damage');
  for(const [stat,tag] of Object.entries(SEASON_SKILL_AILMENT_TAGS))if(tags.includes(tag))eligible.add(stat);
  const mods=[...effects.filter(e=>eligible.has(e.stat)),...supports.filter(e=>
    ['supported-skill-damage','supported-skill-'+type+'-damage','supported-skill-damage-over-time',
      'supported-skill-ailment-damage',...(ignite?['supported-skill-elemental-damage']:[])].includes(e.stat))];
  let inc=0;
  for(const e of mods){
    if(e.operation==='more')bonus*=1+e.value/100;
    else if(e.operation==='add_percent'||e.operation==='add'&&e.unit==='percent')inc+=e.value;
    else if(count)reasons.push('상태 이상 대미지 보정 방식 미확인');
  }
  base+=focuses.filter(m=>m.ailment===(wilt?'wilt':'ignite')).reduce((sum,m)=>sum+m.value,0);
  base+=(netherSum(effects,'base_ailment_damage_min')+netherSum(effects,'base_ailment_damage_max'))/2;
  if(count>0&&(!(base>0)||!(rate>0&&hitChance>0)&&!get('burn-trail')))
    reasons.push((wilt?'몰락을':'점화를')+' 유지할 기본 대미지와 실제 공격을 확인하세요.');
  if(count>0&&!Number.isFinite(affliction))reasons.push('상태 이상 적용 중 대상 심화 수치를 입력하세요.');
  const resistance=resistanceBreakdown(type);
  const taken=effects.filter(e=>isSeasonTargetDamageTaken(e.stat,type)).reduce((n,e)=>n*(1+e.value/100),1);
  const active=base*(1+inc/100)*bonus*attribute*levelBonus*afflictionMultiplier*(1+localTaken/100)
    *netherMore(effects,'enemy_dot_damage_taken')*netherMore(effects,'enemy_all_damage_taken')*taken
    *(resistance?1-resistance.effective/100:1);
  const dps=count===0?0:active*count;
  let explosion=0;
  if(burning&&b.burnExplosions>0){
    if(get('burn-no-explosion'))reasons.push('경로 점화 보조가 폭발을 제거합니다.');
    if(b.burnExplosions>Math.min(.2,rate*hitChance/100)+1e-8)reasons.push('폭발 횟수가 대상별 5초 재사용 간격 또는 적중 횟수를 초과합니다.');
    if(b.burnOtherIgnite>0&&count>0)reasons.push('서로 다른 점화가 겹칠 때 유지되는 점화를 하나만 선택하세요.');
    if(!(b.burnOtherIgnite>0||count>0))reasons.push('폭발 직전 대상의 점화가 필요합니다.');
    explosion=(b.burnOtherIgnite||active)*b.burnExplosions*(1+(get('burn-explosion')??0)/100);
  }
  return {type,kind:wilt?'wilt':'ignite',base,count,seconds,active,dps,explosion};
}

export function settledDamage({key,b,links,erosionHits,rate,finisherRate,combat,timed,reasons,profane}){
  const get=kind=>links.find(m=>m.kind===kind)?.value;
  const count=key==='Wilt_Spike'?b.settledPerHit:get('deterioration-count');
  if(count===undefined)return null;
  const source=cardHelp(764);
  if(links.some(m=>m.kind==='deterioration-count'&&m.value!==count))
    reasons.push('악화 부여 수가 서로 다릅니다.');
  const applied=count+(get('deterioration-extra')??0);
  const duration=source.seconds*(1+(get('deterioration-time')??0)/100)*(profane?1+cardHelp(10000109).duration/100:1);
  const more=links.filter(m=>m.kind==='deterioration-more').reduce((n,m)=>n*(1+m.value/100),
    1+(get('wilt-replace')??0)*(b.wiltBuff??0)/100);
  if(applied&&(!erosionHits||combat||timed))reasons.push('악화를 정산할 부식 적중과 독립적인 적용 구간을 확인하세요.');
  const other=get('other-deterioration-count')??0;
  if(other&&(!(finisherRate>0)||combat||timed))
    reasons.push('다른 출처의 미정산 악화는 독립적인 콤보 피니시 구간에서만 지원합니다.');
  if(applied*duration*rate+other>source.limit||applied+other>source.limit)reasons.push('악화 99중첩을 넘는 정산 순서는 미지원입니다.');
  // Only still-unsettled stacks can be consumed. Never apply this support's
  // or this skill's bonus to another source, or settle per starter hit.
  const outside=other?other*get('other-deterioration-base')*finisherRate*source.ratio/100:0;
  return {count:applied,duration,more,...(other&&{other,finisherRate,outside}),
    dps:(erosionHits??0)*source.ratio/100*more*applied+outside};
}
