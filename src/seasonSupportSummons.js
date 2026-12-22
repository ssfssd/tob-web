import {cardHelp} from './seasonLinkedHelp.js';
import {supportRateIssue,UNVERIFIED_SUPPORT} from './seasonCalculationIssues.js';

// The summoning skill, basic attack, empowered buff and special attack are
// distinct SS14 records. Only the latter uses its own hit coefficient.
const attackSources={
  Towering_Mountains:{stone:2465,row:932,coefficient:569,cooldown:8},
  Blazing_Incineration:{stone:1894,row:683,coefficient:278},
};
function source(slug){
  return {season:'SS14',sourceUrl:'https://tlidb.com/en/'+slug,sourceRecordKey:slug,...attackSources[slug]};
}

export function linkedSummonActions({profile,b,links,base,skills,blockers,receipts,report,build,effects,criticalDamage,criticalRating}){
  if(!b)return;
  const get=kind=>links.find(m=>m.kind===kind)?.value;
  const units=b.minionCount*b.minionUptime/100;
  const add=(slug,card,rate,multiplier,detail={})=>{
    receipts.push(card);
    const coefficient=card.coefficient;
    skills.push({slug,coefficient,rate,multiplier,...detail,dps:base*coefficient/100*units*rate*multiplier});
  };
  const owner=profile.card.sourceRecordKey;
  const guard=get('guard-destruct');
  if(guard&&owner==='Summon_Machine_Guard'){
    const protocol=cardHelp(639);
    // Replacing the defeated guard is mandatory for a sustained rate.
    if(guard*protocol.delay>1||!(b.summonCastRate>=guard*units-1e-8&&b.useShare>0))
      blockers.push('자폭으로 사라지는 머신 가드만큼 다시 소환할 횟수를 입력하세요.');
    if(get('destruct-rate')>0)blockers.push(UNVERIFIED_SUPPORT+'같은 소환체의 자폭을 두 번 집계할 수 없습니다.');
    add('Self-Destruct_Protocol',protocol,guard,1+get('guard-center')/100);
  }
  if(owner==='Summon_Frost_Magus'&&get('frost-explosions')>0){
    const skill=skills.find(s=>s.slug==='Permafrost_Cast');
    if(!skill||!(b.minionEnhancedRate>0))blockers.push('추가 폭발을 적용할 강화 스킬 시전 횟수를 입력하세요.');
    else{
      // Each additional explosion reuses 693, without a projectile volley.
      skill.contacts=1+get('frost-explosions');
      skill.dps*=skill.contacts;
    }
  }
  if(owner==='Summon_Rock_Magus'){
    if(get('gold-rush')!==undefined)receipts.push(source('Gold_Rush'));
    const hero=report.componentProjection.rows.filter(r=>r.group==='hero'&&!r.blockers.length).flatMap(r=>r.mechanics??[]);
    const bloom=hero.find(m=>m.kind==='iris-bloom');
    const feed=hero.find(m=>m.kind==='iris-nourishment');
    const rate=get('rock-ultimate');
    if((feed||rate)&&(!bloom||!feed||build.hero?.branchId!=='hero-tlidb-com-cn-growing-breeze'))
      blockers.push('궁극기는 성장의 미풍의 비가 된 미풍 특성과 해당 단계의 추억이 필요합니다.');
    if(rate&&bloom&&feed){
      const n=get('rock-ultimate-feed');
      const card=source('Towering_Mountains');
      const recovery=(1+get('rock-ultimate-recovery')/100)*(1+bloom.value*n/100);
      const limit=recovery/card.cooldown;
      if(rate>limit+1e-8)blockers.push(supportRateIssue('ultimate',limit));
      // Even at the maximum possible Nourishment, an older 6s stack
      // must have expired. Do not count unproven cooldown resets.
      const fastest=(1+get('rock-ultimate-recovery')/100)*(1+bloom.value*10/100)/card.cooldown;
      if(get('rock-ultimate-stacks')>Math.ceil(6*fastest))
        blockers.push('최근 6초 동안 유지할 수 있는 궁극기 중첩 수를 초과했습니다.');
      if(effects.some(e=>/empower.*effect|minion.*cooldown_recovery/u.test(e.stat)&&e.value))
        blockers.push(UNVERIFIED_SUPPORT+'양분의 자극 효과 전환 또는 외부 궁극기 재사용 보정 미확인');
      const multiplier=(1+get('rock-ultimate-more')/100)*(1+get('rock-ultimate-targets')*.05)
        *(1+get('rock-ultimate-speed')*.002)*(1+feed.value*n/100);
      add('Towering_Mountains',card,rate,multiplier,{nourishment:n,cooldown:1/limit});
    }
  }
  if(owner!=='Summon_Fire_Magus')return;
  const rate=get('fire-enhanced-rate');
  if(rate){
    if(b.growth<200)blockers.push('화염 마령 강화 스킬은 성장치 200 이상을 입력하세요.');
    const contacts=get('fire-enhanced-hits');
    const multiplier=contacts*(get('fire-enhanced-recent')?1.1:1)*(b.growth>=300?1.3:1);
    add('Blazing_Incineration',source('Blazing_Incineration'),rate,multiplier,{contacts});
  }
  const successes=get('fire-reap-rate');
  if(successes){
    if(Math.abs(get('fire-reap-critical')-criticalDamage)>1e-8||!(criticalRating>0))
      blockers.push('마령의 크리티컬 대미지와 크리티컬 수치를 확인하세요.');
    const limit=units*(b.minionBasicRate+(rate?rate*get('fire-enhanced-hits'):0))*b.hitChance/100;
    if(successes>limit+1e-8)blockers.push(supportRateIssue('harvest',limit));
    return {rate:successes,seconds:get('fire-reap-duration')};
  }
}

