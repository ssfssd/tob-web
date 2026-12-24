import {observedTimeList} from './seasonChargeTimeline.js';

// Buff 350 (action 1010), condition 1000040, then 1000069 → Wait → 302.
// All timestamps are seconds from the start, not elapsed times between events.
// Model a single target and independent, non-depleting damage events. The
// actual loss list is for early losses, not the scheduled removal or expiry.
const lifetime=10000, delay=100;
export const BARRIER_CLOCK_FIELDS=Object.freeze({
  mode:{label:'적중 계산',min:0,max:1,integer:true,defaultValue:0,
    choices:[[0,'실제 적중 횟수'],[1,'장벽 획득·피격 시각']]},
  seconds:{label:'계산 구간 (초)',min:.001,max:3600,defaultValue:10},
  acquisition:{label:'장벽 획득 방식',min:0,max:1,integer:true,defaultValue:0,
    choices:[[0,'시각 직접 입력'],[1,'정지 유지 · 0초부터 두건으로만 획득']]},
  gainTimes:{label:'장벽 획득 시도 (초)',times:true,hint:'시작 시 보유했다면 0부터 입력하세요. 예) 0, 0.8, 1.6'},
  damageTimes:{label:'발동 가능한 개별 피격 (초)',times:true,hint:'장벽이 남는 피격만 입력하세요. 각 폭발은 대상 1명에게 적중합니다.'},
  sameTick:{label:'같은 시각에 기록된 중복 피격',min:0,max:1,integer:true,
    choices:[[1,'모두 같은 공격자에게 같은 틱에 피격'],[0,'다른 공격자·다른 틱 또는 확인 불가']]},
  lossTimes:{label:'장벽 조기 소멸 (초, 선택)',times:true,hint:'자동 제거와 10초 만료는 제외합니다.'},
});
const toMs=t=>Math.round(t*1000);
const issue=(field,problem)=>({field,problem:'일반 장벽 폭발 · '+problem});
// The counter (985442) can run on contact before 1000040. Its independent
// removal listener may fire in a different phase. Do not choose an order
// once a break is possible. A fresh interval starts at zero contacts.
function breakLimit(gear,shield,contacts){
  if(!gear||!contacts)return null;
  const {limit,count}=gear;
  if(shield>=limit.roll.max||contacts<count.roll.min)return null;
  if(Number.isInteger(count.value)&&contacts<count.value)return null;
  if(shield>=limit.roll.min&&!Number.isFinite(limit.value))return {...issue('mode','두건의 보호막 기준을 입력하세요.'),roll:limit.roll.key};
  if(shield>=limit.value&&Number.isFinite(limit.value))return null;
  if(!Number.isInteger(count.value))return {...issue('mode','두건의 장벽 파괴 피격 횟수를 입력하세요.'),roll:count.roll.key};
  return issue('mode','두건의 장벽 파괴와 발동 순서 미지원. 실제 적중 횟수로 계산하세요.');
}
export function barrierTimeline(input,headgear,shield) {
  const seconds=input.seconds??BARRIER_CLOCK_FIELDS.seconds.defaultValue;
  const end=toMs(seconds);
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
  const gains=[],hits=[],ignored=[],misses=[],removals=[];
  let expires=null,removeAt=null,merged=0,contacts=0;
  for(const ms of times){
    const group=events.get(ms);
    const time=ms/1000;
    // A queued action looks up the current (350,0) at execution. It does
    // not keep the original instance. Natural expiry belongs to its layer.
    if(removeAt!==null&&removeAt<ms){
      if(expires!==null&&expires>removeAt)removals.push(removeAt/1000);
      expires=removeAt=null;
    }
    if(expires!==null&&expires<ms)expires=null;
    const {gain,hit,loss}=group;
    const due=removeAt===ms||expires===ms;
    // These ties can change the snapshot or the number of hits. Do not
    // resolve them by text order or turn a dropped event into a zero roll.
    if((loss||due)&&(gain||hit&&expires!==null)||gain&&hit&&expires===null)
      return issue('mode',time+'초의 동시 처리 순서 미지원. 실제 적중 횟수로 계산하세요.');
    if(due||loss){
      if(removeAt===ms)removeAt=null;
      expires=null;
    }
    if(gain){
      if(expires!==null)ignored.push(time);
      else {gains.push(time);expires=ms+lifetime;}
    }
    if(hit){
      contacts+=input.sameTick===1?1:hit;
      if(expires===null)misses.push(...Array(hit).fill(time));
      else {
        if(removeAt!==null)return issue('mode',time+'초의 제거 대기 중 중복 발동 미지원. 실제 적중 횟수로 계산하세요.');
        // 1000040 compares a nonzero source entity and world tick. Equal
        // timestamps alone establish neither. Never guess the tick length.
        if(hit>1&&input.sameTick!==1)return issue('sameTick',input.sameTick===0
          ?time+'초의 서로 다른 피격 순서 미지원. 실제 적중 횟수로 계산하세요.'
          :time+'초에 겹친 피격의 공격자와 처리 틱을 확인하세요.');
        const uncertain=breakLimit(headgear,shield,contacts);
        if(uncertain)return uncertain;
        merged+=hit-1;
        hits.push(time);
        removeAt=ms+delay;
      }
    }
  }
  if(removeAt!==null&&removeAt<end&&expires!==null&&expires>removeAt)removals.push(removeAt/1000);
  return {seconds,gains,ignored,hits,misses,removals,merged,rate:hits.length/seconds};
}
