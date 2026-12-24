import { SS14_CARDS_EN } from './data/ss14Cards.en.generated.js';
import { SS14_LOG_COMPLETION } from './data/ss14LogCompletion.generated.js';
import { validSeasonGearEffects } from './seasonGearEffects.js';
import { validBingEvents } from './seasonBingRecovery.js';

// Game data 71002/616168704 (periodic attempt) and 71010/255409424
// (Spell Burst activation event 1000076). Neither is a successful cast clock.
const sources={
  Perpetual_Motion:['4db32113e2b8458d885d76eb15b2b49eb69c4d17b9ebd1fcc26f0c3abdde8a05',.2],
  Spell_Burst:['dd8cde5cc8e94dfb063d1e445e52a977a1b85aacac141065174f3022439bee04',.1],
};
// These SS14 cards show 8 s. Their installed skill stones each bind
// [normal, normal, following area]. SkillMode starts at 0. Terrain of
// Malice (135380 → 232) explicitly switches to mode 2 and sets 8 s.
// 2320 used by these two activation media does not change SkillMode.
const curses={
  Timid:'9ba065239049da965305de6c4dd94df82411992c544fae3be6d7fc18462038d1',
  Electrocute:'a895f7f891102241a309e80cb61d9c06bc61f9978e34c7a11d8b3708251693e4',
  Vulnerability:'d7e710e269d7309649402372ec138df76e1d065d88d249a1fb4c453f2e342ee0',
  Scorch:'43e77a71222b21e9b8b4d397281bad029e80d14561944629d8db66cc038c8b9a',
  Entangled_Pain:'c53dc99a1a43769010bb3e1c6b709df212195b194aef444448626a6cf276b8ac',
  Biting_Cold:'ed3a6f3943e24ed52c811e644478ec8c3ebb8b74af9d5d2d11ab3c16fbaeb4b7',
  Corruption:'b83415056a710ad12e769fc71e9e3e48d322ee23443ac0c08ce9551a430074cc',
};
export const CURSE_AREA_SUPPORT='supports-tlidb-com-cn-terrain-of-malice';
const areaHash='4c5ed1370eb10bd0e7228fd3f364bfc64ca4627b2079030511af25258ba7195f';
const forced='skills-tlidb-com-cn-forced-start';
const forcedHash='a933520f0c9078c54b4056fa1bd7a7fbbaebdbba4be803361e31a40276e8c99e';

export function triggerHost(record,key,host,interval) {
  const source=sources[key], skill=SS14_CARDS_EN.records[host];
  if(!source||record.sourcePageSha256!==source[0]||source[1]!==interval||skill?.season!=='SS14')return;
  if(host===forced&&skill.sourcePageSha256===forcedHash)return 'forced-start';
  if(Object.hasOwn(curses,skill.sourceRecordKey)&&curses[skill.sourceRecordKey]===skill.sourcePageSha256&&skill.tags?.includes('Curse')
    &&skill.detail.includes('Cooldown\n8 s\n')&&skill.detail.includes('Lasts 5 s.'))return 'curse';
}

// Get the exact level row. The Simple paragraph in the source card can
// describe level 1 even when the Details paragraph describes level 20.
function forcedStart(level) {
  const record=SS14_CARDS_EN.records[forced], table=SS14_LOG_COMPLETION.levels[forced];
  if(!Number.isInteger(level)||level<1||level>40||record?.sourcePageSha256!==forcedHash
    ||table?.season!=='SS14'||!table.acceptedCards.some(c=>c.hash===forcedHash&&c.detail===record.detail)
    ||!record.detail.includes('Cooldown\n6 s\n'))return;
  const text=table.rows.find(r=>Number(r[0])===level)?.[1];
  const match=text?.match(/^Casts the skill and gains defensive effect:\n\+?([\d.]+) % Energy Shield Charge Speed while the skill lasts\nEnergy Shield starts to Charge immediately\nLasts 5 s\.$/u);
  if(!match)return;
  return {kind:'utility-skill',utility:'forced-start',speed:Number(match[1]),immediate:true,
    cooldown:6,duration:5,sourceText:text,receipt:{season:'SS14',level,sourceUrl:table.sourceUrl,sourcePageSha256:table.sourcePageSha256}};
}

