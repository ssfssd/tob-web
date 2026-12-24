import { CURSE_AREA_SUPPORT, triggerHost } from './seasonMediumTriggers.js';

// A trigger attempt is not a cast. These inputs are successful events in a
// steady interval on one target, before hit chance. No duration / chance roll
// is converted to a successful event count.
const recoveryTriggers={
  Elite:'강적 범위 안', Boss:'보스 범위 안', Resonance:'공명 발동 시',
  Spell_Burst:'매직 버스트 활성화 시', Energy_Shield:'보호막 기준 미만',
  Multistrike:'연속 공격 횟수 최대 도달 시', Perpetual_Motion:'영구 촉발체',
  Root:'이동을 멈출 때', Start:'이동 시작 시', Severe_Injury:'중상 시',
  Demolisher:'파괴 충전 획득 시', Life:'HP 기준 미만 · 회복 중 제외',
  Rejuvenation:'HP 기준 미만 · 회복 중 제외', Resonance_Activation:'직접 사용으로 공명 활성화'
};
const signals={
  Resonance:/Triggers the supported skill when Resonance is activated/u,
  Resonance_Activation:/Activates Resonance when you use the supported skill/u,
  Spell_Burst:/Triggers the supported skill when activating Spell Burst/u,
  Root:/upon stopping moving/u, Start:/upon starting to move/u,
  Multistrike:/upon reaching the max Multistrike Count/u,Demolisher:/upon gaining Demolisher Charge/u,
  Perpetual_Motion:/Always attempts to trigger the supported skill\. Interval:/u,
  Severe_Injury:/when suffering a Severe Injury/u,
  Elite:/when there is an Elite within/u,Boss:/when there is a boss within/u,
  Energy_Shield:/when Energy Shield is lower than/u,
  Life:/when HP is lower than .*Disabled while any Restoration Skill is active/u,
  Rejuvenation:/when HP is lower than .*Disabled while any Restoration Skill is active/u,
};
export function activationFlow({record,detail,build,base,binding,medium,facts,willpower}){
  const {rowIndex,supportIndex}=base;
  const slot=build?.skills?.active?.[rowIndex];
  if(!slot||supportIndex!==0||slot.supports?.[0]?.supportId!==binding?.itemId||rowIndex>=5)return null;
  const host=slot.skillId;
  const key=record.sourceRecordKey.slice('Activation_Medium_'.length);
  const controls=[...medium?.controls??[]],mechanics=[],effects=[];
  const blockers=medium?.missing?[medium.missing]:[];
  const fact=(label,value,unit='')=>facts.push({label,value,unit,sourceText:detail});
  const known=label=>facts.find(x=>x.label===label)?.value;
  const add=(kind,value,extra={})=>mechanics.push({kind,value,...extra,sourceText:detail,sourceUrl:record.sourceUrl});
  const more=(stat,value)=>effects.push({stat,operation:'more',value,unit:'percent',sourceText:detail});
  const read=(n,label,max=1000,integer=false,choices)=>{
    const key='snapshot-'+(2080+n),v=binding.conditions?.[key];
    const valid=Number.isFinite(v)&&v>=0&&v<=max&&(!integer||Number.isInteger(v));
    controls.push({key,label,min:0,max,integer,choices,value:valid?v:'',sourceText:detail});
    if(!valid)blockers.push(label+' 입력 필요');
    return valid?v:null;
  };
  const observed=(label,interval,field=0)=>{
    const v=read(field,label+' · 실제 발동 횟수 / 초',interval>0?1/interval:1000);
    if(v!==null)fact('관측 발동 빈도',v,'회/초');
    return v;
  };
  const issues=reason=>blockers.push(reason);
  const hostType=triggerHost(record,key,host,known('원문 간격'));
  if(hostType&&signals[key].test(detail)&&Number.isInteger(base.tier)&&binding.tier===base.tier){
    const burst=key==='Spell_Burst';
    const curse=hostType==='curse';
    const choices=[[0,'발동 불가'],[1,burst?'일정한 매직 버스트':'0.2초마다 시도']];
    const timedBarrier=curse&&[1,2].includes(build.ss14Inputs?.dps?.firebird?.mode);
    if(burst&&build.ss14Inputs?.bingBurstEvents?.length)
      choices.push([2,timedBarrier?'장벽과 같은 기록 · 시작 시 준비 완료':'발동 기록 · 시작 시 준비 완료']);
    else if(!burst&&timedBarrier)choices.push([2,'장벽과 같은 구간 · 시작 시 즉시 발동']);
    const mode=read(7,'촉발체 발동 조건',choices.length-1,true,choices);
    const alignBarrier=mode===2&&timedBarrier;
    controls.at(-1).assumption='발동 시 대상·자원 충족'+(alignBarrier?' · 폭발 적중 시각별 적용':curse?' · 대미지 균등 분포':'');
    const seconds=mode===2&&!alignBarrier?read(8,'발동 기록 측정 시간 (초)',86400):undefined;
    const area=curse&&slot.supports.some(s=>s?.supportId===CURSE_AREA_SUPPORT);
    const areaPosition=area&&mode>0?read(9,'악의의 영역 · 대상 위치',2,true,
      [[1,'계속 영역 안'],[0,'계속 영역 밖'],[2,'도중에 진입·이탈']]):undefined;
    const recovery=known('추가 쿨타임 회복 속도'),duration=known('추가 지속 시간');
    if(!Number.isFinite(recovery)||!Number.isFinite(duration))return null;
    add('medium-gate',known('원문 간격'),{interval:known('원문 간격'),mode,seconds,burst,alignBarrier,host:hostType,recovery,duration,area,areaPosition});
  }else if(host==='skills-tlidb-com-cn-compound-tonic'&&Object.hasOwn(recoveryTriggers,key)&&signals[key].test(detail)){
    const duration=known('추가 지속 시간');
    if(key!=='Rejuvenation'&&(!Number.isFinite(duration)||!Number.isFinite(known('추가 쿨타임 회복 속도'))))return null;
    if(duration!==undefined)add('tonic-duration-more',duration);
    const event=observed(recoveryTriggers[key],known('시도 간격')??known('원문 간격'));
    if(event!==null)add('observed-tonic',event);
    if(event!==null&&key==='Resonance_Activation')add('resonance-source',event);
  }else if(host==='skills-tlidb-com-cn-summon-machine-guard'&&key==='Minion'
    &&detail.includes('replenishes the Minions of the supported skill to the maximum upon entering the stage')
    &&Number.isFinite(known('소환체 추가 대미지'))){
    // Existing summon counts already include the stage-entry replenishment.
    more('minion-damage',known('소환체 추가 대미지'));
    add('stage-replenishment',1);
  }else if(host==='skills-tlidb-com-cn-thunderlight-bond'&&key==='Sentry'
    &&Number.isFinite(known('보초병 확인 거리'))&&Number.isFinite(known('시도 간격'))){
    const rate=observed('주변에 보초병이 없을 때',known('시도 간격'));
    if(rate!==null)add('sentry-trigger',rate,{deploymentDelta:known('동시 배치 수량 변화')??0});
  }else if(key==='Lock_On'&&Number.isFinite(known('고정 거리'))){
    add('lock-source',known('고정 거리'));
  }else if(key==='Channel'&&Number.isFinite(known('지령 발송 수'))){
    add('instruction-source',known('지령 발송 수'));
  }else if(key==='Critical_Strike'&&Number.isFinite(known('크리티컬 시 지령 수'))&&known('지령 발송 간격')>0){
    const rate=observed('발송 간격을 충족한 크리티컬',known('지령 발송 간격'));
    if(rate!==null){
      const emitted=rate*known('크리티컬 시 지령 수');
      add('instruction-source',emitted);
      fact('발송한 지령',emitted,'회/초');
    }
  }else if(host==='skills-tlidb-com-cn-ring-of-ice'||host==='skills-tlidb-com-cn-overstrike'){
    let bonus=0,interval=known('발동 간격'),manual=known('직접 사용 시 추가 대미지');
    let label,rateField=0;
    if(key==='Preparation'&&host==='skills-tlidb-com-cn-ring-of-ice'&&known('준비 간격')>0){
      // https://tlidb.com/en/Preparation — one use when ready. Ring of Ice
      // has no cooldown. Other hosts must account for the cooldown queue.
      add('prepare-cast',known('준비 간격'));
      fact('스탠바이 발동 빈도',1/known('준비 간격'),'회/초');
    }else if(key==='Preparation'&&host==='skills-tlidb-com-cn-ring-of-ice'&&base.tier===0&&binding.tier===0
      &&record.supportTiers?.some(t=>t.tier===0&&t.text.includes('Cooldown Recovery Speed')&&t.text.includes('Duration')&&!t.text.includes('Prepares'))){
      const rate=observed('T0 촉발체 · 준비 간격 자동 계산 미지원',undefined,6);
      if(rate!==null)add('direct-trigger',rate,{manual:0,bonus:0});
    }else if(key==='Tangle'&&host==='skills-tlidb-com-cn-ring-of-ice'&&interval>0
      &&Number.isFinite(known('추가 대미지'))&&detail.includes('The supported skill is cast as a Spell Tangle')){
      // https://tlidb.com/en/Tangle — the spell interval drives each active
      // Tangle. The creation interval is not the spell's hit interval.
      const count=read(4,'대상에 동시에 부착된 수 (기본 상한 2)',4,true);
      const uptime=read(5,'부착 유지율 (%)',100);
      if(count!==null&&uptime!==null){
        if(!count&&uptime>0)blockers.push('부착 수가 0이면 유지율은 0%여야 합니다.');
        add('tangle-active',count);
        add('tangle-uptime',uptime);
      }
      more('supported-skill-damage',known('추가 대미지'));
    }else if(key==='Still_Attack'&&host==='skills-tlidb-com-cn-overstrike'&&known('대상 거리 상한')===25){
      if(slot.supports.some(s=>s?.supportId==='supports-tlidb-com-cn-willpower'))return null;
      const level=known('의지력 레벨');
      const source=Number.isInteger(level)&&willpower(level);
      const clause=source?.detail?.match(/^While standing still, gains 1 stack of buff when using the supported skill\. Stacks up to (\d+) time\(s\)\nThe buff lasts for another [\d.]+ s after you start moving\n\+?([\d.]+) % additional damage for the supported skill for every stack of buffs while standing still \(multiplies\)$/mu);
      if(!clause)return null;
      const stacks=read(2,'정지 중 유효 의지력 중첩',Number(clause[1]),true);
      if(stacks!==null){
        bonus=((1+Number(clause[2])/100)**stacks-1)*100;
        facts.push({label:'의지력 추가 대미지',value:bonus,unit:'%',sourceText:clause[0],sourceUrl:source.sourceUrl});
      }
      label='정지 중 25m 내 가장 가까운 대상';
    }else if(key==='Burst_Activation'&&host==='skills-tlidb-com-cn-ring-of-ice'&&known('대상 거리 상한')===25){
      label='25m 이내 완충 후 실제 매직 버스트 활성화';
      bonus=known('매직 버스트 적중 대미지');
    }else if(key==='Rhythm'||key==='Instruction'){
      if(manual===undefined)return null;
      bonus=known('다음 발동 대미지 보너스');
      if(interval>0&&known('대상 거리 상한')>0)label='가장 가까운 대상 '+known('대상 거리 상한')+'m 이내';
      else if(base.tier===0&&binding.tier===0&&medium&&manual===-80){
        // Neither T0 row specifies a trigger interval. Never reuse a rate
        // recorded against the bounded T1–T3 intervals or infer one.
        label='T0 촉발체 · 간격 자동 계산 미지원';
        rateField=3;
      }else return null;
    }else if(key==='Track'&&interval){
      label='고정한 대상 한 명 · '+known('대상 거리 상한')+'m 이내';
    }else if(key==='Motionless'&&detail.includes('nearest enemy within 25m while standing still')){
      label='정지 중 25m 내 가장 가까운 대상';
      bonus=known('자동 사용 시 추가 대미지');
    }else if(key==='Root_Attack'&&host==='skills-tlidb-com-cn-overstrike'&&known('시도 간격')>0){
      label='이동을 멈췄을 때 가장 가까운 대상';
      interval=known('시도 간격');
      bonus=known('다음 자동 사용 대미지 보너스');
    }else if(key==='Wind_Rhythm'&&known('기본 쿨타임')>0&&manual!==undefined){
      const speed=read(1,'기본 속도 대비 시전 속도 보너스 (%)',10000);
      if(speed!==null){
        interval=known('기본 쿨타임')/(1+speed*known('시전 속도 보너스 반영 비율')/10000);
        fact('시전 속도 반영 간격',interval,'초');
      }
      label='가장 가까운 대상 '+known('대상 거리 상한')+'m 이내';
    }else return null;
    if(label){
      const rate=observed(label,interval,rateField);
      if(rate!==null&&Number.isFinite(bonus))add('direct-trigger',rate,{bonus,manual,
        burst:key==='Burst_Activation',autoUse:['Motionless','Root_Attack','Still_Attack'].includes(key)});
      else if(!blockers.length)issues('촉발체의 추가 대미지 수치 미지원');
    }
  }else return null;
  return {...base,mechanics,effects,conditionControls:controls,supportFacts:facts,unsupportedReason:undefined,blockers};
}
