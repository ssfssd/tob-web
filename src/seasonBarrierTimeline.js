import {observedTimeList} from './seasonChargeTimeline.js';

// Buff 350 (action 1010), condition 1000040, then 1000069 → Wait → 302.
// All timestamps are seconds from the start, not elapsed times between events.
// Model a single target and independent, non-depleting damage events. The
// actual loss list is for early losses, not the scheduled removal or expiry.
const lifetime=10000, delay=100;
// 1750 → graph 841792, cd=0.4, cdTimes=0, cdShared=[]. Neither
// the 302 removal delay nor the advanced explosion's 206 is this CD.
export const FIREBIRD_COOLDOWN=.4;
export const BARRIER_CLOCK_FIELDS=Object.freeze({
  mode:{label:'적중 계산',min:0,max:2,integer:true,defaultValue:0,
    choices:[[0,'실제 적중 횟수'],[1,'장벽 획득·피격 시각'],[2,'실제 폭발 적중 시각']]},
  seconds:{label:'계산 구간 (초)',min:.001,max:3600,defaultValue:10},
  acquisition:{label:'장벽 획득 방식',min:0,max:1,integer:true,defaultValue:0,
    choices:[[0,'시각 직접 입력'],[1,'정지 유지 · 0초부터 두건으로만 획득']]},
  gainTimes:{label:'장벽 획득 시도 (초)',times:true,hint:'시작 시 보유했다면 0부터 입력하세요. 예) 0, 0.8, 1.6'},
  damageTimes:{label:'개별 피격 시각 (초)',times:true,hint:'장벽을 소진하지 않는 피격을 입력하세요. 같은 틱에 받았다면 같은 시각을 반복하세요.'},
  sameTick:{label:'같은 시각의 피격',min:0,max:3,integer:true,defaultValue:0,
    choices:[[0,'자동 · 공격자 미확인'],[1,'같은 틱 · 같은 공격자'],[2,'같은 틱 · 모두 다른 공격자'],[3,'시각별로 공격자 수 선택']]},
  lossTimes:{label:'장벽 조기 소멸 (초, 선택)',times:true,hint:'폭발 후 제거·두건의 파괴·10초 만료는 자동입니다.'},
  impactTimes:{label:'실제 폭발 적중 시각 (초)',times:true,hint:'대상 1명에게 적중한 시각입니다. 쿨타임은 다시 적용하지 않습니다.'},
});
const toMs=t=>Math.round(t*1000);
const issue=(field,problem)=>({field,problem:'일반 장벽 폭발 · '+problem});
const sourceKey=ms=>'attackersAt'+ms;
const needSources=time=>issue('sameTick',time+'초의 장벽 상태가 달라집니다. 피격이 겹친 시각의 공격자 수를 선택하세요.');
export function barrierSourceGroups(damageTimes) {
  const counts=new Map();
  for(const t of observedTimeList(damageTimes,true,true)??[]){
    const ms=toMs(t);
    counts.set(ms,(counts.get(ms)??0)+1);
  }
  return [...counts].filter(([,n])=>n>1).map(([ms,n])=>({key:sourceKey(ms),time:ms/1000,n}));
}
// 985442 counts at 1000037. Its separate type-1 rule polls local[0]+1
// > P2, removes 350 and resets the counter. It is not an inline action
// between the 1000037 and 1000040 passes of the same damage batch.
function breakLimit(gear,shield,contacts){
  if(!gear||!contacts)return null;
  const {limit,count}=gear;
  if(shield>=limit.roll.max||contacts<count.roll.min)return null;
  if(Number.isInteger(count.value)&&contacts<count.value)return null;
  if(!Number.isFinite(shield))return issue('mode','두건의 장벽 파괴에 필요한 최대 보호막을 확인하세요.');
  if(shield>=limit.roll.min&&!Number.isFinite(limit.value))return {...issue('mode','두건의 보호막 기준을 입력하세요.'),roll:limit.roll.key};
  if(shield>=limit.value&&Number.isFinite(limit.value))return null;
  if(!Number.isInteger(count.value))return {...issue('mode','두건의 장벽 파괴 피격 횟수를 입력하세요.'),roll:count.roll.key};
  return {threshold:count.value};
}
export function barrierTimeline(input,headgear,shield,recovery=1) {
  const seconds=input.seconds??BARRIER_CLOCK_FIELDS.seconds.defaultValue;
  const end=toMs(seconds);
  if(input.mode===2){
    const hits=observedTimeList(input.impactTimes,true,true);
    if(!hits||hits.some(t=>toMs(t)>=end))return issue('impactTimes','계산 구간 안의 실제 폭발 적중 시각을 입력하세요.');
    return {seconds,hits,observed:true,rate:hits.length/seconds};
  }
  if(!Number.isFinite(recovery)||recovery<=0)
    return issue('mode','쿨타임 회복 속도를 확인하거나 실제 폭발 적중 시각으로 계산하세요.');
  const cooldown=FIREBIRD_COOLDOWN/Math.max(.1,recovery);
  const events=new Map();
  function enqueue(ms,kind) {
    if(ms>=end)return;
    if(!events.has(ms))events.set(ms,{gain:0,hit:0,loss:0});
    events.get(ms)[kind]++;
  }
  const standing=input.acquisition===1;
  if(standing){
    if(!headgear)return issue('acquisition','거미줄 신비 두건을 장착하거나 장벽 획득 방식을 바꾸세요.');
    for(let ms=0;ms<end;ms+=toMs(headgear.interval))enqueue(ms,'gain');
  }
  for(const [key,kind] of [['gainTimes','gain'],['damageTimes','hit'],['lossTimes','loss']]){
    if(standing&&kind==='gain')continue;
    if(key==='lossTimes'&&input[key]===undefined)continue;
    const list=observedTimeList(input[key],true,kind==='hit');
    if(!list)return issue(key,BARRIER_CLOCK_FIELDS[key].label+' 시각을 입력하세요.');
    for(const time of list){
      const ms=toMs(time);
      if(ms>=end)return issue(key,'계산 구간의 종료 시각보다 이른 기록만 입력하세요.');
      enqueue(ms,kind);
    }
  }
  const times=[...events.keys()].sort((a,b)=>a-b);
  const gains=[],hits=[],ignored=[],misses=[],removals=[],breaks=[],blocked=[];
  const pending=[];
  let readyAt=0,merged=0,coincident=0,unclassified=0,uncertainBreaks=false;
  // With unknown attackers, keep every possible (barrier, count) pair.
  // A branch only needs user input when the successful cast times diverge.
  // Until then all branches share the skill CD and scheduled removals.
  let states=[{expires:null,contacts:0}];
  const present=state=>state.expires!==null;
  const clear=()=>{for(const s of states)s.expires=null;};
  function removeDue(ms){
    // 302 looks up the current 350, not the instance which scheduled it.
    while(pending.length&&pending[0]<=ms){
      const at=pending.shift();
      if(states.every(s=>s.expires>at))removals.push(at/1000);
      clear();
    }
    for(const s of states)if(s.expires!==null&&s.expires<=ms)s.expires=null;
  }
  for(const ms of times){
    removeDue(ms-1);
    const {gain,hit,loss}=events.get(ms);
    const time=ms/1000;
    const ready=ms+1e-7>=readyAt;
    // Independent loss, acquisition and natural expiration have no
    // guaranteed order. A failed CD check cannot consume a new barrier.
    const simultaneous=states.map(s=>!!(
      (loss||pending[0]===ms||s.expires===ms)&&(gain||hit&&ready&&present(s))||
      gain&&hit&&ready&&!present(s)));
    if(simultaneous.every(Boolean))
      return issue('mode',time+'초의 동시 처리 순서 미지원. 실제 폭발 적중 시각으로 계산하세요.');
    if(simultaneous.some(Boolean))return needSources(time);
    removeDue(ms);
    if(loss)clear();
    if(gain){
      if(states.every(present))ignored.push(time);
      else if(!states.some(present))gains.push(time);
      for(const s of states)if(!present(s))s.expires=ms+lifetime;
    }
    if(!hit)continue;
    // 1000037 and 1000040 each deduplicate a nonzero source per tick.
    // All distinct sources check the same uncharged primary skill CD.
    const known=hit===1||input.sameTick===1?1:input.sameTick===2?hit:
      input.sameTick===3?input[sourceKey(ms)]:undefined;
    if(known!==undefined&&(!Number.isInteger(known)||known<1||known>hit))return needSources(time);
    const least=known??1,most=known??hit;
    coincident+=hit-1;
    const limit=breakLimit(headgear,shield,Math.max(...states.map(s=>s.contacts))+most);
    if(limit?.problem)return limit;
    if(!states.some(present))misses.push(...Array(hit).fill(time));
    else if(!states.every(present)){
      if(ready)return needSources(time);
    }else{
      if(ready){
        hits.push(time);
        readyAt=ms+cooldown*1000;
        pending.push(ms+delay);
      }
      if(known)merged+=hit-known;
      else unclassified+=hit-1;
      blocked.push(...Array(least-Number(ready)).fill(time));
    }
    if(!headgear)continue;
    // The separate poll runs after the damage batch. Crossing the threshold
    // several times in one batch resets the counter once, without overflow.
    const next=new Map();
    let someBreak=false,allBreak=true;
    for(const state of states){
      for(let count=least;count<=most;count++){
        const total=state.contacts+count;
        const reset=limit&&total>=limit.threshold;
        const broke=!!reset&&present(state);
        someBreak||=broke;
        allBreak&&=broke;
        const contacts=reset?0:total,expires=reset?null:state.expires;
        next.set(expires+':'+contacts,{expires,contacts});
        if(reset)break;
      }
    }
    states=[...next.values()];
    if(allBreak)breaks.push(time);
    else if(someBreak)uncertainBreaks=true;
  }
  removeDue(end-1);
  return {seconds,gains,ignored,hits,misses,removals,breaks,blocked,cooldown,merged,coincident,unclassified,uncertainBreaks,rate:hits.length/seconds};
}
