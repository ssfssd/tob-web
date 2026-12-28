import {compareImmolationMeasurement} from './seasonImmolation.js';

const fmt=(n,places=2)=>Number.isFinite(n)?n.toLocaleString('ko-KR',{maximumFractionDigits:places}):'미확인';
const percent=x=>fmt(100*x)+'%';
const damage=n=>fmt(n,0);
const pct=n=>fmt(n)+'%';
const line=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;

export function immolationHeadline(model){
  if(!model)return;
  if(!model.supported)return {label:'화염의 정수 · 적중 추정',value:'입력 확인'};
  if(Number.isFinite(model.dps))
    return {label:model.timed?'화염의 정수 · 60초 평균 추정 DPS':'화염의 정수 · 영약 제외 추정 DPS',value:damage(model.dps)};
  if(Number.isFinite(model.preDps))return {label:'화염의 정수 · 방어 전 추정 DPS',value:damage(model.preDps)};
  return {label:'화염의 정수 · 확인된 중첩의 기본 대미지',value:damage(model.pools.base)};
}

function benchmark(model){
  if(!Number.isFinite(model.dps))return '';
  const timing=(label,key)=>`<label>${label}<input type="text" data-flame-events="${key}" maxlength="100000" placeholder="0.1, 1.3, 2.6"></label>`;
  return `<details class="flame-benchmark" data-role="flame-comparison"><summary>허수아비 실측값과 비교</summary>
    <label>비교 조건<select data-flame-scenario>
      <option value="normal">${model.prepare?'영약과 자동 작열':model.timed?'영약 평균':'영약 미적용'}</option>
      ${model.noCurse?'<option value="noCurse">자동 작열 제외</option>':''}
      ${model.repeated?'<option value="scorch">작열 직접 반복</option>':''}
      ${model.unignited?'<option value="unignited">점화 제외</option>':''}
      ${model.timed?'<option value="off">영약 미적용</option>':''}
    </select></label>
    <label>측정 시간(초)<input type="number" min="1" max="300" step="any" value="60" data-flame-seconds></label>
    <label>게임 표시 기준<select data-flame-kind><option value="dps">평균 DPS</option><option value="total">총 대미지</option></select></label>
    <label>게임 수치<input type="text" maxlength="36" inputmode="decimal" placeholder="숫자 또는 억·조" data-flame-measured></label>
    <details data-role="flame-timing"><summary>영상의 발동 시각 반영 (선택)</summary>
      <p>전투 시작을 0초로 두고 시각을 쉼표로 구분하세요. 비워 둔 항목은 자동 추정합니다.</p>
      ${timing('주 스킬 적중(초)','hits')}
      ${model.timed?model.profile.bottles.map(b=>timing(b.index===1?'기본 약병(초)':'특수 약병(초)',b.index)).join(''):''}
      ${model.prepare||model.repeated?timing('작열(초)','curses'):''}
    </details>
    <output data-role="flame-benchmark" aria-live="polite">같은 대상의 실측값을 입력하세요. 이 비교값은 저장되지 않습니다.</output>
  </details>`;
}

function readTiming(panel,model,scenario,seconds){
  const events={bottles:{}};
  for(const field of panel.querySelectorAll?.('[data-flame-events]')??[]){
    const key=field.dataset.flameEvents;
    field.disabled=key==='curses'?!(scenario==='scorch'||model.prepare&&['normal','unignited'].includes(scenario)):
      key!=='hits'&&scenario==='off';
    if(field.disabled||!field.value.trim())continue;
    const tokens=field.value.trim().split(/\s*,\s*|\s+/u);
    const times=tokens.map(Number);
    if(tokens.length>Math.min(9000,seconds*30)||tokens.some((v,i)=>!/^\d+(?:\.\d+)?$/u.test(v)
      ||!(times[i]<seconds)||i&&times[i]<=times[i-1]))return null;
    if(key==='hits'||key==='curses')events[key]=times;
    else if(key==='1'||key==='2')events.bottles[key]=times;
  }
  return events;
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
    panel.querySelector('output').textContent='0초부터 측정 시간 미만까지 발동 시각을 중복 없이 오름차순으로 입력하세요.';
    return;
  }
  const result=compareImmolationMeasurement(model,measured,seconds,scenario,events);
  panel.querySelector('output').textContent=result
    ?`${fmt(seconds)}초 추정 ${damage(result.estimate)} · 실측 ${damage(result.measured)} DPS · 실측 대비 ${result.difference>0?'+':''}${damage(result.difference)} (${pct(result.percent)})`
      +` · 주 스킬 초당 ${fmt(result.rate)}회 · 적중당 ${damage(result.hit)}`
    :'1~300초와 양수 대미지 수치를 입력하세요. 예시 125.5억';
}

