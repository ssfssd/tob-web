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
  return `<details class="flame-benchmark"><summary>허수아비 실측값과 비교</summary>
    <label>비교 조건<select data-flame-scenario>
      <option value="normal">${model.timed?'영약 평균':'영약 미적용'}</option>
      ${model.repeated?'<option value="scorch">작열 직접 반복</option>':''}
      ${model.unignited?'<option value="unignited">점화 제외</option>':''}
      ${model.timed?'<option value="off">영약 미적용</option>':''}
    </select></label>
    <label>측정 시간(초)<input type="number" min="1" max="300" step="any" value="60" data-flame-seconds></label>
    <label>게임 표시 기준<select data-flame-kind><option value="dps">평균 DPS</option><option value="total">총 대미지</option></select></label>
    <label>게임 수치<input type="text" maxlength="36" inputmode="decimal" placeholder="숫자 또는 억·조" data-flame-measured></label>
    <output data-role="flame-benchmark" aria-live="polite">같은 대상의 실측값을 입력하세요. 이 비교값은 저장되지 않습니다.</output>
  </details>`;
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
  const result=compareImmolationMeasurement(model,measured,seconds,scenario);
  panel.querySelector('output').textContent=result
    ?`${fmt(seconds)}초 추정 ${damage(result.estimate)} · 실측 ${damage(result.measured)} DPS · 실측 대비 ${result.difference>0?'+':''}${damage(result.difference)} (${pct(result.percent)})`
    :'1~300초와 양수 대미지 수치를 입력하세요. 예시 125.5억';
}

