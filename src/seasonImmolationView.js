import {compareImmolationMeasurement,forecastImmolation} from './seasonImmolation.js';
import {flamePanelStats,flameDamageSources} from './seasonFlamePanel.js';
import {supportsFlameReference} from './seasonFlameReference.js';
import {CIRCLE_PERIOD,BLACK_HOLE,BURST,initialSkill} from './seasonFlameFollower.js';
import {CHANT_MORE} from './seasonFlameEstimates.js';

const fmt=(n,places=2)=>Number.isFinite(n)?n.toLocaleString('ko-KR',{maximumFractionDigits:places}):'미확인';
const percent=x=>fmt(100*x)+'%';
const damage=n=>fmt(n,0);
const pct=n=>fmt(n)+'%';
const points=n=>(n>0?'+':'')+fmt(n)+'%p';
const line=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;

export function immolationHeadline(model){
  if(!model)return;
  if(!model.supported)return {label:'화염의 정수 · 적중 추정',value:'입력 확인'};
  if(Number.isFinite(model.dps)){
    const period=model.timed?'60초 평균':'영약 제외';
    return {label:'화염의 정수 · '+period+(model.panel?' · 정보창 반영':'')+' 추정 DPS',value:damage(model.dps)};
  }
  if(Number.isFinite(model.preDps))return {label:'화염의 정수 · 방어 전 추정 DPS',value:damage(model.preDps)};
  return {label:'화염의 정수 · 확인된 중첩의 기본 대미지',value:damage(model.pools.base)};
}

function automaticStats(m){
  const {buffs:b,pools:x,estimates:e={}}=m;
  const choice=(key,label)=>`<div><dt><label for="flame-${key}">${label}</label></dt><dd>
    <select id="flame-${key}" data-season-edit="flame-estimate" data-key="${key}">
      <option value="1"${e[key]?' selected':''}>추정 적용</option><option value="0"${!e[key]?' selected':''}>제외</option>
    </select></dd></div>`;
  const cast=elixir=>pct(x.rateBonus+elixir)+' · '+fmt((1+(x.rateBonus+elixir)/100)*x.rateMore)+'회/초';
  const origin=b.fireScale||b.thunderScale;
  return `<details data-role="flame-auto"><summary>자동 계산${origin?' · 근원 '+percent(b.originScale-1):''} · 크리티컬 ${percent(x.critChance)} · 시전 별도 ${percent(x.rateMore-1)}</summary>
    <dl>
      ${e.prism!==undefined?choice('prism','기록이 잘린 재능 2칸'):''}
      ${e.chant!==undefined?choice('chant','정복의 노래 · 주술 과격'):''}
      ${e.chant?`<div><dt><label for="flame-initial">추종자 초기 스킬</label></dt><dd>
        <select id="flame-initial" data-season-edit="flame-estimate" data-key="initial">
          ${['제외','블랙홀3 · 기본 효과만','블랙홀3 · 위엄과 무장 해제'].map((label,i)=>
            '<option value="'+i+'"'+(initialSkill(e)===i?' selected':'')+'>'+label+'</option>').reverse().join('')}
        </select></dd></div>`:''}
    </dl>
    ${e.prism!==undefined?'<p>마법사 보드 끝의 두 칸은 로그에서 잘렸습니다. 추정 적용 시 프리즘 범위 안의 두 칸을 활성화해 근원과 연약을 계산합니다. 실제 보드에 포인트를 추가하지 않으며 두 칸 중 하나를 직접 찍으면 추정을 해제합니다.</p>':''}
    ${e.chant!==undefined?'<p>로그에 있는 두 장착 스킬로 이슈타르를 추정했습니다. 초기 스킬과 옵션은 로그에서 확인되지 않습니다. 정복의 노래를 적용하면 주술 과격으로 시전 속도와 주술 대미지가 각각 별도 +'+pct(CHANT_MORE)+' 증가합니다.</p>':''}
    <dl>
      ${b.prismExtra?line('프리즘 추가 추정','+'+pct(b.prismExtra)):''}
      ${origin?line('공통 근원 증가 · 추가 배율',pct(b.originIncrease)+' · ×'+fmt(b.originMore)):''}
      ${b.fireScale?line('화염의 영혼 · 크리티컬','×'+fmt(b.fireScale,4)+' · +'+fmt(b.crit)):''}
      ${b.thunderScale?line('번개의 영혼 · 시전 속도','×'+fmt(b.thunderScale,4)+' · +'+pct(b.cast)):''}
      ${line('주술 크리티컬 수치 · 확률',fmt(x.critRating)+' · '+percent(x.critChance))}
      ${line('시전 속도 추가 보너스',percent(x.rateMore-1))}
      ${line('영약 전 시전 속도',cast(0))}
      ${m.on?.elixir.cast?line('영약 최대 구간 시전 속도',cast(m.on.elixir.cast)):''}
    </dl>
    <p>시전 횟수는 기본 1초 기준입니다. 목걸이는 초당 30프레임 기준으로 간격을 올림합니다. ${m.on?.elixir.cast?'영약 최대 구간':'영약 전'}에는 ${(m.on??m.off).frames}프레임마다 한 번, 초당 ${fmt(30/(m.on??m.off).frames)}회 발동합니다.</p>
  </details>`;
}