export function projectTriggeredDefense(components) {
  const host=components.find(c=>c.id===forced&&c.category==='skills');
  if(!host?.calculations)return;
  const links=components.filter(c=>c.category==='supports').flatMap(c=>c.calculations??[]);
  for(const entry of host.calculations){
    const gate=links.find(l=>l.rowIndex===entry.rowIndex&&l.mechanics?.some(m=>m.kind==='medium-gate'&&m.host==='forced-start'));
    const utility=gate&&!entry.bindingChanged&&forcedStart(entry.level);
    if(!utility)continue;
    entry.blockers=[];
    entry.mechanics=[utility];
    entry.values={cooldown:utility.cooldown};
    entry.progressionReceipt=utility.receipt;
    entry.effects=[];
  }
  host.reasons=[...new Set(host.calculations.flatMap(c=>c.blockers))];
  host.status=host.reasons.length?'partial':'mapped';
}

function multiplier(effects,stats) {
  let inc=0, more=1;
  for(const e of effects.filter(e=>stats.includes(e.stat))){
    if(e.condition||e.target||e.per||e.conditionRequirements||!Number.isFinite(e.value))return NaN;
    if(e.operation==='add_percent')inc+=e.value;
    else if(e.operation==='more')more*=1+e.value/100;
    else return NaN;
  }
  return (1+inc/100)*more;
}

// Same gear and global sources as the linked curse. A host-only support
// affects only the row to which it is actually linked.
export function skillClockEffects(projection,components,links) {
  const effects=[...projection.effects,...components.filter(c=>c.category==='gear')
    .flatMap(c=>c.calculations??[]).flatMap(validSeasonGearEffects)];
  for(const e of links.flatMap(l=>l.effects??[])){
    if(!['supported-skill-duration','supported-skill-cooldown-recovery-speed'].includes(e.stat))continue;
    effects.push({...e,stat:e.stat==='supported-skill-duration'?'skill_duration':'cooldown_recovery_speed',
      operation:e.operation==='add'?'add_percent':e.operation});
  }
  return {
    recovery:multiplier(effects,['cooldown_recovery_speed']),
    duration:multiplier(effects,['skill_duration','skill_effect_duration']),
  };
}

// start ready, measure [0,seconds). Do not infer an activation from an
// Overload cast, a repeat hit, a duration roll or the number of charges.
function recordedSchedule(events,seconds,cooldown,duration,interval) {
  if(!validBingEvents(events)||!events?.length||!(seconds>0)||events.some((e,i)=>
    !Number.isSafeInteger(e.ms)||e.ms>=seconds*1000||!e.source||!(e.charges>0)||i&&e.ms<=events[i-1].ms))
    return {problem:'측정 구간 안의 매직 버스트 발동 시각과 충전 소모를 순서대로 확인하세요.'};
  // Condition 206 records every accepted attempt BEFORE action 2320 checks
  // the skill's own CD. A miss there does not undo the medium's cooldown.
  const casts=[],attempts=[];
  let end=0,covered=0;
  for(const event of events){
    const time=event.ms/1000;
    if(attempts.length&&time-attempts.at(-1)+1e-9<interval)continue;
    attempts.push(time);
    if(casts.length&&time-casts.at(-1)+1e-9<cooldown)continue;
    casts.push(time);
    covered+=Math.max(0,Math.min(time+duration,seconds)-Math.max(time,end));
    end=time+duration;
  }
  return {casts,seconds,rate:casts.length/seconds,uptime:covered/seconds,attemptRate:events.length/seconds,
    acceptedRate:attempts.length/seconds,attempts};
}

// With a stable stream both checks round up on separate clocks.
export function periodicMediumClock(interval,gate,cooldown,duration) {
  const attemptPeriod=Math.max(1,Math.ceil(gate/interval-1e-10))*interval;
  const period=Math.max(1,Math.ceil(cooldown/attemptPeriod-1e-10))*attemptPeriod;
  return {period,attemptRate:1/interval,acceptedRate:1/attemptPeriod,rate:1/period,uptime:Math.min(1,duration/period)};
}

// Target damage is uniform only in the steady-state option. In a shared
// window apply a curse to the actual explosion timestamps, not the mean DPS.
function timedCurseWindow(clock,seconds,duration) {
  const count=Math.ceil(seconds/clock.period-1e-10);
  const casts=Array.from({length:count},(_,i)=>i*clock.period);
  const covered=casts.reduce((sum,t)=>sum+Math.min(duration,clock.period,seconds-t),0);
  return {...clock,seconds,casts,rate:count/seconds,uptime:covered/seconds,
    attemptRate:Math.ceil(seconds*clock.attemptRate-1e-10)/seconds,
    acceptedRate:Math.ceil(seconds*clock.acceptedRate-1e-10)/seconds};
}