function elixirs(m){
  const {profile:p,timed:t}=m;
  if(!p)return '';
  const bottle=b=>`<li>${b.index===1?'기본':'특수'} 약병 · Lv.${b.level} · ${b.kind==='cast'?'시전 속도':'저항 관통'} ${pct(b.value)}
    <br>초당 충전 ${fmt(b.charge)} · ${b.period?fmt(b.period,3)+'초마다 ':''}${fmt(b.duration)}초 지속</li>`;
  return `<details data-role="flame-bottles"><summary>리코리스 노트${t?' · 영약 유지 '+percent(t.uptime):''}</summary>
    <ul>${p.bottles.map(bottle).join('')}</ul>
    <dl>${line('영약 효과 증가',pct(p.base))}${p.tailored?line('영약 2개 이하','×1.6'):''}
      ${p.aroma?line('야심가의 아로마',p.aroma.casts+'회마다 '+p.aroma.duration+'초 · +'+pct(p.aroma.effect)):''}
      ${t&&p.aroma?line('강화와 영약이 겹친 시간',fmt(t.activeAroma*t.seconds)+'초'):''}
      ${t?.infiltration?line('화염 침투 유지',percent(t.infiltration)):''}
      ${p.recent?line('최근 시전당 영약 효과',pct(p.recent.per)+' · 최대 '+p.recent.limit+'회'):''}
      ${p.prepare&&p.transfer?line('스멜링 솔트',p.prepare+'초 · 저주 효과 최대 +'+pct(p.transfer.limit)):''}
    </dl>
    <p>${t?'각 약병을 한 번씩 사용한 뒤 처치 없이 충전될 때마다 발동하는 조건입니다. HP 발동 조건을 충족한다고 가정합니다.':'반복 충전을 확인하지 못해 지속 평균에서 약병을 제외했습니다.'}</p>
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
      ${on?line('영약 활성 최고 구간',amount(on)):''}
      ${m.repeated?line('작열 직접 반복 · 60초',amount(m.repeated)):''}
      ${cursed?line(m.profile?.transfer?'작열 2초 이상 · 준비 효과 포함':'작열 2초 이상 · 활성 구간',amount(cursed)):''}
      ${unignited?line('점화 조건 제외 시',amount(unignited)):''}</dl>`
    :`<p class="flame-warning">${[!k.verifiedTrigger&&'목걸이 발동 옵션 미확인',!k.ready&&'축복 최대치 '+k.total+' / 발동에 필요한 '+k.threshold+'개',k.returnPct<100&&'추가 축복 회복 경로 미확인','지속 DPS 보류'].filter(Boolean).join(' · ')}</p>
      <p>장비·석판이 잘린 경우 최신 로그와 해당 캐릭터의 백업 로그를 함께 선택하세요.</p>`;
  return `<section class="flame-report" data-role="flame-info" tabindex="-1">
    <h3>화염의 정수 <small>Lv.${m.level} · 적중 추정</small></h3>
    ${top}
    <p>${basis} 기준 · 한 대상에 매번 적중${t.conversion?' · 점화 유지':''}${m.buffs.magi?' · 마령 '+m.buffs.magi+'종 활성':''}. 기본 추정치에는 작열을 포함하지 않습니다.</p>
    ${k.canSustain&&m.repeated?`<p>작열 반복은 첫 시전부터 ${fmt(m.buffs.cycle)}초마다 직접 시전하고 대상이 범위 안에 머무는 조건입니다. 준비 효과는 제외합니다.</p>`:''}
    ${evidence?`<p data-role="flame-panel">로그의 장비 교체 전 표시 ${damage(evidence)} DPS<br>장비 미리보기 값이라 허수아비 오차율에서 제외했습니다.</p>`:''}
    ${benchmark(m)}
    <details><summary>축복과 발동 · ${k.applied.Focus} + ${k.applied.Tenacity}중첩</summary>
    <dl>${line('최대치 합계',k.total+' / 필요 '+k.threshold)}
      ${line('집요 · 강건 · 황홀 최대치',k.caps.Focus+' · '+k.caps.Tenacity+' · '+k.caps.Agility)}
      ${line('집요 + 강건 소모',k.consumed+' × '+m.perStack+' = '+damage(x.base))}
      ${line('쿨타임 회복 속도',pct(k.recovery))}${line('시전 후 축복 회복',pct(k.returnPct))}
      ${line('기본 발동 간격',fmt(k.interval)+'초'+(k.verifiedTrigger?'':' (일반 옵션 가정)'))}
      ${k.canSustain?line('초당 평균 발동',fmt((timed??off).rate)+'회'):''}
    </dl></details>
    ${elixirs(m)}
    <details><summary>적중 계산과 제외 항목</summary>
      <dl>${line('연결 보조 반영',m.links.links+'개')}${line('냉기 → 화염 전환','100%')}
        ${line('추가 냉기 · 화염 평균',[x.addedCold,x.addedFire].map(n=>n?damage(n):'미반영').join(' · '))}
        ${line('초과 레벨 대미지','×'+fmt(x.overlevel,3))}${line('주 속성 확인분',pct(x.attributeBonus))}
        ${line('크리티컬 확률 · 대미지',percent(x.critChance)+' · '+pct(x.critDamage))}
        ${line('이중 대미지 확률',percent(x.doubleChance))}
        ${line('적 아머 · 화염 저항',fmt(t.enemyArmor)+' · '+pct(t.fire))}
        ${line('심화 수치',fmt(t.affliction))}${t.conversion?line('진실의 불꽃',pct(t.conversion)):''}
        ${t.taken?line('용암 투구',pct(t.taken)):''}
        ${k.canSustain?line('대상 보정 전 DPS',damage(m.preDps)):''}</dl>
      <p>화염의 정수 한 번의 적중을 기준으로 합니다. 마령 자체 공격, 점화 지속 대미지, 전투 중 처치 효과와 이동 시간은 제외합니다.</p>
      ${m.gaps.length?`<p>미지원·확인 필요</p><ul>${m.gaps.map(t=>'<li>'+esc(t)+'</li>').join('')}</ul>`:''}
      ${m.groups.length?`<p>로그 확인 필요 · ${esc(m.groups.join(' · '))}</p>`:''}
      <p>SS14 타오르는 세계 · 장비 부여 레벨 20 · SS14 스킬 대미지표와 선택한 레벨별 효과</p>
    </details>
  </section>`;
}