function bonusSources(m){
  const {pools:x,target:t,panel}=m;
  const {active,focus,automatic,applied,delta}=flameDamageSources(m);
  const parts=x.damageParts;
  const labels={hero:'히어로·추억',talents:'재능',divinity:'신격 석판',pact:'계약',gear:'장비',focus:'집요 축복 유지',morale:'사기',active:'영약 유지'};
  const rows=o=>Object.entries(o).filter(([,value])=>value).map(([k,v])=>line(labels[k],pct(v))).join('');
  const affliction=t.conversion!=null||t.magma;
  return `<details data-role="flame-bonuses"><summary>대미지 보너스 ${pct(x.genericIncrease+active)}${affliction?' · 심화 1포인트당 '+fmt(t.activeEffect??t.effect,4)+'%':''}${panel?' · 정보창 반영':''}</summary>
    <dl>${rows({...parts,active})}
      ${line('대미지 보너스 합계 · 자동',pct(automatic))}
      ${panel?.damage!==undefined?line('정보창과의 차이 · 출처 미확인',points(delta))
        +line('정보창 대미지 보너스 적용',pct(applied)):''}
      ${focus?line('집요한 축복이 없을 때',pct(applied-focus)):''}
    </dl>
    <p>화염과 원소 보너스는 따로 적용합니다. 영약 보너스는 두 병이 겹쳐도 한 번만 더합니다.</p>
    ${affliction?`<dl>${rows(t.effectParts)}
      ${line('심화 효과 증가 합계',pct(t.effectBonus))}
      ${line('심화 별도 배율','×'+fmt(t.effectMore,5))}
      ${line('심화 1포인트당 자동 계산',fmt((1+t.effectBonus/100)*t.effectMore,4)+'%')}
      ${t.activeEffect!==undefined?line('블랙홀3 적용 중',fmt(t.activeEffect,5)+'% · 게임 표시 '+fmt(t.activeEffect,1)+'%'):''}
      ${panel?.affliction!==undefined?line('정보창 심화 효과 적용',fmt(panel.affliction,4)+'%'):''}
    </dl>`:''}
    ${affliction||t.gain?`<dl>
      ${line('기본 초당 심화',fmt(t.idleGain))}
      ${t.loss?line('용암 투구 · 초당 감소',fmt(t.loss)):''}
      ${t.recentGain?line('적중 전 초당 심화',fmt(t.idleGain+t.loss))+line('화염 폭발 · 최근 4초','+'+fmt(t.recentGain)):''}
      ${line('적중 유지 시 초당 심화',fmt(t.gain+t.loss))}
    </dl>`:''}
    ${t.magma?'<p>용암 투구의 초당 감소량에는 심화 효과 증가분만 사용합니다. 별도 배율은 1포인트당 효과에 적용합니다.</p>':''}
  </details>`;
}

function damageState(model){
  const {focus}=flameDamageSources(model);
  if(!focus)return '';
  return `<label>대미지 보너스 확인 시점<select data-flame-stat="damageState">
    <option value="0">집요한 축복 유지</option>
    <option value="${focus}">집요한 축복 없음 (전투 시 +${fmt(focus)}%p)</option>
  </select></label>`;
}