// 611820480 keeps an affix per target. Condition 184 selects the same
// Wait child while the curse tag stays present. Reapplying inside an active
// window extends its end, without starting another delay or stacking 5720.
function curseWindows(casts,duration,joinTies) {
  const windows=[];
  for(const time of casts){
    const last=windows.at(-1);
    if(last&&time-last.end<(joinTies?1e-9:-1e-9))last.end=time+duration;
    else windows.push({start:time,end:time+duration});
  }
  return windows;
}

function curseCoverage(clock,duration,delay,hits) {
  const {casts,seconds,period}=clock;
  const eps=1e-9;
  const ambiguous={problem:'저주 만료와 재발동이 겹쳐 저주 심화의 대기 시간 갱신 순서는 미지원입니다.'};
  if(!casts){
    if(!delay||!clock.rate)return {curseShare:clock.uptime,matureShare:0};
    if(Math.abs(period-duration)<=eps)return ambiguous;
    // Uniform damage uses steady state. A continuous curse is already
    // mature there. Timed samples below always include the initial delay.
    const continuous=period<duration;
    return {curseShare:clock.uptime,continuous,matureShare:continuous?1:Math.max(0,duration-delay)/period};
  }

  const windows=curseWindows(casts,duration,false);
  const ties=delay&&windows.some((w,i)=>i&&Math.abs(w.start-windows[i-1].end)<=eps);
  const joined=ties?curseWindows(casts,duration,true):windows;
  const refreshes=casts.length-windows.length;
  if(!hits){
    const share=list=>list.reduce((sum,w)=>sum+Math.max(0,Math.min(w.end,seconds)-w.start-delay),0)/seconds;
    const matureShare=delay?share(windows):0;
    if(ties&&Math.abs(matureShare-share(joined))>eps)return ambiguous;
    return {curseShare:clock.uptime,matureShare,refreshes};
  }
  let active=0,mature=0,i=0,j=0;
  const hitStages=[];
  for(const hit of hits){
    while(i<windows.length&&windows[i].end<hit-eps)i++;
    const w=windows[i];
    if(!w||hit<w.start-eps){hitStages.push(0);continue;}
    if(hit<=w.start+eps||hit>=w.end-eps)
      return {problem:hit+'초의 장벽 폭발과 저주 발동·만료 순서는 미지원입니다.'};
    active++;
    const age=hit-w.start;
    if(delay&&Math.abs(age-delay)<=eps)
      return {problem:hit+'초의 장벽 폭발과 저주 심화 발동 순서는 미지원입니다.'};
    // A tie between expiration and reapplication is material only for
    // hits whose multiplier would differ between the two possible orders.
    if(ties&&age<delay){
      while(j<joined.length&&joined[j].end<hit-eps)j++;
      if(hit-joined[j].start>=delay-eps)return ambiguous;
    }
    const deep=delay&&age>delay;
    if(deep)mature++;
    hitStages.push(deep?2:1);
  }
  const share=count=>hits.length?count/hits.length:0;
  return {hitCount:hits.length,hitStages,activeHits:active,matureHits:mature,refreshes,curseShare:share(active),matureShare:share(mature)};
}

function schedule(gate,cooldown,duration,build,offense,timeline) {
  if(gate.mode===0)return {rate:0,uptime:0};
  if(gate.mode===2){
    if(gate.alignBarrier&&!timeline?.hits)return {problem:'장벽 폭발의 피격 기록을 먼저 확인하세요.'};
    if(!gate.burst){
      if(!gate.alignBarrier)return {problem:'촉발체 발동 조건을 다시 선택하세요.'};
      const clock=periodicMediumClock(gate.interval,gate.interval,cooldown,duration);
      return timedCurseWindow(clock,timeline.seconds,duration);
    }
    // A saved observation can outlive the memory or trait that provided its event log.
    if(!offense.burstRecovery)return {problem:'크리에이티브 대폭발이 비활성 상태입니다. 촉발체 발동 조건을 다시 선택하세요.'};
    return recordedSchedule(build.ss14Inputs?.bingBurstEvents,gate.alignBarrier?timeline.seconds:gate.seconds,cooldown,duration,gate.interval);
  }
  let interval=gate.interval;
  if(gate.burst){
    const sources=offense.rows.filter(r=>r.burstPeriod);
    if(offense.rows.some(r=>r.irregularBurst)||sources.length>1)
      return {problem:'불규칙하거나 중복된 매직 버스트는 발동 기록이 필요합니다.'};
    if(!offense.supported)return {problem:'매직 버스트를 발동하는 스킬의 계산을 먼저 확인하세요.'};
    if(!sources.length)return {rate:0,uptime:0,attemptRate:0};
    interval=sources[0].burstPeriod;
    if(!Number.isFinite(interval)||interval<=0)return {problem:'매직 버스트 활성화 간격을 확인하세요.'};
  }
  return periodicMediumClock(interval,gate.interval,cooldown,duration);
}

