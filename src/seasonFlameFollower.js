// SS14 Tartarus Lightning Beam III, Origin Tartarus Arcane Circle III and
// Mystic Spread. Log flags describe a verified support combination only.
export const CIRCLE_PERIOD=(6+1)/1.3;
export const BEAM_RATE=1.54;
// SS14 affix 5964637 has one probability check (188) followed by a
// single +1 grant (374), in addition to the guaranteed cast grant.
const CHARGES=1+2,BURST_CHANCE=Math.min(1,.5*CHARGES);
export const BURST=Object.freeze({charges:CHARGES,chance:BURST_CHANCE,recharge:2});
const SPREAD_DURATION=8,SPREAD_LIMIT=4;
// Spell Aggression (3421) with the follower's Chant of Conquest (600000012).
export const CHANT_MORE=7*(1+50/100);
// Ishtar has a pool of possible initial skills. Only the precise pair of
// logged level-20 skill rolls enables this editable estimate.
export const initialSkill=e=>e?.chant?(e.initial??2):0;
export const BLACK_HOLE=Object.freeze({rate:1.25,cooldown:6,ground:4,refresh:4,more:8,
  disarm:6,speed:50,paralysis:4,taken:15,radius:10});
const HZ=30,frames=t=>Math.ceil(t*HZ-1e-9);
export function validFlameFollower(f){
  return !!f&&typeof f==='object'&&!Array.isArray(f)&&Object.keys(f).length===3
    &&['beam','circle','previous'].every(k=>typeof f[k]==='boolean')&&(f.beam||f.circle);
}

// Stationary dummy estimate after idling. The +2 and +1 rolls both
// target the unit's maximum (6361). Only the beam can spend a full
// charge, on use, independently of its subsequent hits. The action
// order is an estimate, not an event trace from the login log.
function rotation(f,seconds,chant,initial){
  const beams=[],circles=[],bursts=[],holes=[];
  const paired=f.circle&&f.beam,end=seconds*HZ;
  let frame=0,ready=0,holeReady=0,disarmedUntil=0,full=0;
  while(frame<end-1e-9){
    const speed=chant?(1.25+(frame<disarmedUntil?BLACK_HOLE.speed/100:0))*(1+CHANT_MORE/100):1;
    const beamTime=frames(1/(BEAM_RATE*speed));
    if(f.circle&&frame>=ready){
      ready=frame+frames(CIRCLE_PERIOD);
      frame+=frames(1/speed);
      if(frame<=end)circles.push(frame/HZ);
    }else if(paired&&frame>=full){
      // One roll, not three grants. Automatic repeats don't spend
      // another charge. Estimate their hits in the same resolution
      // window as the base beam and let the two-hit cap handle them.
      if(BURST.chance===1)bursts.push(frame/HZ);
      full=frame+frames(BURST.recharge);
      frame+=beamTime;
      if(frame<=end)for(let i=0;i<=BURST.charges;i++)beams.push(frame/HZ);
    }else if(initial&&frame>=holeReady){
      holeReady=frame+frames(BLACK_HOLE.cooldown);
      frame+=frames(1/(BLACK_HOLE.rate*speed));
      if(frame<end)holes.push(frame/HZ);
      if(initial===2)disarmedUntil=frame+frames(BLACK_HOLE.disarm);
    }else if(f.beam){
      // Reserve the next charged cast instead of delaying it with a
      // filler. A circle or Black Hole already being cast still delays it.
      if(paired&&frame+beamTime>full){frame=full;continue;}
      frame+=beamTime;
      if(frame<=end)beams.push(frame/HZ);
    }else frame=ready;
  }
  return {beams,circles,bursts,holes};
}

function counter(times,duration){
  let start=0,end=0;
  return t=>{
    while(end<times.length&&times[end]<=t+1e-9)end++;
    while(start<end&&times[start]+duration<=t+1e-9)start++;
    return end-start;
  };
}

export function followerClock(f,seconds,events,chant=false,initial=0){
  if(!validFlameFollower(f)||!Number.isFinite(seconds)||seconds<=0||seconds>300+1e-9)return null;
  const valid=a=>a===undefined||Array.isArray(a)&&a.length<=seconds*HZ+1e-9&&a.every((t,i)=>
    Number.isFinite(t)&&t>=0&&t<seconds&&(!i||t>=a[i-1]));
  if(f.beam&&!valid(events?.beam)||f.circle&&!valid(events?.spread)||initial&&!valid(events?.blackHole))return null;
  const auto=rotation(f,seconds,chant,initial);
  const beam=counter(f.beam?events?.beam??auto.beams:[],4);
  // A recorded acquisition list already includes successful bonus rolls.
  const gains=!f.circle?[]:events?.spread??[...auto.circles,...auto.bursts].sort((a,b)=>a-b);
  const spread=counter(gains,SPREAD_DURATION);
  const clock=(t,totals)=>{
    const beamStacks=Math.min(2,beam(t));
    const spreadStacks=Math.min(SPREAD_LIMIT,spread(t));
    if(totals){
      totals.beam+=beamStacks;
      totals.spread+=spreadStacks;
      if(spreadStacks===SPREAD_LIMIT)totals.capped=(totals.capped??0)+1;
    }
    return {beam:1.05**beamStacks,spell:1+.14*spreadStacks};
  };
  if(f.circle)clock.spreadCapAt=gains.find((time,i)=>i>=SPREAD_LIMIT-1&&
    gains[i-SPREAD_LIMIT+1]+SPREAD_DURATION>time+1e-9)??null;
  if(f.circle&&f.beam&&events?.spread===undefined)clock.bursts=auto.bursts;
  if(initial)clock.holes=events?.blackHole??auto.holes;
  return clock;
}

// Against a stationary target the four-second ground effect keeps refreshing
// the ally buff. Coercion is applied only on cast. Split damage integration
// at the edges, without restarting the player's trigger/ignite clocks.
export function initialWindows(windows,holes,initial){
  if(!holes?.length)return windows;
  const duration=BLACK_HOLE.ground+BLACK_HOLE.refresh;
  const changes=holes.flatMap(t=>[t,t+BLACK_HOLE.paralysis,t+duration]).sort((a,b)=>a-b);
  let at=0,change=0,next=0,last=-Infinity;
  const result=[];
  for(const w of windows){
    const end=at+w.seconds;
    while(at<end-1e-9){
      while(changes[change]<=at+1e-9)change++;
      while(holes[next]<=at+1e-9)last=holes[next++];
      const until=Math.min(end,changes[change]??end);
      result.push({...w,start:at,seconds:until-at,blackHole:at<last+duration-1e-9,
        paralyzed:initial===2&&at<last+BLACK_HOLE.paralysis-1e-9});
      at=until;
    }
    at=end;
  }
  return result;
}