function benchmark(model){
  if(!Number.isFinite(model.dps))return '';
  const labels={damage:'대미지 보너스',origin:'마령의 근원 효과',crit:'주술 크리티컬 확률',castMore:'시전 속도 추가 보너스',affliction:'심화 1포인트당 효과'};
  const stats=Object.entries(flamePanelStats(model)).map(([key,n])=>
    `<label>${labels[key]} (%)<input type="text" inputmode="decimal" maxlength="12" data-flame-stat="${key}" placeholder="${model.panel?.[key]!==undefined?'적용 중':'자동'} ${fmt(n,4)}"></label>`).join('');
  const timing=(label,key)=>`<label>${label}<input type="text" data-flame-events="${key}" maxlength="100000" placeholder="0.1, 1.3, 2.6"></label>`;
  return `<details class="flame-benchmark" data-role="flame-comparison"><summary>허수아비 실측값과 비교</summary>
    <label>비교 조건<select data-flame-scenario>
      <option value="normal">${model.prepare?'영약과 자동 작열':model.timed?'영약 평균':'영약 미적용'}</option>
      ${model.noCurse?'<option value="noCurse">자동 작열 제외</option>':''}
      ${model.follower?'<option value="noFollower">추종자 효과 제외</option>':''}
      ${model.repeated?'<option value="scorch">작열 직접 반복</option>':''}
      ${model.unignited?'<option value="unignited">점화 제외</option>':''}
      ${model.timed?'<option value="off">영약 미적용</option>':''}
    </select></label>
    <label>측정 시간(초)<input type="number" min="1" max="300" step="any" value="60" data-flame-seconds></label>
    <label>게임 표시 기준<select data-flame-kind><option value="dps">평균 DPS</option><option value="total">총 대미지</option></select></label>
    <label>게임 수치<input type="text" maxlength="36" inputmode="decimal" placeholder="숫자 또는 억·조" data-flame-measured></label>
    <details data-role="flame-panel-stats"><summary>정보창 수치로 다시 계산 (선택)</summary>
      <p>화염의 정수 정보창의 ‘대미지 보너스’를 입력하세요. ${model.timed?'영약 효과가 반영된 수치를 사용하세요. ':''}${model.pools.damageParts.focus?'집요한 축복이 없을 때 확인했다면 아래에서 선택하세요. ':''}자동 계산과의 차이는 이 빌드의 공통 보너스로 추정합니다. 나머지 항목은 전투 중 수치를 사용하세요.</p>
      ${damageState(model)}
      ${stats}
      <button type="button" data-ss14-action="flame-panel-pin">이 빌드에 ${model.target.magma||model.target.conversion!=null?'대미지·심화':'대미지'} 적용</button>
      <p>대미지 보너스와 심화 효과만 개인 빌드와 JSON에 남습니다. 공유 코드에는 포함되지 않으며, 장비·재능 등 구성이 바뀌면 해제됩니다. 실측 DPS는 비교에만 씁니다.</p>
    </details>
    <details data-role="flame-timing"><summary>영상의 발동 시각 반영 (선택)</summary>
      <p>시각을 초 단위로 쉼표로 구분하세요. 측정 전에 사용한 약병과 작열은 −30초까지 음수로 입력할 수 있습니다. 빈 항목은 자동 추정합니다.</p>
      ${timing('주 스킬 적중(초)','hits')}
      ${model.timed?model.profile.bottles.map(b=>timing(b.index===1?'기본 약병(초)':'특수 약병(초)',b.index)).join(''):''}
      ${model.prepare||model.repeated?timing('작열(초)','curses'):''}
      ${model.follower?.beam?timing('천둥 광선 적중(초)','beam'):''}
      ${model.follower?.circle?timing('비밀의 기원 확산 획득(초)','spread'):''}
    </details>
    <output data-role="flame-benchmark" aria-live="polite">같은 대상의 실측값을 입력하세요. 이 비교값은 저장되지 않습니다.</output>
  </details>`;
}

function readTiming(panel,model,scenario,seconds){
  const events={bottles:{}};
  for(const field of panel.querySelectorAll?.('[data-flame-events]')??[]){
    const key=field.dataset.flameEvents;
    const companion=key==='beam'||key==='spread';
    field.disabled=companion?scenario==='noFollower':key==='curses'?!(scenario==='scorch'||model.prepare&&['normal','unignited','noFollower'].includes(scenario)):
      key!=='hits'&&scenario==='off';
    if(field.disabled||!field.value.trim())continue;
    const tokens=field.value.trim().split(/\s*,\s*|\s+/u);
    const times=tokens.map(Number);
    const earliest=['1','2','curses'].includes(key)?-30:0;
    if(tokens.length>Math.min(earliest?6000:9000,(seconds-earliest)*30)||tokens.some((v,i)=>!/^-?\d+(?:\.\d+)?$/u.test(v)
      ||times[i]<earliest||!(times[i]<seconds)||i&&(companion?times[i]<times[i-1]:times[i]<=times[i-1])))return null;
    if(times[0]<0)events.warmup=true;
    if(key==='hits'||key==='curses'||companion)events[key]=times;
    else if(key==='1'||key==='2')events.bottles[key]=times;
  }
  return events;
}

export function readFlameStats(panel){
  const stats={};
  let missing=0;
  for(const field of panel.querySelectorAll?.('[data-flame-stat]')??[]){
    const key=field.dataset.flameStat;
    if(!key||!field.value.trim())continue;
    if(key==='damageState'){missing=Number(field.value);continue;}
    const raw=field.value.trim().replace(/%$/u,'').trim();
    stats[key]=/^\d+(?:\.\d+)?$/u.test(raw)?Number(raw):NaN;
  }
  if(stats.damage!==undefined){
    const value=stats.damage+missing;
    stats.damage=missing>=0&&value<=10000?value:NaN;
  }
  return stats;
}