function elixirs(m,esc){
  const {profile:p,timed:t}=m;
  if(!p)return '';
  const bottle=b=>`<li>${b.index===1?'기본':'특수'} 약병 · Lv.${b.level} · ${b.kind==='cast'?'시전 속도':'저항 관통'} ${pct(b.value)}
    <br>초당 충전 ${fmt(b.charge)} · ${b.period?fmt(b.period,3)+'초마다 ':''}${fmt(b.duration)}초 지속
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
  const basis=k.selected?'지정한 중첩':'확인된 최대 중첩';
  const amount=h=>Number.isFinite(h?.dps)?damage(h.dps):'방어 미확인';
  const top=k.canSustain
    ?`<dl>${timed?line('60초 평균',amount(timed)):''}${line('영약 미적용',amount(off))}
      ${m.noCurse?line('자동 작열 제외',amount(m.noCurse)):''}
      ${on?line('영약 활성 · 작열 제외 순간값',amount(on)):''}
      ${m.repeated?line('작열 직접 반복 · 60초',amount(m.repeated)):''}
      ${cursed?line(m.profile?.transfer?'작열 2초 이상 · 준비 효과 포함':'작열 2초 이상 · 활성 구간',amount(cursed)):''}
      ${unignited?line('점화 조건 제외 시',amount(unignited)):''}</dl>`
    :`<p class="flame-warning">${[!k.verifiedTrigger&&'목걸이 발동 옵션 미확인',!k.ready&&'축복 최대치 '+k.total+' / 발동에 필요한 '+k.threshold+'개',k.returnPct<100&&'추가 축복 회복 경로 미확인','지속 DPS 보류'].filter(Boolean).join(' · ')}</p>
      <p>장비·석판이 잘린 경우 최신 로그와 해당 캐릭터의 백업 로그를 함께 선택하세요.</p>`;
  return `<section class="flame-report" data-role="flame-info" tabindex="-1">
    <h3>화염의 정수 <small>Lv.${m.level} · 부분 추정</small></h3>
    ${top}
    <p>${basis} 기준 · 단일 대상 적중${m.ignite?' · 점화 확률 반영':''}${m.magi.length?' · 마령 '+m.magi.length+'종 기본기':''}.
      ${m.prepare?'기본 약병이 활성화된 동안 준비되는 작열을 포함합니다.':'자동 작열은 제외했습니다.'}</p>
    ${k.canSustain&&m.repeated?`<p>작열 반복은 첫 시전부터 ${fmt(m.buffs.cycle)}초마다 직접 시전하고 대상이 범위 안에 머무는 조건입니다. 준비 효과는 제외합니다.</p>`:''}
    ${evidence?`<p data-role="flame-panel">로그의 장비 교체 전 표시 ${damage(evidence)} DPS<br>장비 미리보기 값이라 허수아비 오차율에서 제외했습니다.</p>`:''}
    ${benchmark(m)}
    ${k.canSustain?damageSources(m):''}
    <details data-role="flame-blessings"><summary>축복과 발동 · ${k.applied.Focus} + ${k.applied.Tenacity}중첩</summary>
    <dl>${line('최대치 합계',k.total+' / 필요 '+k.threshold)}
      ${line('집요 · 강건 · 황홀 최대치',k.caps.Focus+' · '+k.caps.Tenacity+' · '+k.caps.Agility)}
      ${line('집요 + 강건 소모',k.consumed+' × '+m.perStack+' = '+damage(x.base))}
      ${line('쿨타임 회복 속도',pct(k.recovery))}${line('시전 후 축복 회복',pct(k.returnPct))}
      ${line('기본 발동 간격',fmt(k.interval)+'초'+(k.verifiedTrigger?'':' (일반 옵션 가정)'))}
      ${k.canSustain?line('초당 평균 발동',fmt((timed??off).rate)+'회'):''}
    </dl></details>
    ${elixirs(m,esc)}
    <details data-role="flame-math"><summary>적중 계산과 제외 항목</summary>
      <dl>${line('연결 보조 반영',m.links.links+'개')}${line('냉기 → 화염 전환','100%')}
        ${line('추가 냉기 · 화염 평균',[x.addedCold,x.addedFire].map(n=>n?damage(n):'미반영').join(' · '))}
        ${line('전환 전 냉기 · 순수 화염',damage(x.fromCold)+' · '+damage(x.fromFire))}
        ${line('냉기 원천에만 적용','×'+fmt(x.coldMore,3))}
        ${line('초과 레벨 대미지','×'+fmt(x.overlevel,3))}${line('주 속성 확인분',pct(x.attributeBonus))}
        ${line('크리티컬 확률 · 대미지',percent(x.critChance)+' · '+pct(x.critDamage))}
        ${line('이중 대미지 확률',percent(x.doubleChance))}
        ${line('크리티컬과 이중 기대 배율','영약 전 ×'+fmt(x.critical,3))}
        ${line('적 아머 · 화염 저항',fmt(t.enemyArmor)+' · '+pct(t.fire))}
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
      <p>공통 대미지 증가는 전환 전후 한 번만 적용합니다. 크리티컬 전용 효과는 크리티컬에만 반영하고 적중 대미지에 이중 대미지 확률을 적용합니다.</p>
      ${Object.keys(m.limits).length?'<p>벨트 중첩은 조건 → 추가 전투 조건 → 벨트 처치 효과에서 변경할 수 있습니다.</p>':''}
      ${m.gaps.length?`<p>미지원·확인 필요</p><ul>${m.gaps.map(t=>'<li>'+esc(t)+'</li>').join('')}</ul>`:''}
      ${m.groups.length?`<p>로그 확인 필요 · ${esc(m.groups.join(' · '))}</p>`:''}
      <p>SS14 타오르는 세계 · 장비 부여 레벨 20 · SS14 스킬 대미지표와 선택한 레벨별 효과</p>
    </details>
  </section>`;
}
