// SS14 installed mount 6346940, config_c 1249/1250 → config_char_buff
// 55300–55303. Effects 851405/560655/602222 feed armor/elemental/erosion
// attributes 4001/5741/5401. Values are the level buff at base effect scale.
export const defaultTrainingDummyLevel = 85;
export const trainingDummyLevels = [
  { level: 40, armor: 7321, resistance: 10 },
  { level: 60, armor: 12330, resistance: 15 },
  { level: 75, armor: 18570, resistance: 20 },
  { level: 85, armor: 27270, resistance: 30 },
];

const resistances = ["fire", "cold", "lightning", "erosion"];
export const trainingDummyDefenseFields = ["armor", ...resistances];
export function matchingTrainingDummy(enemy) {
  return trainingDummyLevels.find(row => enemy?.armor === row.armor && resistances.every(key => enemy[key] === row.resistance));
}
export function trainingDummySelection(enemy) {
  const preset=matchingTrainingDummy(enemy);
  if(preset)return String(preset.level);
  return trainingDummyDefenseFields.some(key=>Number.isFinite(enemy?.[key]))?'custom':'';
}

const formatDps = value => value.toLocaleString('ko-KR',{maximumFractionDigits:2});
function dummyChange(value,base) {
  if (!Number.isFinite(value) || !Number.isFinite(base) || base===0) return '';
  const change=(value-base)*100/base;
  const magnitude=Math.abs(change);
  const sign=change>0?'+':change<0?'−':'';
  const percent=magnitude>0 && magnitude<.01 ? '&lt;0.01' : formatDps(magnitude);
  return `<span class="${change>0?'is-increase':change<0?'is-decrease':''}">${sign}${percent}%</span>`;
}

export function renderDummyRows(preview) {
  if (preview.busy) return '<p role="status">허수아비별 DPS 계산 중…</p>';
  const rows=preview.rows.map(({level,armor,resistance,dps,current,error})=>{
    const value=Number.isFinite(dps)?formatDps(dps):error?'계산 오류':'계산 보류';
    return `<button type="button" data-ss14-action="apply-dummy" data-level="${level}"
      ${current?'disabled aria-current="true"':error?'disabled':''}>
      <span><b>${level}레벨</b><small>아머 ${armor.toLocaleString('ko-KR')} · 저항 ${resistance}%</small></span>
      <span><b>${value}</b>${current?'<small>현재 대상</small>':dummyChange(dps,preview.base)}</span>
      ${current?'<i aria-hidden="true">✓</i>':error?'':'<i>적용</i>'}</button>`;
  }).join('');
  const heading=preview.rows.every(r=>r.dps===null&&!r.error)
    ? '전체 DPS 계산 전에도 대상을 선택할 수 있습니다.'
    : preview.flame?'화염의 정수 추정 DPS · 현재 대상 대비'
    : preview.base>0 ? '전체 DPS · 현재 대상 대비' : '전체 DPS';
  return `<p>${heading}</p>${rows}
    <small>선택하면 적 아머와 저항 4종만 바뀝니다.</small>`;
}

export function renderDummyControl(s,button) {
  if (s.pending.size) return '';
  const selection=trainingDummySelection(s.document?.targetBuild?.ss14Inputs?.dps?.enemy);
  const label=selection==='custom'?'직접 설정한 방어':selection?selection+'레벨 허수아비':'대상 방어 미입력';
  const preview=s.dummyPreview;
  const change=s.dummyComparison;
  const shift=change && !preview && String(change.to)===selection && change.after===(change.flame?s.report.immolation?.dps:s.report.fullDps.dps)
    ? `<p class="dummy-shift" data-role="dummy-shift" role="status"><span>${change.from}레벨 대비</span>
       <b>${change.after>change.before?'+':''}${formatDps(change.after-change.before)} DPS</b>${dummyChange(change.after,change.before)}</p>` : '';
  return `<div class="dummy-control" data-role="dummy-control">
    ${button(`<span>${label}</span><b>${preview?'접기':'대상 비교'}</b>`,'toggle-dummies',
      `data-role="dummy-toggle" aria-expanded="${!!preview}" aria-controls="dummy-preview"`)}
    <div id="dummy-preview"${preview?'':' hidden'}>
      <div class="dummy-rows" aria-live="polite">${preview?renderDummyRows(preview):''}</div>
      ${preview?button('방어 수치 직접 입력','result-tab','data-tab="conditions" data-field="dps-input" data-field-key="enemy:armor"'):''}
    </div>${shift}</div>`;
}
export function renderTrainingDummyPicker(enemy) {
  const selected=trainingDummySelection(enemy);
  return `<label>허수아비 방어 적용<select data-role="training-dummy-picker" data-season-edit="dummy-level" aria-label="허수아비 방어 적용">
    <option value=""${selected===''?' selected':''}>방어 수치 미입력</option>
    <option value="custom" disabled${selected==='custom'?' selected':' hidden'}>직접 설정한 방어</option>
    ${trainingDummyLevels.map(({ level, armor, resistance }) =>
      `<option value="${level}"${String(level)===selected?' selected':''}>${level}레벨 · 아머 ${armor.toLocaleString('ko-KR')} · 저항 ${resistance}%</option>`).join('')}
    </select></label><details data-role="training-dummy-rule"><summary>허수아비 방어 기준</summary><p>마을 허수아비의 레벨 효과에 따른 아머와 화염·냉기·번개·부식 저항을 적용합니다. 관통은 계산 시 반영합니다.</p></details>`;
}
