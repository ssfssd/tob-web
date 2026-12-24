// One SS14 stone, one charge. The window is [0, seconds). Cast times refer
// to firing the skill, not button-down or the arrival of a delayed hit.
export const timedDemolisher=key=>key==='Leap_Attack'||key==='Frost_Impact';
const priorities=[
  ['freeze','sentry','attack'],['sentry','freeze','attack'],
  ['freeze','attack','sentry'],['sentry','attack','freeze'],
  ['attack','freeze','sentry'],['attack','sentry','freeze'],
];
const names={attack:'공격',freeze:'동결',sentry:'보초병'};
export const chargeEventFields={
  chargeSeconds:{label:'계산 구간 (초)',min:.01,max:3600,defaultValue:10},
  chargeStart:{label:'시작 시 파괴 에너지',min:0,max:1,integer:true,defaultValue:1,
    choices:[[1,'가득 참'],[0,'비어 있음']]},
  attackTimes:{label:'공격 시각 (초)',times:true,allowZero:true,hint:'예시 0, 1.5, 4. 비우면 공격 속도와 시전 배분으로 계산합니다.'},
  freezeTimes:{label:'동결을 건 시각 (초)',times:true,allowZero:true,hint:'충전이 비었을 때만 회복합니다. 회복 후 3초간 재발동하지 않습니다.'},
  sentryTimes:{label:'보초병 스킬 사용 시각 (초)',times:true,allowZero:true,hint:'진형 파괴로 충전을 얻습니다. 재발동 간격은 0.25초입니다.'},
  sentryNear:{label:'보초병과 적의 위치',min:0,max:1,integer:true,defaultValue:0,
    choices:[[0,'적이 보초병에서 멀리 있음'],[1,'적이 보초병 근처에 있음']]},
  extraChargeTimes:{label:'다른 효과로 충전을 얻은 시각 (초)',times:true,allowZero:true,hint:'자연 회복과 위에 입력한 효과는 제외하세요.'},
  chargeOrder:{label:'공격과 추가 충전이 동시에 일어날 때',min:0,max:1,integer:true,
    choices:[[0,'공격 전에 충전'],[1,'공격 후에 충전']]},
  grantOrder:{label:'동결과 보초병 사용이 겹칠 때',min:0,max:1,integer:true,
    choices:[[0,'동결 먼저'],[1,'보초병 먼저']]},
  tripleOrder:{label:'공격·동결·보초병 사용이 겹칠 때',min:0,max:5,integer:true,
    choices:priorities.map((order,i)=>[i,order.map(key=>names[key]).join(' → ')])},
  impactScope:{label:'적중 대미지 계산 범위',min:0,max:1,integer:true,defaultValue:0,
    choices:[[0,'주 대상 1마리'],[1,'같은 방어 조건의 적 합산']]},
  spikeTargets:{label:'각 웨이브에 맞은 적 수',min:1,max:1000,integer:true,defaultValue:2},
  leapCommon:{label:'일반·마법 몬스터 수',min:0,max:1000,integer:true,defaultValue:2},
  leapRare:{label:'희귀 몬스터 수',min:0,max:1000,integer:true,defaultValue:0},
  leapBoss:{label:'보스 수',min:0,max:1000,integer:true,defaultValue:0},
};

export function observedTimeList(value, allowZero = false, allowCoincident = false) {
  if (typeof value !== 'string' || value.length > 4096) return null;
  if (value.trim() === '없음') return [];
  const entries = value.split(',');
  if (entries.length > 100 || entries.some(entry => !/^\s*\d+(?:\.\d{1,3})?\s*$/u.test(entry))) return null;
  const times = entries.map(Number);
  if (times.some(time => time < 0 || (!allowZero && time === 0) || time >= 3600) || (!allowCoincident && new Set(times).size !== times.length)) return null;
  return times.sort((a,b)=>a-b);
}

export const clockEpsilon=1e-9;
const defaultValue=(b,k)=>b[k]??chargeEventFields[k].defaultValue;

export function targetGroup(b){
  const common=defaultValue(b,'leapCommon'),rare=defaultValue(b,'leapRare'),boss=defaultValue(b,'leapBoss');
  return {targets:common+rare+boss,gain:common+rare*2+boss*5};
}