function resolveGate(build,report,offense,links,link,gate) {
  const row=link.rowIndex;
  const skill=report.components.find(c=>c.category==='skills'&&c.calculations?.some(e=>e.rowIndex===row));
  const entry=skill?.calculations?.find(e=>e.rowIndex===row);
  const curse=report.componentProjection.rows.find(r=>r.path==='skills.curse.'+row);
  const forcedSkill=entry?.mechanics?.find(e=>e.utility==='forced-start');
  const problem=message=>({problem:message,rowIndex:row});
  if(!entry||entry.blockers.length||gate.mode===null||link.blockers.length
    ||!(gate.host==='curse'?curse&&!curse.blockers.length:forcedSkill))return;
  const other=links.filter(l=>l.rowIndex===row&&l!==link);
  const areas=other.filter(l=>l.mechanics?.some(m=>m.kind==='curse-area-cooldown'));
  const area=areas[0],areaCd=area?.mechanics.find(m=>m.kind==='curse-area-cooldown')?.value;
  if(!!area!==gate.area||areas.length>1||area&&(area.receipt?.sourcePageSha256!==areaHash||areaCd!==8))
    return problem('악의의 영역 보조의 SS14 쿨타임 변경을 확인하세요.');
  if(area&&gate.areaPosition===2)
    return problem('대상이 도중에 악의의 영역에 들어오거나 나간 경우의 저주 적용 시간은 미지원입니다.');
  const aged=other.flatMap(l=>l.mechanics??[]).filter(m=>m.kind==='timed-curse-delay');
  if(aged.length>1||other.some(l=>l.blockers.length||l.mechanics?.some(m=>!curse||
    !['timed-curse-delay','timed-curse-more','curse-area-cooldown'].includes(m.kind))||l.effects?.some(e=>![
    'supported-skill-duration','supported-skill-cooldown-recovery-speed','mana-cost-multiplier',
    'supported-skill-curse-effect','supported-skill-area'].includes(e.stat))))
    return problem('촉발체와 다른 보조 효과의 발동 순서는 미지원입니다.');
  const clock=skillClockEffects(report.componentProjection,report.components,other);
  const recovery=clock.recovery*(1+gate.recovery/100);
  const length=clock.duration*(1+gate.duration/100);
  const baseCooldown=forcedSkill?.cooldown??areaCd??.5;
  const cooldown=baseCooldown/recovery, duration=(forcedSkill?.duration??5)*length;
  if(!(Number.isFinite(cooldown)&&cooldown>0&&Number.isFinite(duration)&&duration>0))return problem('촉발 스킬의 쿨타임과 지속 시간 보정을 확인하세요.');
  const timeline=report.componentProjection.firebird?.timeline;
  const result=schedule(gate,cooldown,duration,build,offense,timeline);
  if(result.problem)return problem(result.problem);
  if(curse){
    if(gate.alignBarrier&&offense.rows.some(r=>!r.firebird))
      return problem('다른 공격의 적중 시각은 장벽 폭발과 함께 계산할 수 없습니다. 균등 분포를 선택하세요.');
    const hits=gate.alignBarrier?timeline.hits:null;
    const outside=area&&gate.areaPosition===0;
    const coverage=outside?{curseShare:0,matureShare:0,...(hits&&{hitCount:hits.length,hitStages:hits.map(()=>0),activeHits:0,matureHits:0})}
      :curseCoverage(result,duration,aged[0]?.value,hits);
    if(coverage.problem)return problem(coverage.problem);
    Object.assign(result,coverage,{baseCooldown,areaPosition:gate.areaPosition,delay:aged[0]?.value});
  }
  return {rowIndex:row,host:gate.host,name:skill.name,burst:gate.burst,cooldown,duration,...result,
    ...(forcedSkill&&{speed:forcedSkill.speed,immediate:result.rate>0}),...(curse&&{cursePath:curse.path})};
}