function spreadSummary(result){
  if(result.spreadCapAt===undefined)return '';
  const burst=result.burstCount===undefined?'':' · 매직 버스트 '+result.burstCount+'회';
  const first=result.spreadCapAt===null?'미도달':fmt(result.spreadCapAt)+'초';
  return burst+' · 확산 평균 '+fmt(result.spreadStacks)+'중첩 · 첫 4중첩 '+first
    +' · 4중첩 적중 비율 '+percent(result.spreadCapHits);
}

export function refreshImmolationComparison(input,model){
  const panel=input.closest?.('.flame-benchmark');
  if(!panel)return;
  const raw=panel.querySelector('[data-flame-measured]').value.trim();
  const seconds=Number(panel.querySelector('[data-flame-seconds]').value);
  const scenario=panel.querySelector('[data-flame-scenario]')?.value??'normal';
  const total=panel.querySelector('[data-flame-kind]')?.value==='total';
  const m=/^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*([만억조]?)$/u.exec(raw);
  const units={'':1,만:1e4,억:1e8,조:1e12};
  const measured=m&&Number(m[1].replaceAll(',',''))*units[m[2]]/(total?seconds:1);
  const events=readTiming(panel,model,scenario,seconds);
  if(!events){
    panel.querySelector('output').textContent='측정 종료 전의 발동 시각을 오름차순으로 입력하세요. 약병과 작열만 측정 전 30초까지 허용합니다.';
    return;
  }
  const stats=readFlameStats(panel);
  const hasStats=Object.keys(stats).length>0;
  const automatic=hasStats?forecastImmolation(model,seconds,scenario,events):null;
  if(hasStats)events.panel=stats;
  const result=compareImmolationMeasurement(model,measured,seconds,scenario,events);
  const difference=Number.isFinite(stats.damage)?'전투 중 보너스 '+pct(stats.damage)
    +' (자동 계산과 '+points(stats.damage-flameDamageSources(model).automatic)+') · ':'';
  const prefix=automatic?difference+`${model.panel?'현재 빌드':'자동'} ${damage(automatic.dps)} DPS · 정보창 적용 `:'';
  const estimate=hasStats&&!raw?forecastImmolation(model,seconds,scenario,events):null;
  panel.querySelector('output').textContent=result
    ?prefix+`${fmt(seconds)}초 추정 ${damage(result.estimate)} · 실측 ${damage(result.measured)} DPS · 실측 대비 ${result.difference>0?'+':''}${damage(result.difference)} (${pct(result.percent)})`
      +` · 주 스킬 초당 ${fmt(result.rate)}회 · 적중당 ${damage(result.hit)}`+spreadSummary(result)
    :estimate?prefix+damage(estimate.dps)+' DPS'+spreadSummary(estimate)
    :hasStats&&automatic&&(!raw||measured>0)?'정보창 수치의 범위와 형식을 확인하세요. 크리티컬 확률은 0~100%입니다.'
    :'1~300초와 양수 대미지 수치를 입력하세요. 예시 125.5억';
}

function elixirs(m,esc){
  const {profile:p,timed:t}=m;
  if(!p)return '';
  const bottle=b=>`<li>${b.index===1?'기본':'특수'} 약병 · Lv.${b.level} · ${b.kind==='cast'?'시전 속도':'저항 관통'} ${pct(b.value)}
    <br>초당 충전 ${fmt(b.charge)} · ${b.period?fmt(b.period,3)+'초마다 ':''}${fmt(b.duration,3)}초 지속
    ${b.threshold?'<br>HP '+b.threshold+'% 미만에서 발동 시도'+(b.extraDuration?' · 지속 시간 별도 +'+b.extraDuration+'%':''):''}
    ${b.ingredients.length?'<br>'+b.ingredients.map(i=>esc(i.name)+' '+i.tier+'단계').join(' · '):''}
    ${b.procs?'<br>크리티컬로 초당 '+fmt(b.procs)+'회 충전 발동 추정':''}</li>`;
  return `<details data-role="flame-bottles"><summary>리코리스 노트${t?' · 영약 유지 '+percent(t.uptime):''}</summary>
    <ul>${p.bottles.map(bottle).join('')}</ul>
    <dl>${line('영약 효과 증가',pct(p.base))}${p.tailored?line('영약 2개 이하','×1.6'):''}
      ${p.aroma?line('야심가의 아로마',p.aroma.casts+'회마다 '+p.aroma.duration+'초 · +'+pct(p.aroma.effect)):''}
      ${t&&p.aroma?line('강화와 영약이 겹친 시간',fmt(t.activeAroma*t.seconds)+'초'):''}
      ${t?.infiltration?line('화염 침투 유지',percent(t.infiltration)):''}
      ${p.recent?line('최근 시전당 영약 효과',pct(p.recent.per)+' · 최대 '+p.recent.limit+'회'):''}
      ${p.prepare&&p.transfer?line('스멜링 솔트',p.prepare+'초 · 저주 효과 최대 +'+pct(p.transfer.limit)):''}
      ${m.prepare?line('자동 작열 유지',percent(t.scorch))+line('작열 2초 이후',percent(t.deep)):''}
    </dl>
    <p>${t?'각 약병을 한 번씩 사용한 뒤 처치 없이 충전될 때마다 발동하는 조건입니다. HP 발동 조건을 충족한다고 가정합니다.':'반복 충전을 확인하지 못해 지속 평균에서 약병을 제외했습니다.'}</p>
  </details>`;
}

