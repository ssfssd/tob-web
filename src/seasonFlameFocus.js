import {cardHelp} from './seasonLinkedHelp.js';

export const FLAME_FOCUS_ID='skills-tlidb-com-cn-flame-focus';
export const FLINT_ID='supports-ss14-current-flame-focus-flint-magnificent';
export const KINDLING_ID='supports-ss14-current-flame-focus-kindling-magnificent';
export const flameFields={
  flameGains:{label:'점화로 주입 수치를 획득한 횟수 (초당, 0.5초당 최대 3회)',min:0,max:6},
  flameKillGains:{label:'처치로 주입 수치를 획득한 횟수 (초당, 획득 간격 적용 후)',min:0,max:10},
  flamePaid:{label:'주입 수치를 소모해 폭발한 적 수 (초당)',min:0,max:1000},
  flameContacts:{label:'그중 대상에 닿은 폭발 수 (초당)',min:0,max:1000},
  flameSlainLife:{label:'대상에 닿은 폭발의 처치된 적 평균 최대 HP',min:0,max:1e15},
  flameOwn:{label:'폭발 원인이 된 적의 처치 주체',min:0,max:2,integer:true,
    choices:[[0,'다른 스킬'],[1,'화염의 주입'],[2,'두 출처 혼합 · 미지원']]},
  flameMeteor:{label:'주입 100에서 다른 스킬 적중으로 발동한 화마 공격 (초당)',min:0,max:100},
  flameOverlap:{label:'같은 적에게 화마 공격의 지속 대미지가 겹침',min:0,max:1,integer:true,choices:[[0,'아니요'],[1,'예 · 미지원']]},
  flameIgnited:{label:'화마 공격으로 유지한 점화 비율 (%)',min:0,max:100},
};
export function flameFieldKeys(slot){
  if(slot?.supports?.[2]?.supportId===FLINT_ID)
    return ['flameGains','flameMeteor','flameOverlap','flameIgnited','hitChance'];
  return ['flameGains','flamePaid','flameContacts','flameSlainLife',
    ...(slot?.supports?.[2]?.supportId===KINDLING_ID?['flameKillGains','flameOwn']:[])];
}

export function flameFocusSource(card,level){
  const proof=card?.sourceSeasonEvidence;
  if(card?.sourceRecordKey!=='Flame_Focus'||proof?.actualSeason!==14||!proof.verificationComplete||!Number.isInteger(level)||level<1||level>40)return null;
  const text=card.detail?.split('Details\n')[1];
  const gain=text?.match(/This skill gains (\d+) Focus Pts when inflicting Ignite \. This skill can be triggered up to (\d+) time\(s\) every ([\d.]+) s/u);
  const trigger=text?.match(/Upon defeating an enemy, there is a 100 % chance to consume (\d+) Focus Pts of this skill and trigger this skill at the location of the defeated enemy, dealing True Damage equal to (\d+) % of the defeated enemy's Max Life/u);
  const ignite=text?.match(/\+(\d+) % chance to Ignite targets\nAdds (\d+) - (\d+) Base Ignite Damage/u);
  if(!gain||!trigger||!ignite||!text.includes('+10 % additional Skill Area for this skill for each time you inflict Ignite recently. Stacks up to 6 time(s)'))return null;
  return {perIgnite:+gain[1],capacity:+gain[2]/+gain[3],cost:+trigger[1],lifeShare:+trigger[2]/100,
    igniteChance:+ignite[1],igniteBase:(+ignite[2]+ +ignite[3])/2,sourcePageSha256:card.sourcePageSha256};
}

// The tooltip for Melting Strike is a separate record from the explosion.
// These damage pools are present only with Flint in the correct support slot.
export function bindFlameFocus(card,parsed,options){
  const source=flameFocusSource(card,options.level);
  if(!source||!options.linkedMechanics?.some(m=>m.kind==='melting-cost'))return;
  const help=cardHelp(387);
  const add=(stat,value,unit)=>({stat,value,unit,operation:'set',sourceText:help.helpSlug,receipt:help});
  const recognized=new Set(card.detail.split('Details\n')[1].split('\n'));
  parsed.blockers=parsed.blockers.filter(e=>!recognized.has(e.sourceText));
  // The global fire bonus is already applied by seasonNetherModifiers.
  parsed.effects=parsed.effects.filter(e=>!['sealed-mana','skill-fire-damage'].includes(e.stat));
  parsed.effects.push(add('spell-fire-damage-min',help.hit,'damage'),add('spell-fire-damage-max',help.hit,'damage'),
    add('persistent-fire-damage-per-second',help.perSecond,'damage'),add('persistent-fire-duration',help.seconds,'seconds'));
  parsed.missingAddedDamageEffectiveness=true;
}

// Observed rates include the actual trigger gate, overcap and discarded points.
// Checking resource feasibility does not manufacture a proc sequence.
export function flameBalance({links,source,b,keys,reasons,complex}){
  const value=kind=>links.find(m=>m.kind===kind)?.value;
  for(const k of keys){
    if(k==='hitChance')continue;
    const f=flameFields[k];
    if(!Number.isFinite(b?.[k])||b[k]<f.min||b[k]>f.max||f.integer&&!Number.isInteger(b[k]))
      reasons.push(f.label+' 미입력');
  }
  if(complex)reasons.push('화염의 주입과 시간축 발동의 동시 정산 미지원');
  if(!b)return null;
  const melting=value('melting-cost')!==undefined;
  const killGain=value('flame-kill-gain');
  const procs=melting?b.flameMeteor:b.flamePaid;
  const gains=b.flameGains*source.perIgnite+(killGain!==undefined?killGain*b.flameKillGains:0);
  const paid=procs*(melting?value('melting-cost'):source.cost);
  if(b.flameGains>source.capacity||killGain!==undefined&&b.flameKillGains*value('flame-kill-interval')>1+1e-8)
    reasons.push('화염의 주입 획득 간격을 초과합니다.');
  if(paid>gains+1e-8)reasons.push('초당 주입 수치 소모량이 획득량보다 큽니다.');
  if(melting){
    if(b.flameOverlap||b.flameMeteor*cardHelp(387).seconds>1)reasons.push('화마 공격의 지속 대미지 교체·중첩 순서 미지원');
    if(b.flameIgnited>0&&!(b.flameMeteor*b.hitChance>0))reasons.push('점화를 유지할 화마 공격의 적중이 필요합니다.');
    return {gains,paid,procs,melting,receipt:cardHelp(387)};
  }
  if(b.flameContacts>procs||b.flameContacts>0&&!(b.flameSlainLife>0))reasons.push('폭발 적중 횟수와 처치된 적의 최대 HP를 확인하세요.');
  if(killGain!==undefined&&b.flameOwn===2)reasons.push('서로 다른 처치 출처의 폭발은 각각 분리해 계산하세요.');
  const more=killGain!==undefined&&b.flameOwn===1?1+value('flame-kill-bonus')/100:1;
  const dps=b.flameContacts*b.flameSlainLife*source.lifeShare*more;
  return {gains,paid,procs,melting,more,dps};
}
