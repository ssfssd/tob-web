// SS14 skill graphs 674712 / 428171. Keep projected contacts, actual
// successful hits and damage weights separate throughout the calculation.
export function usesNaturalCharge(key,b){
  if(b?.chargeMode!==undefined)return b.chargeMode===1;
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

export function leapContactStacks(charge,b,casts,reasons){
  if(!charge.automatic)return b.leapStacks;
  charge.target=leapTarget(b);
  const {airborne,measured}=charge.cadence;
  // 10780 begins at fire. Event 1000033 adds 10781 after the landing.
  // The next landing is one period later. Expiry removes 10781 (1000122).
  // Do not count an impact coinciding with the end of the active window.
  const knownFlight=!measured&&Number.isFinite(airborne);
  const inWindow=Math.max(0,Math.ceil((2-(knownFlight?airborne:0))*casts-1e-9)-1);
  if(charge.target===3){
    const fraction=b.leapBuffHits*charge.share;
    if(fraction>1+1e-8||b.leapBuffHits>inWindow+1e-8)
      reasons.push('버프를 받은 점프 횟수가 2초 동안 가능한 후속 점프 횟수를 초과합니다.');
    return b.leapGain*fraction;
  }
  if(!charge.every)return 0;
  if(!b.hitChance||inWindow===0)return 0;
  if(!knownFlight){
    reasons.push('실측 공격 속도는 도약 시간을 알 수 없습니다. 점프 중첩을 직접 지정하거나 거리로 계산하세요.');
    return;
  }
  if(charge.every/casts<2-1e-9){
    reasons.push('2초 안에 다시 충전되는 경우의 버프 갱신 순서 미확인 · 점프 중첩을 직접 지정하세요.');
    return;
  }
  charge.buffHits=Math.min(charge.every-1,inWindow);
  // Buff 10780 registers three independent 209083 filters: any landing
  // (+1), elite 5002030 (+1), chief 5002040 (+4). Only one target here.
  const gain=[1,2,5][charge.target];
  charge.gainPerHit=gain;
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
  const contactsPerSecond=casts*(normal+(waves.length-normal)*share);
  const weight=normal+(full-normal)*share;
  Object.assign(charge,{waveLimit:limit,mask,normalContacts:normal,chargedContacts:waves.length,
    contactsPerSecond,landedPerSecond:contactsPerSecond*hitChance/100,
    waveInterval:.4*charge.interval/3*(1+mod('spike-interval')/100)});
  if(scaled&&mask<2**limit)charge.waveMultiplier=full;
  // The cast owns its hand, including delayed waves. In an even-length
  // cycle the same hand always spends. Odd-length cycles exchange hands.
  if(charge.handMode==='alternate'&&charge.automatic&&charge.every){
    const even=charge.every%2===0;
    charge.needsHand=even&&full!==normal&&charge.handsDiffer;
    charge.firstHand=even?(b.chargeHand??0):null;
    const mainExtra=(full-normal)*share*(even?Number(charge.firstHand===0):.5);
    charge.mainWeight=weight>0?(normal/2+mainExtra)/weight:.5;
  }
  return casts*weight*(1+mod('spike-wave-more')/100);
}