const beltNames={morale:'영원한 투지',nightmare:'영원한 악몽',reign:'영원의 지배자'};
export function eternityControls(s){
  const m=s.report.immolation;
  if(!m?.supported||!Object.keys(m.limits).length)return '';
  const field=([key,limit])=>`<div><dt><label for="eternity-${key}">${beltNames[key]} (0~${limit})</label></dt>
    <dd><input id="eternity-${key}" type="number" min="0" max="${limit}" step="1" placeholder="0" value="${s.document.targetBuild.ss14Inputs.eternityStacks?.[key]??''}"
      data-role="eternity-${key}" data-season-edit="eternity-stack" data-key="${key}"></dd></div>`;
  return `<details data-role="eternity-controls"><summary>벨트 처치 효과</summary>
    <p>허수아비는 처치가 없어 0으로 시작합니다. 실제 전투에서 획득한 중첩만 입력하세요.</p>
    <dl class="native-condition-values">${Object.entries(m.limits).map(field).join('')}</dl></details>`;
}

function damageSources(m){
  const result=m.timed??m.off,i=m.ignite;
  const elements={cold:'냉기',fire:'화염',lightning:'번개'};
  return `<details data-role="flame-contributions"><summary>항목별 DPS · ${fmt(result.seconds)}초 평균</summary>
    <dl>${line('화염의 정수 적중',damage(result.directDps))}
      ${line('적중 1회 평균',damage(result.hit))}
      ${i?line('점화 지속 대미지',damage(result.igniteDps))+line('점화 유지',percent(result.ignited))
        +line('점화된 적에게 적중',percent(result.ignitedHits)):''}
      ${m.magi.map((unit,j)=>line(elements[unit.type]+' 마령 기본기 · Lv.'+unit.level,damage(result.perMagus[j])+' · 초당 '+fmt(unit.rate)+'회')).join('')}
    </dl>
    ${i?`<p>점화 확률 ${percent(i.chance)} · 미점화 시 ${percent(i.opening)}. ${i.seconds}초 이내 재점화는 지속 시간을 갱신합니다. 점화를 일으킨 첫 타격에는 점화 보너스가 없습니다.</p>`:''}
    ${m.magi.length?'<p>마령은 종류별 한 기가 한 대상에 기본기를 계속 적중시키는 조건입니다. 소환체에 적용되는 속도와 관통만 반영합니다.</p>':''}
  </details>`;
}

