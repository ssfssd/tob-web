// SS14 Tartarus Lightning Beam III, Origin Tartarus Arcane Circle III and
// Mystic Spread. Log flags describe a verified support combination only.
export const CIRCLE_PERIOD=(6+1)/1.3;
export const BEAM_RATE=1.54;
export function validFlameFollower(f){
  return !!f&&typeof f==='object'&&!Array.isArray(f)&&Object.keys(f).length===3
    &&['beam','circle','previous'].every(k=>typeof f[k]==='boolean')&&(f.beam||f.circle);
}

// The two abilities use separate clocks. Only count spell hits after a
// successful beam hit. Each spread stack expires independently. Without
// timings, assume one beam connects per cast and one stack per circle.
export function followerClock(f,seconds,events){
  if(!validFlameFollower(f))return null;
  const track=(equipped,times,period,delay,duration,cap)=>{
    if(!equipped)return ()=>0;
    const list=times??Array.from({length:Math.ceil(seconds/period)},(_,i)=>delay+i*period).filter(t=>t<seconds);
    if(!Array.isArray(list)||list.length>seconds*30||list.some((t,i)=>!Number.isFinite(t)||t<0||t>=seconds||i&&t<list[i-1]))return;
    let start=0,end=0;
    return t=>{
      while(end<list.length&&list[end]<=t+1e-9)end++;
      while(start<end&&list[start]+duration<=t+1e-9)start++;
      return Math.min(cap,end-start);
    };
  };
  const beam=track(f.beam,events?.beam,1/BEAM_RATE,1/BEAM_RATE,4,2);
  const spread=track(f.circle,events?.spread,CIRCLE_PERIOD,1,8,4);
  if(!beam||!spread)return null;
  return t=>({beam:1.05**beam(t),spell:1+.14*spread(t)});
}