export function chargeTimeline(key,b,interval,rate,maxRate,reasons,formation=false){
  const seconds=defaultValue(b,'chargeSeconds'),start=defaultValue(b,'chargeStart');
  const events=[];
  const add=(times,kind)=>{
    for(const t of times){
      if(t>=seconds){
        reasons.push('공격과 충전 시각은 계산 구간의 종료 시각보다 빨라야 합니다.');
        continue;
      }
      events.push({time:t,kind});
    }
  };
  const read=k=>b[k]===undefined?[]:observedTimeList(b[k],true)??[];
  const specified=b.attackTimes!==undefined;
  const times=read('attackTimes');
  if(specified){
    if(!times.length)reasons.push('공격 시각을 입력하거나 칸을 비워 자동으로 계산하세요.');
    if(times.some((t,i)=>i>0&&t-times[i-1]+.001<1/maxRate))
      reasons.push('공격 간격이 현재 스킬의 최소 공격 간격보다 짧습니다.');
  }else if(Number.isFinite(rate)&&rate>0){
    // Bound work before allocating any events, including for imported builds.
    if(rate*seconds>10000)reasons.push('공격이 1만 회를 넘습니다. 계산 구간을 줄이세요.');
    else for(let i=0;i<rate*seconds-clockEpsilon;i++)times.push(i/rate);
  }
  const freezes=key==='Frost_Impact'?read('freezeTimes'):[];
  const sentries=formation?read('sentryTimes'):[];
  const extras=read('extraChargeTimes');
  if(extras.some(t=>freezes.includes(t)||sentries.includes(t)))reasons.push('충전 시각이 겹칩니다. 한 번 얻은 충전은 한 곳에만 입력하세요.');
  add(times,'attack');
  add(freezes,'freeze');
  add(sentries,'sentry');
  add(extras,'extra');
  // Native recovery is resolved first. Equal player event timestamps have
  // no observable source order, so ask for it only when the two coincide.
  events.sort((a,b)=>a.time-b.time);
  const result={seconds,start,simultaneous:false,attacks:[],gains:[],spent:0,natural:0,frozen:0,extra:0,full:0,cooldown:0,sentry:0,sentryCooldown:0};
  let ready=start===1,next=start?Infinity:interval,nextFreeze=0,nextSentry=0;
  const recover=()=>{
    ready=true;
    next=Infinity;
    result.natural++;
  };
  for(let i=0;i<events.length;){
    const e=events[i];
    if(!ready&&e.time+clockEpsilon>=next)recover();
    let end=i+1;
    while(end<events.length&&events[end].time-e.time<clockEpsilon)end++;
    if(end>i+1){
      const same=events.slice(i,end);
      const eligible=same.filter(x=>!(x.kind==='freeze'&&x.time+clockEpsilon<nextFreeze)
        &&!(x.kind==='sentry'&&x.time+clockEpsilon<nextSentry));
      const attack=eligible.some(x=>x.kind==='attack');
      if(eligible.length>1&&(attack||!ready)){
        const triple=eligible.length===3;
        const field=triple?'tripleOrder':attack?'chargeOrder':'grantOrder';
        if(triple)result.triple=true;
        else if(attack)result.simultaneous=true;
        else result.simultaneousGrants=true;
        if(b[field]===undefined)result.orderPending=true;
        const rank=x=>triple?priorities[b[field]??0].indexOf(x.kind)
          :Number(x.kind===(attack?'attack':'sentry'))*(b[field]===1?-1:1);
        same.sort((a,z)=>rank(a)-rank(z));
      }
      for(const event of same)apply(event,i++);
    }else apply(e,i++);
  }
  function apply(e,index){
    if(e.kind==='attack'){
      result.attacks.push({time:e.time,charged:ready,index});
      if(ready){
        result.spent++;
        next=e.time+interval;
        ready=false;
      }
    }else{
      let status;
      if(e.kind==='sentry'&&e.time+clockEpsilon<nextSentry)status='sentryCooldown';
      else if(e.kind==='freeze'&&e.time+clockEpsilon<nextFreeze)status='cooldown';
      else{
        // The belt checks the interval before granting. Only the skill's
        // freeze graph tests that the pool is below its cap before reuse.
        if(e.kind==='sentry')nextSentry=e.time+.25;
        if(ready)status='full';
        else{
          ready=true;
          next=Infinity;
          status=e.kind==='freeze'?'frozen':e.kind;
          if(e.kind==='freeze')nextFreeze=e.time+3;
        }
      }
      result[status]++;
      result.gains.push({time:e.time,status,index});
    }
  }
  if(result.simultaneous&&b.chargeOrder===undefined){
    reasons.push('공격과 추가 충전이 같은 시각입니다. 어느 쪽이 먼저인지 선택하세요.');
  }
  if(result.simultaneousGrants&&b.grantOrder===undefined||result.triple&&b.tripleOrder===undefined)
    reasons.push('동결과 보초병 사용이 같은 시각입니다. 적용 순서를 선택하세요.');
  if(!ready&&next<seconds-clockEpsilon)recover();
  result.readyAtEnd=ready;
  result.rate=result.attacks.length/seconds;
  if(specified&&maxRate>0)result.useShare=Math.min(100,100*result.rate/maxRate);
  return {timeline:result,share:result.attacks.length?result.spent/result.attacks.length:0,spentPerSecond:result.spent/seconds};
}