export function renderImmolation(s,esc){
  const m=s.report.immolation;
  if(!m||s.pending.size)return '';
  const {marks:k,pools:x,target:t,timed,off,on,cursed,unignited}=m;
  if(!m.supported)return `<p data-role="flame-info">${esc(m.gaps.join(' · '))}</p>`;
  const evidence=s.loginReport?.id===s.document.id?s.loginReport.details?.panelDps:null;
  const canRemember=(m.panel||s.flameBackupId&&s.flameBackupId===s.document?.id)&&supportsFlameReference(s.document?.targetBuild);
  const basis=k.selected?'지정한 중첩':k.returnPct<100?'시전 후 반환 중첩':'확인된 최대 중첩';
  const amount=h=>Number.isFinite(h?.dps)?damage(h.dps):'방어 미확인';
  const top=k.canSustain
    ?`<dl>${timed?line('60초 평균',amount(timed)):''}${line('영약 미적용',amount(off))}
      ${m.noCurse?line('자동 작열 제외',amount(m.noCurse)):''}
      ${m.withoutFollower?line('추종자 효과 제외 · 60초',amount(m.withoutFollower)):''}
      ${on?line('영약 활성 · 작열 제외 순간값',amount(on)):''}
      ${m.repeated?line('작열 직접 반복 · 60초',amount(m.repeated)):''}
      ${cursed?line(m.profile?.transfer?'작열 2초 이상 · 준비 효과 포함':'작열 2초 이상 · 활성 구간',amount(cursed)):''}
      ${unignited?line('점화 조건 제외 시',amount(unignited)):''}</dl>`
    :`<p class="flame-warning">${[!k.verifiedTrigger&&'목걸이 발동 옵션 미확인',!k.ready&&'축복 최대치 '+k.total+' / 발동에 필요한 '+k.threshold+'개',k.unknownRecovery&&'장비의 쿨타임 회복 속도 미확인',k.shortfall&&'지정한 중첩이 반환량을 초과합니다','지속 DPS 보류'].filter(Boolean).join(' · ')}</p>
      <p>장비·석판이 잘린 경우 최신 로그와 해당 캐릭터의 백업 로그를 함께 선택하세요.</p>`;
  return `<section class="flame-report" data-role="flame-info" tabindex="-1">
    <h3>화염의 정수 <small>Lv.${m.level} · 부분 추정</small></h3>
    ${top}
    <p>${basis} 기준 · 단일 대상 적중${m.ignite?' · 점화 확률 반영':''}${m.magi.length?' · 마령 '+m.magi.length+'종 기본기':''}.
      ${m.prepare?'기본 약병이 활성화된 동안 준비되는 작열을 포함합니다.':'자동 작열은 제외했습니다.'}</p>
    ${k.canSustain&&m.repeated?`<p>작열 반복은 첫 시전부터 ${fmt(m.buffs.cycle)}초마다 직접 시전하고 대상이 범위 안에 머무는 조건입니다. 준비 효과는 제외합니다.</p>`:''}
    ${evidence?`<p data-role="flame-panel">로그의 장비 교체 전 표시 ${damage(evidence)} DPS<br>장비 미리보기 값이라 허수아비 오차율에서 제외했습니다.</p>`:''}
    ${s.loginReport?.id===s.document.id&&s.loginReport?.details?.flameBackup?'<p data-role="flame-backup">이 로그인에서 생략된 장비·스킬·석판·계약을 브라우저의 저장 빌드로 복원했습니다.</p>':''}
    ${Object.values(m.estimates??{}).some(Boolean)?'<p class="flame-warning">로그 미기록 효과 추정 중 · 자동 계산에서 개별 해제할 수 있습니다.</p>':''}
    ${automaticStats(m)}
    ${m.panel?`<p data-role="flame-panel-pinned">개인 정보창 반영 중 · ${[m.panel.damage!==undefined?'대미지 '+pct(m.panel.damage):'',m.panel.affliction!==undefined?'심화 '+fmt(m.panel.affliction,4)+'%':''].filter(Boolean).join(' · ')}
      <button type="button" data-ss14-action="flame-panel-clear">자동 계산으로 복원</button></p>`:''}
    ${canRemember||s.hasFlameReference?`
    <details data-role="flame-reference"><summary>같은 로그 다시 불러오기${s.hasFlameReference?' · 기록 1개':''}</summary>
      <p>백업으로 보완한 빌드는 같은 로그인 기록을 다시 열 때 이 브라우저의 저장본에서 누락된 항목을 복원합니다. 저장본을 삭제하거나 구성을 바꾸면 복원하지 않습니다. 원본 로그와 실측 DPS는 저장하지 않습니다.</p>
      ${canRemember?`<p>${m.panel?'히어로·장비·재능·석판·계약·스킬이 일치하면 기억한 정보창 수치를 적용합니다.':'정보창 수치를 고정하지 않고 대미지와 심화를 자동 계산합니다.'}</p>
        <button type="button" data-ss14-action="flame-reference-remember">${m.panel?(s.hasFlameReference?'현재 수치로 기록 교체':'현재 수치 기억하기'):(s.hasFlameReference?'자동 계산 구성으로 교체':'자동 계산 구성 기억하기')}</button>`:''}
      ${s.hasFlameReference?'<button type="button" data-ss14-action="flame-reference-forget">기억한 기록 지우기</button>':''}
    </details>`:''}
    ${bonusSources(m)}
    ${benchmark(m)}
    ${m.follower?`<details data-role="flame-follower"><summary>추종자 효과 · ${m.follower.previous?'이전 접속 기준':'현재 접속 기준'} 추정</summary>
      ${initialSkill(m.estimates)?`<p>초기 스킬 타르타로스: 블랙홀3은 서클 다음에 시전합니다. 쿨타임은 ${BLACK_HOLE.cooldown}초입니다. 고정된 대상이 ${BLACK_HOLE.ground}초간 대미지를 받는 동안 아군의 심화 효과 별도 +${pct(BLACK_HOLE.more)}가 갱신되고 마지막 적중 후 ${BLACK_HOLE.refresh}초 동안 유지됩니다.${m.panel?.affliction!==undefined?' 직접 지정한 심화 효과를 우선합니다.':''}</p>`:''}
      ${initialSkill(m.estimates)===2?`<p>위엄은 ${BLACK_HOLE.radius}m 이내의 대상에게 마비를 걸어 ${BLACK_HOLE.paralysis}초 동안 받는 대미지를 ${pct(BLACK_HOLE.taken)} 늘립니다. 무장 해제 중에는 ${BLACK_HOLE.disarm}초 동안 추종자의 시전 속도가 ${pct(BLACK_HOLE.speed)} 증가합니다.</p>`:''}
      ${m.follower.beam?'<p>타르타로스: 천둥 광선3이 시전마다 한 번 적중한다고 가정합니다. 최근 4초간 최대 2회까지 대상이 받는 주술 대미지에 회당 ×1.05를 적용합니다.</p>':''}
      ${m.follower.circle?'<p>오리진 타르타로스: 시크릿 서클3은 쿨타임 '+fmt(CIRCLE_PERIOD,3)+'초가 지나면 우선 시전한다고 가정합니다. 비밀의 기원 확산은 중첩당 주술 대미지 별도 +14%, 최대 4회이며 각각 8초간 유지됩니다.</p>':''}
      ${m.follower.beam&&m.follower.circle?`<p>서클은 시전으로 확산 1중첩을 줍니다. 범위 안에서 천둥 광선이 매직 버스트 ${BURST.charges}중첩을 소모할 때마다 확산을 1회 더 얻습니다. 획득 확률은 50% × ${BURST.charges}으로 한 번 판정합니다.</p>
        <p>두 스킬 모두 20레벨입니다. 전투 전 충전을 마치고 서클 직후 첫 광선을 쓰는 것으로 추정합니다. 이후 ${BURST.recharge}초마다 충전되면 광선을 우선하며, 시전 중인 스킬은 끝까지 사용합니다. 자동 재시전은 첫 광선과 함께 적중한다고 봅니다.</p>`:''}
      <dl data-role="flame-follower-stacks">
        ${initialSkill(m.estimates)?line('블랙홀3 시전 · 심화 강화 시간', (timed??off).blackHoleCasts+'회 · '+percent((timed??off).blackHoleUptime)):''}
        ${initialSkill(m.estimates)===2?line('마비 유지 시간',percent((timed??off).paralysisUptime)):''}
        ${m.follower.beam?line('적중 시 평균 천둥 광선',fmt((timed??off).beamStacks)+' / 2'):''}
        ${m.follower.circle?line('적중 시 평균 비밀의 기원 확산',fmt((timed??off).spreadStacks)+' / 4'):''}
        ${m.follower.beam&&m.follower.circle?line('매직 버스트 · 60초',(timed??off).burstCount+'회')
          +line('첫 4중첩 추정',(timed??off).spreadCapAt==null?'미도달':fmt((timed??off).spreadCapAt)+'초')
          +line('4중첩 적중 비율',percent((timed??off).spreadCapHits)):''}
      </dl>
      <p>추종자 자체 공격 대미지는 제외합니다. 허수아비 비교에 실제 적중·획득 시각을 입력하면 해당 효과의 자동 추정을 대체합니다. 순간값은 추종자 효과를 제외한 수치입니다.</p>
    </details>`:''}
    ${k.canSustain?damageSources(m):''}
    <details data-role="flame-blessings"><summary>축복과 발동 · ${k.applied.Focus} + ${k.applied.Tenacity}중첩</summary>
    <dl>${line('최대치 합계',k.total+' / 필요 '+k.threshold)}
      ${line('집요 · 강건 · 황홀 최대치',k.caps.Focus+' · '+k.caps.Tenacity+' · '+k.caps.Agility)}
      ${line('집요 + 강건 소모',k.consumed+' × '+m.perStack+' = '+damage(x.base))}
      ${line('공통 쿨타임 회복 속도',pct(k.globalRecovery))}
      ${k.linkedRecovery?line('쿨타임 가속 · 주 스킬만','+'+pct(k.linkedRecovery)):''}
      ${line('화염의 정수 적용 합계',pct(k.recovery))}
      ${line('시전 후 축복 반환',pct(k.returnPct))}
      ${line('집요 · 강건 반환 추정',k.restored.Focus+' · '+k.restored.Tenacity+'중첩')}
      ${k.linkedRecovery?line('보조 제외 시 축복 반환',pct(k.returnWithoutSupport)):''}
      ${k.linkedRecovery?line('보조 제외 시 집요 · 강건',k.withoutSupport.Focus+' · '+k.withoutSupport.Tenacity+'중첩'):''}
      ${line('기본 발동 간격',fmt(k.interval)+'초'+(k.verifiedTrigger?'':' (일반 옵션 가정)'))}
      ${k.canSustain?line('초당 평균 발동',fmt((timed??off).rate)+'회'):''}
    </dl>
    <p>시전할 때마다 집요와 강건의 최대치에 각각 반환율을 곱하고 소수점을 버립니다. 쿨타임 회복 속도가 ${pct(k.fullRecoveryAt)} 이상이면 전부 반환됩니다. 목걸이 발동 간격은 시전 속도로 결정됩니다.</p>
    ${k.linkedRecovery&&k.returnWithoutSupport<100?'<p>보조 없이 축복을 전부 돌려받으려면 공통 쿨타임 회복 속도가 '+pct(k.fullRecoveryAt-k.globalRecovery)+'p 더 필요합니다.</p>':''}
    </details>
    ${elixirs(m,esc)}
    <details data-role="flame-math"><summary>적중 계산과 제외 항목</summary>
      <dl>${line('연결 보조 반영',m.links.links+'개')}${line('냉기 → 화염 전환','100%')}
        ${m.links.fireLevel?line('화염 폭발 · Lv.'+m.links.fireLevel,'화염 대미지 별도 '+pct(m.links.fire)):''}
        ${line('중첩당 추가 냉기 · 화염',[x.addedCold,x.addedFire].map(n=>n?damage(n):'미반영').join(' · '))}
        ${line('냉기 범위 · '+k.consumed+'중첩',x.coldRange.map(damage).join(' ~ '))}
        ${x.addedFire?line('화염 범위 · '+k.consumed+'중첩',x.fireRange.map(damage).join(' ~ ')):''}
        ${line('전환 전 냉기 · 순수 화염',damage(x.fromCold)+' · '+damage(x.fromFire))}
        ${line('냉기 원천에만 적용','×'+fmt(x.coldMore,3))}
        ${line('초과 레벨 대미지','×'+fmt(x.overlevel,3))}${line('주 속성 확인분',pct(x.attributeBonus))}
        ${line('크리티컬 확률 · 대미지',percent(x.critChance)+' · '+pct(x.critDamage))}
        ${line('이중 대미지 확률',percent(x.doubleChance))}
        ${line('크리티컬과 이중 기대 배율','영약 전 ×'+fmt(x.critical,3))}
        ${line('적 아머 · 화염 저항',fmt(t.enemyArmor)+' · '+pct(t.fire))}
        ${t.frail?line('연약 · 첫 적중 이후','받는 주술 대미지 +'+pct(t.frail)):''}
        ${line(t.manual?'직접 지정한 심화':'초기 심화',fmt(t.affliction))}
        ${Number.isFinite(t.affliction)?line('심화 효과 배율','×'+fmt(t.effect,4)):''}
        ${!t.manual&&t.loss?line('적중 유지 시 초당 심화',fmt(t.gain)+' 증가 · '+fmt(-t.loss)+' 감소'):''}
        ${t.conversion?line('진실의 불꽃 · 점화 중',pct(t.conversion)):''}
        ${t.taken?line('용암 투구',pct(t.taken)):''}
        ${k.canSustain?line('적중 DPS · 대상 보정 전',damage(m.preDps)):''}
        ${m.gearAudit.total?line('식별한 장비 옵션',m.gearAudit.known+' / '+m.gearAudit.total):''}
        ${m.gearAudit.incomplete?line('일부 생략 또는 이전 장착 기록',m.gearAudit.incomplete+'개 장비'):''}
        ${m.gearAudit.fixed?line('수치표에서 복원한 고정값',m.gearAudit.fixed+'개'):''}
        ${Object.entries(m.eternal).map(([key,n])=>line(beltNames[key],n+' / '+m.limits[key])).join('')}</dl>
      <p>추가 대미지 효율 100%를 소모한 축복마다 적용하는 추정입니다. 냉기는 화염으로 전환하며, 공통 증가는 한 번만 적용합니다. 중첩 수와 관계없이 적중·크리티컬·이중 대미지는 발동 1회 단위로 계산합니다.</p>
      ${Object.keys(m.limits).length?'<p>벨트 중첩은 조건 → 추가 전투 조건 → 벨트 처치 효과에서 변경할 수 있습니다.</p>':''}
      ${m.gaps.length?`<p>미지원·확인 필요</p><ul>${m.gaps.map(t=>'<li>'+esc(t)+'</li>').join('')}</ul>`:''}
      ${m.groups.length?`<p>로그 확인 필요 · ${esc(m.groups.join(' · '))}</p>`:''}
      <p>SS14 타오르는 세계 · 장비 부여 레벨 20 · SS14 스킬 대미지표와 선택한 레벨별 효과</p>
    </details>
  </section>`;
}