// For the same hit window, E[X * Y] can differ from E[X] * E[Y]. Preserve
// the ordinary damage pipeline by factoring the actual products. Process
// all-damage first, then hit, then each element on its own copy of the hit
// weights. A fire curse must not amplify the cold part of the same hit.
function applyHitCurses(entries){
  const common=Array(entries[0].trigger.hitCount).fill(1);
  const typed=new Map();
  const order=stat=>stat==='enemy_all_damage_taken'?0:stat==='enemy_hit_damage_taken'?1:2;
  for(const {effect,trigger} of entries.sort((a,b)=>order(a.effect.stat)-order(b.effect.stat))){
    const {stat,value}=effect;
    const threshold=effect.kind==='timed-curse-more'?2:1;
    if(order(stat)===2&&!typed.has(stat))typed.set(stat,common.slice());
    const factors=typed.get(stat)??common;
    let before=0,affected=0;
    for(let i=0;i<factors.length;i++){
      before+=factors[i];
      if(trigger.hitStages[i]<threshold)continue;
      affected+=factors[i];
      factors[i]*=1+value/100;
    }
    effect.activeValue=value;
    effect.triggerUptime=threshold===2?trigger.matureShare:trigger.curseShare;
    effect.value=before?value*affected/before:0;
  }
}

// Separate steady-state estimates do not specify the joint activation phase.
// Only ask for matching clocks if two variable effects touch the same pool.
function missingSharedClock(initial,triggers,effects){
  const row=initial.rows.find(r=>r.firebird);
  if(!row)return false;
  return Object.keys(row.damageByType??{}).some(type=>{
    const scope=['enemy_hit_damage_taken','enemy_all_damage_taken','enemy_'+type+'_damage_taken'];
    const variable=triggers.filter(t=>t.cursePath&&effects.some(e=>e.path===t.cursePath&&scope.includes(e.stat)
      &&e.activeValue&&e.triggerUptime>0&&e.triggerUptime<1));
    return variable.length>1&&variable.some(t=>!t.hitStages);
  });
}

// A curse can modify damage but never the rate of charging Spell Burst.
// Resolve the actual clock before applying its time-weighted target modifier.
// A shared observation window uses per-hit counts instead of uniform damage.
export function calculateWithMediums(build,report,calculate) {
  const links=report.components.filter(c=>c.category==='supports').flatMap(c=>c.calculations??[]);
  const gated=links.filter(l=>l.mechanics?.some(m=>m.kind==='medium-gate'));
  if(!gated.length)return calculate(build,report);
  const initial=calculate(build,report);
  const triggers=[],aligned=[];
  let recalculate=false;
  for(const link of gated){
    const gate=link.mechanics.find(m=>m.kind==='medium-gate');
    const trigger=resolveGate(build,report,initial,links,link,gate);
    if(!trigger)continue;
    if(trigger.problem){
      (report.componentProjection.globalBlockers??=[]).push(trigger.problem);
      recalculate=true;
      continue;
    }
    triggers.push(trigger);
    if(trigger.hitStages){
      for(const effect of report.componentProjection.effects.filter(e=>e.path===trigger.cursePath)){
        if(effect.kind==='timed-curse-more'||effect.buffIdentity?.startsWith('curse:'))aligned.push({effect,trigger});
      }
    }else if(trigger.cursePath){
      const effects=report.componentProjection.effects.filter(e=>e.path===trigger.cursePath);
      // Deepened Curse is an all-damage multiplier nested inside the base
      // curse. Factor E[(1 + C)(1 + D)] without multiplying two averages.
      const delayed=effects.find(e=>e.kind==='timed-curse-more');
      if(delayed){
        delayed.activeValue=delayed.value;
        delayed.triggerUptime=trigger.matureShare;
        delayed.value*=trigger.matureShare;
        recalculate=true;
      }
      const weighted=delayed?delayed.value/100:0;
      for(const effect of effects.filter(e=>e.buffIdentity?.startsWith('curse:'))){
        effect.activeValue=effect.value;
        effect.triggerUptime=trigger.curseShare;
        effect.value*=(trigger.curseShare+weighted)/(1+weighted);
        recalculate=true;
      }
    }
    const facts=[['실제 발동 빈도',trigger.rate,'회/초'],['발동 후 유지율',100*trigger.uptime,'%'],
      ['적용 쿨타임',trigger.cooldown,'초'],['적용 지속 시간',trigger.duration,'초']];
    if(trigger.speed!==undefined)facts.push(['발동 중 보호막 충전 속도',trigger.speed,'%']);
    for(const [label,value,unit] of facts)link.supportFacts.push({label,value,unit,sourceText:gate.sourceText});
  }
  if(aligned.length){
    applyHitCurses(aligned);
    recalculate=true;
  }
  if(missingSharedClock(initial,triggers,report.componentProjection.effects)){
    (report.componentProjection.globalBlockers??=[]).push('장벽 폭발에 겹치는 저주의 적용 시각이 필요합니다. 피격 시각과 각 촉발체의 같은 구간을 선택하세요.');
    recalculate=true;
  }
  const dps=recalculate?calculate(build,report):initial;
  return {...dps,triggers};
}