// Use damage already resolved against this target. The observed successful
// rate includes crit chance, uptime and the reaping interval. No new crit,
// resistance, minion damage or prospective uptime multiplier is applied.
export function applyMagusHarvest(rows,combat,timed) {
  const harvesters=rows.filter(row=>row.harvest&&row.supported);
  for(const row of harvesters){
    const activeStatuses=r=>(r.statuses??(r.statusDamage?[r.statusDamage]:[])).filter(s=>s.dps>0);
    const sources=rows.filter(r=>r.supported&&(r.values?.dotDps>0||activeStatuses(r).length||r.values?.permafrostDps>0));
    const src=sources[0];
    const statuses=src?activeStatuses(src):[];
    let active,type;
    if(sources.length===1&&src.dotBreakdown?.uptime===100&&!statuses.length&&!src.values?.permafrostDps){
      const parts=Object.keys(src.damageByType??{}).filter(t=>src.damageByType[t]>0);
      if(parts.length===1){active=src.dotBreakdown.active;type=parts[0];}
    }else if(sources.length===1&&statuses.length===1&&statuses[0].count===1&&!src.dotBreakdown&&!src.values?.permafrostDps){
      active=statuses[0].active;type=statuses[0].type;
    }
    if(!src)row.blockers.push('화염 마령이 수확할 지속 대미지 스킬을 선택하세요.');
    else if(!active||!type||combat||timed||harvesters.length>1||rows.some(r=>r.values?.reapingDps>0))
      row.blockers.push(UNVERIFIED_SUPPORT+'여러 수확 또는 지속 대미지의 시각과 중첩 순서 미확인');
    if(row.blockers.length){
      row.supported=false;
      row.values.dps=row.values.minionDps=row.values.minionHitDps=null;
      delete row.minionDamageByType;
      continue;
    }
    const amount=active*row.harvest.seconds*row.harvest.rate;
    row.harvest.sourceRow=src.rowIndex;
    row.values.dps+=amount;
    row.values.reapingDps=amount;
    row.minionDamageByType[type]=(row.minionDamageByType[type]??0)+amount;
  }
}
