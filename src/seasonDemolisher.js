// SS14 skill graphs 674712 / 428171. Keep projected contacts, actual
// successful hits and damage weights separate throughout the calculation.
import {chargeEventFields,clockEpsilon,targetGroup,timedDemolisher} from './seasonChargeTimeline.js';

export function usesNaturalCharge(key,b){
  if(b?.chargeMode!==undefined)return b.chargeMode===1||b.chargeMode===2&&timedDemolisher(key);
  // Documents saved before the charge switch retain their explicit inputs.
  if(key==='Leap_Attack')return b?.leapStacks===undefined;
  if(key==='Frost_Impact')return b?.demolishCharge===undefined&&b?.spikeWaves===undefined;
  return false;
}

// A single pool with capacity one. Time at the cap cannot advance the next
// charge (manual 1001010721). Model evenly spaced casts with a completed
// charge available at the boundary. This is not a server frame simulation.
export function castCycle(interval,rate){
  if(!(rate>0&&Number.isFinite(rate)&&interval>0&&Number.isFinite(interval)))
    return {every:null,share:0,spentPerSecond:0};
  const periods=interval*rate;
  const every=Math.max(1,Math.ceil(periods-Number.EPSILON*4*Math.max(1,periods)));
  return {every,share:1/every,spentPerSecond:rate/every};
}

export function leapTarget(b){
  return b?.leapTarget??(b?.leapGain!==undefined||b?.leapBuffHits!==undefined?3:0);
}

// When the user has not entered a cast share or hit chance the editor may
// show the before-defense scenario. Keep its contact readout in that scenario.
export function displayedCharge(report,index){
  const current=report.fullDps?.rows?.find(r=>r.rowIndex===index);
  if(current?.supported||!report.assumedDps?.supported)return current?.demolisher;
  const assumed=report.assumedDps.rows?.find(r=>r.rowIndex===index&&r.id===current?.id);
  return assumed?.demolisher??current?.demolisher;
}

function timedLeaps(charge,b,airborne,reasons){
  const {attacks,seconds}=charge.timeline;
  let expires=-Infinity,stacks=0,total=0,landings=0,buffed=0,charged=0,chargedStacks=0;
  charge.refreshes=0;
  for(const cast of attacks){
    if(cast.time+clockEpsilon>=expires)stacks=0;
    if(cast.charged){
      // 10780 replaces its one layer with reason 2. Removal event 1000122
      // (reason 0) alone clears 10781. Refresh the timer, not the stacks.
      if(cast.time+clockEpsilon<expires)charge.refreshes++;
      expires=cast.time+2;
    }
    const time=cast.time+airborne;
    if(time+clockEpsilon>=seconds)continue;
    landings++;
    if(cast.charged)charged++;
    if(time+clockEpsilon>=expires)stacks=0;
    if(charge.target===3)continue;
    cast.stacks=stacks;
    total+=stacks;
    if(cast.charged)chargedStacks+=stacks;
    if(stacks>0)buffed++;
    if(time+clockEpsilon<expires&&b.hitChance>0)stacks=Math.min(20,stacks+charge.gainPerHit);
  }
  charge.impactsPerSecond=landings/seconds;
  charge.landingShare=landings?charged/landings:0;
  charge.chargedStacks=charged?chargedStacks/charged:0;
  if(charge.target===3){
    const count=b.leapBuffHits*charge.timeline.spent;
    if(count>landings+clockEpsilon)reasons.push('버프를 받은 점프 횟수가 구간 내 착지 횟수를 초과합니다.');
    return landings?b.leapGain*count/landings:0;
  }
  charge.buffHits=buffed;
  if(buffed&&b.hitChance!==100)
    reasons.push('빗나간 착지가 있으면 버프를 받은 횟수와 평균 중첩을 직접 지정하세요.');
  return landings?total/landings:0;
}

export function leapContactStacks(charge,b,casts,reasons){
  const average=leapStacks(charge,b,casts,reasons);
  if(charge.spentMore){
    const share=charge.automatic?(charge.landingShare??charge.share):Number(b.demolishCharge===1);
    const extra=share*charge.spentMore/100;
    charge.spentMultiplier=1+extra;
    // The same hit can have both bonuses. Average their product, rather
    // than multiplying two independent averages.
    if(share>0&&share<1&&average>0){
      if(charge.target===3&&charge.timeline)
        reasons.push('파괴 전투화와 중첩이 겹치는 착지를 확인하려면 점프 적중 대상을 선택하세요.');
      const stacked=charge.continuous?20:charge.chargedStacks??0;
      charge.weightedStacks=(average+extra*stacked)/charge.spentMultiplier;
    }
  }
  return average;
}

