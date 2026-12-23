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
const curses=new Set(['Biting_Cold','Corruption','Electrocute','Entangled_Pain','Scorch','Timid','Vulnerability']);
const forced='skills-tlidb-com-cn-forced-start';
const forcedHash='a933520f0c9078c54b4056fa1bd7a7fbbaebdbba4be803361e31a40276e8c99e';

export function triggerHost(record,key,host,interval) {
  const source=sources[key], skill=SS14_CARDS_EN.records[host];
  if(!source||record.sourcePageSha256!==source[0]||source[1]!==interval||skill?.season!=='SS14')return;
  if(host===forced&&skill.sourcePageSha256===forcedHash)return 'forced-start';
  if(curses.has(skill.sourceRecordKey)&&skill.tags?.includes('Curse')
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

// start ready, measure [0,seconds). Do not infer an activation from an
// Overload cast, a repeat hit, a duration roll or the number of charges.
function recordedSchedule(events,seconds,cooldown,duration,interval) {
  if(!validBingEvents(events)||!events?.length||!(seconds>0)||events.some((e,i)=>
    !Number.isSafeInteger(e.ms)||e.ms>=seconds*1000||!e.source||!(e.charges>0)||i&&e.ms<=events[i-1].ms))
    return {problem:'측정 구간 안의 매직 버스트 발동 시각과 충전 소모를 순서대로 확인하세요.'};
  const casts=[];
  let end=0,covered=0;
  for(const event of events){
    const time=event.ms/1000;
    if(casts.length&&time-casts.at(-1)+1e-9<Math.max(interval,cooldown))continue;
    casts.push(time);
    covered+=Math.max(0,Math.min(time+duration,seconds)-Math.max(time,end));
    end=time+duration;
  }
  return {casts,seconds,rate:casts.length/seconds,uptime:covered/seconds,attemptRate:events.length/seconds};
}

function schedule(gate,cooldown,duration,build,offense) {
  if(gate.mode===0)return {rate:0,uptime:0};
  if(gate.mode===2){
    // A saved observation can outlive the memory or trait that provided its event log.
    if(!offense.burstRecovery)return {problem:'크리에이티브 대폭발이 비활성 상태입니다. 촉발체 발동 조건을 다시 선택하세요.'};
    return recordedSchedule(build.ss14Inputs?.bingBurstEvents,gate.seconds,cooldown,duration,gate.interval);
  }
  let interval=gate.interval;
  if(gate.burst){
    const sources=offense.rows.filter(r=>r.burstPeriod);
    if(offense.rows.some(r=>r.irregularBurst)||sources.length>1)
      return {problem:'불규칙하거나 중복된 매직 버스트는 발동 기록이 필요합니다.'};
    if(!offense.supported)return {problem:'매직 버스트를 발동하는 스킬의 계산을 먼저 확인하세요.'};
    if(!sources.length)return {rate:0,uptime:0,attemptRate:0};
    interval=sources[0].burstPeriod;
    if(interval<gate.interval-1e-9)return {problem:'매직 버스트가 촉발체 제한보다 빠른 경우의 순서는 미지원입니다.'};
  }
  const period=Math.max(1,Math.ceil(cooldown/interval-1e-10))*interval;
  return {period,attemptRate:1/interval,rate:1/period,uptime:Math.min(1,duration/period)};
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
  if(other.some(l=>l.blockers.length||l.mechanics?.length||l.effects?.some(e=>![
    'supported-skill-duration','supported-skill-cooldown-recovery-speed','mana-cost-multiplier',
    'supported-skill-curse-effect','supported-skill-area'].includes(e.stat))))
    return problem('촉발체와 다른 보조 효과의 발동 순서는 미지원입니다.');
  const effects=[...report.componentProjection.effects,...report.components.filter(c=>c.category==='gear')
    .flatMap(c=>c.calculations??[]).flatMap(validSeasonGearEffects)];
  for(const e of other.flatMap(l=>l.effects??[])){
    if(!['supported-skill-duration','supported-skill-cooldown-recovery-speed'].includes(e.stat))continue;
    effects.push({...e,stat:e.stat==='supported-skill-duration'?'skill_duration':'cooldown_recovery_speed',
      operation:e.operation==='add'?'add_percent':e.operation});
  }
  const recovery=multiplier(effects,['cooldown_recovery_speed'])*(1+gate.recovery/100);
  const length=multiplier(effects,['skill_duration','skill_effect_duration'])*(1+gate.duration/100);
  const cooldown=(forcedSkill?.cooldown??8)/recovery, duration=(forcedSkill?.duration??5)*length;
  if(!(Number.isFinite(cooldown)&&cooldown>0&&Number.isFinite(duration)&&duration>0))return problem('촉발 스킬의 쿨타임과 지속 시간 보정을 확인하세요.');
  const result=schedule(gate,cooldown,duration,build,offense);
  if(result.problem)return problem(result.problem);
  return {rowIndex:row,host:gate.host,name:skill.name,burst:gate.burst,cooldown,duration,...result,
    ...(forcedSkill&&{speed:forcedSkill.speed,immediate:result.rate>0}),...(curse&&{cursePath:curse.path})};
}

// A curse can modify damage but never the rate of charging Spell Burst.
// Resolve the actual clock before applying its time-weighted target modifier.
// This is only valid for the explicitly selected uniform damage scenario.
export function calculateWithMediums(build,report,calculate) {
  const links=report.components.filter(c=>c.category==='supports').flatMap(c=>c.calculations??[]);
  const gated=links.filter(l=>l.mechanics?.some(m=>m.kind==='medium-gate'));
  if(!gated.length)return calculate(build,report);
  const initial=calculate(build,report);
  const triggers=[];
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
    if(trigger.cursePath){
      for(const effect of report.componentProjection.effects.filter(e=>e.path===trigger.cursePath&&e.buffIdentity?.startsWith('curse:'))){
        effect.activeValue=effect.value;
        effect.triggerUptime=trigger.uptime;
        effect.value*=trigger.uptime;
        recalculate=true;
      }
    }
    const facts=[['실제 발동 빈도',trigger.rate,'회/초'],['발동 후 유지율',100*trigger.uptime,'%'],
      ['적용 쿨타임',trigger.cooldown,'초'],['적용 지속 시간',trigger.duration,'초']];
    if(trigger.speed!==undefined)facts.push(['발동 중 보호막 충전 속도',trigger.speed,'%']);
    for(const [label,value,unit] of facts)link.supportFacts.push({label,value,unit,sourceText:gate.sourceText});
  }
  const dps=recalculate?calculate(build,report):initial;
  return {...dps,triggers};
}