function leapStacks(charge,b,casts,reasons){
  if(!charge.automatic)return b.leapStacks;
  charge.target=leapTarget(b);
  const {airborne,measured}=charge.cadence;
  // 10780 begins at fire. Event 1000033 adds 10781 after the landing.
  // The next landing is one period later. Expiry removes 10781 (1000122).
  // Do not count an impact coinciding with the end of the active window.
  const knownFlight=!measured&&Number.isFinite(airborne);
  if(charge.target!==3){
    // 209083 dispatches once for each target, then checks elite and chief.
    const {gain,targets}=charge.target===4?targetGroup(b):{gain:[1,2,5][charge.target],targets:1};
    if(!targets)reasons.push('점프 적중 대상을 한 마리 이상 선택하세요.');
    charge.targets=targets;
    charge.damageTargets=b.impactScope===1?targets:1;
    charge.gainPerHit=gain;
  }
  if(charge.timeline){
    if(!knownFlight){
      reasons.push('착지 시각을 계산하려면 점프 공격 속도를 거리로 자동 계산하세요.');
      return;
    }
    return timedLeaps(charge,b,airborne,reasons);
  }
  const inWindow=Math.max(0,Math.ceil((2-(knownFlight?airborne:0))*casts-1e-9)-1);
  if(charge.target===3){
    const fraction=b.leapBuffHits*charge.share;
    if(fraction>1+1e-8||b.leapBuffHits>inWindow+1e-8)
      reasons.push('버프를 받은 점프 횟수가 2초 동안 가능한 후속 점프 횟수를 초과합니다.');
    return b.leapGain*fraction;
  }
  if(!charge.every)return 0;
  if(!b.hitChance)return 0;
  const continuous=charge.every/casts<2-clockEpsilon;
  if(!continuous&&inWindow===0)return 0;
  if(!knownFlight){
    reasons.push('실측 공격 속도는 도약 시간을 알 수 없습니다. 점프 중첩을 직접 지정하거나 거리로 계산하세요.');
    return;
  }
  if(continuous){
    if(b.hitChance!==100){
      reasons.push('일부 점프가 빗나갈 때는 버프를 받은 횟수와 평균 중첩을 직접 지정하세요.');
      return;
    }
    // The regular path is the long-run limit. Use a finite timeline to
    // include the initial ramp or any interruptions.
    charge.continuous=true;
    return 20;
  }
  charge.buffHits=Math.min(charge.every-1,inWindow);
  const gain=charge.gainPerHit;
  if(charge.buffHits>0&&b.hitChance!==100){
    reasons.push('일부 점프가 빗나갈 때는 버프를 받은 횟수와 평균 중첩을 직접 지정하세요.');
    return;
  }
  const increasing=Math.min(charge.buffHits,Math.floor(20/gain));
  return (gain*increasing*(increasing+1)/2+(charge.buffHits-increasing)*20)/charge.every;
}

// Genuine gap selections are a bit set, not a hit count. The old count
// means a prefix of the volley. An unspecified selection follows the skill.
export function frostContacts({b,casts,charge,links,reasons,hitChance}){
  const mod=kind=>links.find(m=>m.kind===kind)?.value??0;
  const base=1+mod('spike-waves');
  const charged=charge.automatic||b.demolishCharge===1;
  const limit=base+(charged?3:0);
  const mask=b.spikeMask??(b.spikeWaves===undefined?0:2**b.spikeWaves-1);
  if(mask>=2**limit)reasons.push('얼음 가시 생성 웨이브 수를 초과합니다.');
  const waves=Array.from({length:limit},(_,i)=>i).filter(i=>!mask||mask&(1<<i));
  const normal=waves.filter(i=>i<base).length;
  const scaled=charged&&!mod('flat-waves');
  const full=waves.reduce((sum,i)=>sum+(scaled?1.3**i:1),0);
  const share=charge.automatic?charge.share:Number(charged);
  const targets=b.impactScope===1?(b.spikeTargets??chargeEventFields.spikeTargets.defaultValue):1;
  const contactsPerSecond=targets*casts*(normal+(waves.length-normal)*share);
  const spentMultiplier=1+(charge.spentMore??0)/100;
  const chargedExtra=full*spentMultiplier-normal;
  const weight=normal+chargedExtra*share;
  Object.assign(charge,{waveLimit:limit,mask,normalContacts:normal,chargedContacts:waves.length,targets,damageTargets:targets,
    contactsPerSecond,landedPerSecond:contactsPerSecond*hitChance/100,
    waveInterval:.4*charge.interval/3*(1+mod('spike-interval')/100)});
  if(scaled&&mask<2**limit)charge.waveMultiplier=full;
  if(charge.timeline){
    const {attacks,seconds}=charge.timeline;
    const byParity=[0,0];
    let count=0;
    for(const [j,cast] of attacks.entries()){
      cast.contacts=0;
      for(const i of waves){
        if((!cast.charged&&i>=base)||cast.time+i*charge.waveInterval+clockEpsilon>=seconds)continue;
        cast.contacts++;
        count++;
        byParity[j%2]+=cast.charged?spentMultiplier*(scaled?1.3**i:1):1;
      }
    }
    charge.contactsPerSecond=count*targets/seconds;
    charge.landedPerSecond=charge.contactsPerSecond*hitChance/100;
    const total=byParity[0]+byParity[1];
    if(charge.handMode==='alternate'){
      charge.needsHand=charge.handsDiffer&&Math.abs(byParity[0]-byParity[1])>clockEpsilon;
      charge.firstHand=charge.needsHand?(b.chargeHand??0):null;
      charge.mainWeight=total>0?byParity[charge.firstHand??0]/total:.5;
    }
    return targets*total/seconds*(1+mod('spike-wave-more')/100);
  }
  // The cast owns its hand, including delayed waves. In an even-length
  // cycle the same hand always spends. Odd-length cycles exchange hands.
  if(charge.handMode==='alternate'&&charge.automatic&&charge.every){
    const even=charge.every%2===0;
    charge.needsHand=even&&chargedExtra!==0&&charge.handsDiffer;
    charge.firstHand=even?(b.chargeHand??0):null;
    const mainExtra=chargedExtra*share*(even?Number(charge.firstHand===0):.5);
    charge.mainWeight=weight>0?(normal/2+mainExtra)/weight:.5;
  }
  return targets*casts*weight*(1+mod('spike-wave-more')/100);
}
