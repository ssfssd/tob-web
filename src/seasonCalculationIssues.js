// Cause classification is presentation/audit metadata only. It cannot turn a
// blocked calculation into a supported one or replace an unknown effect by 0.
export const UNVERIFIED_SUPPORT = '계산 미지원 · ';
// These checks depend on both the main skill and a support. They run after
// binding, so the support's own condition controls cannot mark them invalid.
export const supportInputIssues = new Map([
  ['자폭으로 사라지는 머신 가드만큼 다시 소환할 횟수를 입력하세요.', ['Summon_Machine_Guard_Dead_Silence_Noble','snapshot-2002','summonCastRate']],
  ['보스가 범위 안에 있으면 자극 대상 수를 확인하세요.', ['Summon_Rock_Magus_Clustering_Sand_Magnificent','snapshot-1090']],
  ['궁극기는 성장의 미풍의 비가 된 미풍 특성과 해당 단계의 추억이 필요합니다.', ['Summon_Rock_Magus_Forging_Magnificent','snapshot-1000']],
  ['최근 6초 동안 유지할 수 있는 궁극기 중첩 수를 초과했습니다.', ['Summon_Rock_Magus_Forging_Magnificent','snapshot-1000']],
  ['마령의 크리티컬 대미지와 크리티컬 수치를 확인하세요.', ['Summon_Fire_Magus_Engulfing_Flames_Noble','snapshot-2000','minionCriticalRating']],
  ['화염 마령이 수확할 지속 대미지 스킬을 선택하세요.', ['Summon_Fire_Magus_Engulfing_Flames_Noble','snapshot-1001']],
  ['화염 마령 강화 스킬은 성장치 200 이상을 입력하세요.', ['Summon_Fire_Magus_Aflame_Magnificent','snapshot-1000','growth']],
  ['추가 폭발을 적용할 강화 스킬 시전 횟수를 입력하세요.', ['Summon_Frost_Magus_Ice_Crusher_Magnificent','snapshot-1000','minionEnhancedRate']],
  ['성장 2단계 이전의 강화 스킬 사용 근거가 없습니다.', ['Summon_Frost_Magus_Ice_Crusher_Magnificent','snapshot-1000','growth']],
  ['확산 중인 균열은 파괴 충전 소모를 선택하세요.', ['Groundshaker_Cripple_Noble','snapshot-1000']],
  ['매직 버스트 최대 중첩이 있어야 피니시로 발동할 수 있습니다.', ['Serpent_Beam_Torrent_Noble','snapshot-1000']],
  ['약화 적용에는 매직 버스트 중첩과 대상 적중이 필요합니다.', ['Turmoil_Burst','snapshot-1001']],
  ['일제 사격 적중 수가 발사 수를 초과했습니다.', ['Split_Shot_Volley_Magnificent','snapshot-1001']],
  ['독립 번개 사슬은 첫 타격 적중률을 100%로 선택하세요.', ['Lightning_Shot_Offshoot_Magnificent','snapshot-1000','hitChance']],
  ['여러 고드름의 첫 적중은 적중률 100%에서만 계산합니다.', ['Icebound_Beam_Chilling_Spike_Noble','snapshot-1000','hitChance']],
  ['둔화가 연결된 스킬은 몰락을 부여할 수 없습니다.', ['Passivation','snapshot-1000']],
  ['같은 대상의 점화 중첩 상한을 일치시켜 주세요.', ['Additional_Ignite','snapshot-1060']],
  ['급화에 적용할 점화의 기본 대미지와 유지량을 확인하세요.', ['Hammer_of_Ash_Quickfire_Noble','snapshot-1001']],
  ['급화의 점화 상태가 계산 중인 점화와 다릅니다.', ['Hammer_of_Ash_Quickfire_Noble','snapshot-1001']],
  ['적용 속도가 다른 급화 영역의 선후를 확인할 수 없습니다.', ['Hammer_of_Ash_Quickfire_Noble','snapshot-1000']],
  ['대형 고드름이 적중하는 타격 형태를 선택하세요.', ['Icebound_Beam_Chilling_Spike_Noble','snapshot-1000','hitPhase']],
  ['추가 폭발을 계산하려면 자체 크리티컬 재발동 보조와 적중률을 확인하세요.', ['Fire_Burst_Converge_Noble','snapshot-1000']],
  ['충전 전환 시간과 송곳니 형태가 일치하지 않습니다.', ['Hounds_Fangs_Sharp_Teeth_Magnificent','snapshot-1000','fangForm']],
  ['동결 대상의 첫 슬래시가 적중해야 폭발을 계산할 수 있습니다.', ['Icy_Blade_Quick_Freeze_Magnificent','snapshot-1000','bladeBursts']],
  ['동시 적중 횟수가 최대 중첩과 동결 고드름의 적중 횟수를 초과했습니다.', ['Icebound_Beam_Ring_Blade_Noble','snapshot-2003']],
  ['번개 사슬 적중 횟수가 투사체별 지속 시간을 초과했습니다.', ['Sparkle_Magnetic_Field_Magnificent','snapshot-1003']],
  ['본타와 함께 적중한 추가 고드름 발동 횟수가 본타 적중 수를 초과했습니다.', ['Homing_Frost_Bolt_Deep_Chill_Noble','snapshot-2002']],
  ['실측 추가 몰락이 영역 수와 기본 중첩으로 가능한 범위 또는 최대 중첩을 초과했습니다.', ['Corrosive_Shot_Degeneration_Noble','snapshot-2001']],
  ['실제 생성되는 침식 오브 수를 초과했습니다.', ['Corrosion_Focus_Splash_Noble', 'snapshot-1000']],
  ['현재 전체 소환체 수가 입력한 소환체의 합보다 적습니다.', ['Summon_Erosion_Magus_Wicked_Magnificent', 'snapshot-1000']],
  ['눈보라의 증가 횟수와 적중 웨이브 수를 확인하세요.', ['Carpet_Bombardment', 'snapshot-1000']],
  ['각인된 대상에 닿는 분신 수가 생성 한도를 초과했습니다.', ['Spectral_Slash_Legion_Noble', 'snapshot-1000']],
  ['점화를 유지할 기본 대미지와 실제 공격을 확인하세요.', ['Scorching_Beam_Disintegrate_Noble', 'snapshot-2001']],
  ['여러 스킬의 점화 유지량 합계가 대상별 중첩 한도를 초과합니다.', ['Scorching_Beam_Disintegrate_Noble', 'snapshot-2002']],
  ['점멸 버프가 없으면 같은 적에게 여러 투사체를 적용할 수 없습니다.', ['Corrosive_Throw_Blitz_Strike_Noble', 'snapshot-1000']],
  ['투척 시 대상에 닿는 투사체 수를 선택하세요.', ['Corrosive_Throw_Blitz_Strike_Noble', 'snapshot-1001']],
  ['투척 시 실제로 발사하는 투사체 수를 초과했습니다.', ['Corrosive_Throw_Blitz_Strike_Noble', 'snapshot-1001']],
  ['수량 두 배일 때 적중 수가 기본 적중 수보다 적습니다.', ['Marked_Rain_of_Arrows_Threads_of_Arrows_Noble', 'snapshot-1000']],
]);
// A successful trigger rate is bounded both by the support interval and
// the host. Keep the entered observation intact, with a link back to its slot.
const rateLimits = {
  ultimate: ['궁극기 사용 횟수가 쿨타임 한도를 초과합니다.', ['Summon_Rock_Magus_Forging_Magnificent'],'snapshot-2003'],
  harvest: ['마령의 수확 횟수가 적중 횟수를 초과합니다.', ['Summon_Fire_Magus_Engulfing_Flames_Noble'],'snapshot-2002'],
  spread: ['확산 중인 균열 적중 수가 파괴 충전 한도를 초과합니다.', ['Groundshaker_Cripple_Noble'],'snapshot-2090'],
  serpent: ['피니시 발동 수가 콤보 횟수 또는 매직 버스트 완충 한도를 초과합니다.', ['Serpent_Beam_Torrent_Noble'],'snapshot-2001'],
  frigid: ['초기화 후 시전 횟수가 시전 속도 또는 충전 한도를 초과합니다.', ['Frigid_Transmission_Thin_Ice_Noble'],'snapshot-2001'],
  auto: ['자동 사용 횟수가 현재 공격·시전 속도를 초과합니다.', ['Activation_Medium_Root_Attack','Activation_Medium_Motionless','Activation_Medium_Still_Attack'],'snapshot-2080'],
  burst: ['실제 발동 횟수가 매직 버스트 완충 속도를 초과합니다.', ['Activation_Medium_Burst_Activation'],'snapshot-2080'],
  sentry: ['실제 설치 횟수가 번개의 속박 쿨타임을 초과합니다.', ['Activation_Medium_Sentry'],'snapshot-2080'],
  fissure: ['추가 균열 적중이 시전·파괴 충전 횟수를 초과합니다.', ['Groundshaker_Collapse_Noble'],'snapshot-2000']
};
export function supportRateIssue(kind,limit) {
  // Never suggest a rounded value above the real limit.
  return rateLimits[kind][0]+' 초당 '+Math.floor(limit*1e6+1e-8)/1e6+'회 이하로 입력하세요.';
}
export function supportIssueControls(reason) {
  const fixed=supportInputIssues.get(reason);
  if(fixed)return [[fixed[0]],fixed[1],fixed[2]];
  const rate=Object.values(rateLimits).find(([message])=>reason.startsWith(message+' 초당 '));
  return rate?[rate[1],rate[2]]:null;
}
export const SEASON_ISSUE_LABELS = {
  input: '입력 필요', compatibility: '구성·호환 확인', source: '수치·근거 부족',
  parsing: '효과 문구 해석 필요', integration: '효과 연결 필요', model: '계산 미지원', unresolved: '원인 확인 필요',
};
export function seasonIssueCause(value) {
  const reason = typeof value === 'string' ? value : value?.reason ?? value?.inactiveReason ?? '';
  if (reason.includes(UNVERIFIED_SUPPORT)) return 'source';
  if (supportIssueControls(reason)) return 'input';
  // These describe observed overlap. The word 중복 here is not a duplicate item.
  if (/중복 적중한 추가 유령 칼날 수를 생성 수 안에서 선택하세요|중복 정산된 비율과 1회를 넘는 정산 횟수를 입력하세요/u.test(reason)) return 'input';
  if (/사용자 옵션 \d+: SS14에서 해석할 수 없는 옵션/u.test(reason)) return 'parsing';
  if (/^(?:tlidb-effect-(?:stat|operation)-unmapped|tlidb-condition-input-unmapped|conditional-input-mapping-unavailable|tlidb-per-unit-input-unavailable)$/u.test(reason)) return 'integration';
  if (/^(?:conditional|per-unit|capped)-effect-pattern-unsupported$|^unsupported-numeric-tooltip-clause$|^calculation-mechanic-without-structured-value$/u.test(reason)) return 'parsing';
  if (/^unsupported-nonnumeric-mechanic-or-flavor$|호환 조건·효과 해석 미완료/u.test(reason)) return 'unresolved';
  if (/^range-value-requires-selected-roll$|^attack-base-damage-unavailable$/u.test(reason)) return 'input';
  if (reason === '추가 번개 대미지의 최소·최대 값을 모두 확인하세요.') return 'input';
  if (/^고정 스킬 소모 감소와 소모량 배율·HP 전환의 적용 순서가 미확인입니다\.$|현재 1회 MP·HP 소모를 다시 입력하세요\.$/u.test(reason)) return 'input';
  if (/^동일 지속 스킬의 중첩 구간을 한 번씩만 센 유지율 합계|^같은 지속 스킬의 수확 겹침 비율 합계|^자동 은총에서 (?:동일 지속 스킬의 중첩|동토의 적용 구간).*복합 계산을 켜세요/u.test(reason)) return 'input';
  if (reason === 'added-damage-effectiveness-unavailable' || /이 레벨의 추가 대미지 효율을 확인할 수 없습니다/u.test(reason)) return 'source';
  if (/^spell-base-damage-unavailable$|^level-formula-pattern-unsupported$/u.test(reason)) return 'source';
  if (/^(?:trigger|stacking|skill-support)-runtime-required$|^legendary-runtime-mechanic$/u.test(reason)) return 'model';
  if (/출처 충돌|원문.*충돌|source.*conflict|ss14-level-row-unavailable|레벨.*수치.*(?:없|미확보)|수치.*근거.*미확보|동일.*카드 미확보|원문 미확보|무기의 SS14 기본 물리 대미지가 확인되지 않아/u.test(reason)) return 'source';
  if (/중복 적중.*미지원/u.test(reason)) return 'model';
  if (/호환|장착할 수|중복|상한.*초과|초과.*상한|한도 초과|배치.*(?:범위|충돌)|봉인 합.*초과|시전 (?:MP|HP) 부족|메인 스킬을.*교체|선택 ID를 찾지/u.test(reason)) return 'compatibility';
  if (/입력|선택하세요|확인하세요|값을 선택|범위에서 직접 확인|원문 근거가 바뀌|원문 연결을 다시/u.test(reason)
    && !/미지원|해석.*미완료|계산.*미완료|범위를 벗어났습니다/u.test(reason)) return 'input';
  if (/unsupported|unmapped|unresolved|미지원|미완료|미연결|연결되지 않은 효과|연산 미확인|분리.*필요|별도 계산.*필요/u.test(reason)) return 'model';
  return 'unresolved';
}
export function seasonCalculationIssues(report,metric='fullDps') {
  const groups=new Map();
  for(const reason of new Set(report?.[metric]?.blockers??[])) {
    const cause=seasonIssueCause(reason);
    if(!groups.has(cause))groups.set(cause,{cause,label:SEASON_ISSUE_LABELS[cause],reasons:[]});
    groups.get(cause).reasons.push(reason);
  }
  return [...groups.values()];
}

export function seasonDpsStatusLabel(report) {
  const groups = seasonCalculationIssues(report);
  if (groups.length===1&&groups[0].cause==='source'&&groups[0].reasons.every(r=>String(r).includes(UNVERIFIED_SUPPORT)))return '계산 미지원';
  if (groups.length === 1) return groups[0].label;
  return groups.some(group=>group.cause==='input') ? '입력·효과 확인 필요' : groups.length ? '계산 보류' : '계산 확인 필요';
}

export function seasonPartialDps(report) {
  const dps=report?.fullDps;
  if (!dps || dps.supported || dps.sharedBlockers?.length!==0 ||
      !['ss14-fixed-scenario-full-dps','ss14-observed-elixir-uptime'].includes(dps.scope)) return null;
  const excluded=dps.rows.filter(row=>!row.supported);
  const included=dps.rows.filter(row=>row.supported);
  if (!included.length || !excluded.length || !dps.blockers.length ||
      !excluded.every(row=>row.blockers.length&&row.blockers.every(reason=>reason.includes('미지원')&&seasonIssueCause(reason)==='model')) ||
      !dps.blockers.every(reason=>excluded.some(row=>row.blockers.includes(reason))) ||
      !included.every(row=>Number.isFinite(row.values.dps)&&row.values.dps>=0)) return null;
  return {dps:included.reduce((sum,row)=>sum+row.values.dps,0),excluded};
}

export function seasonPartialDpsReview(document, report) {
  const partial=seasonPartialDps(report);
  if(!partial||!document?.id)return null;
  const build=document.targetBuild, inputs=build.ss14Inputs??{};
  const excluded=partial.excluded.map(({id,rowIndex,blockers})=>{
    const skills=rowIndex<5?build.skills?.active:build.skills?.passive;
    const supports=Object.entries(inputs.supports??{}).filter(([key])=>key.startsWith(`${rowIndex}:`));
    return [rowIndex,id,[...new Set(blockers)].sort(),skills?.[rowIndex%5],supports,
      inputs.dps?.skills?.[rowIndex],inputs.offense?.[rowIndex]];
  });
  const confirmation=JSON.stringify([document.id,report.fullDps.scope,excluded]);
  const exclusionScope=[report.fullDps.scope,excluded.map(([index,id,reasons,skill,supports,dps,offense])=>
    [index,id,reasons,skill,Object.fromEntries(supports),dps,offense])];
  return {...partial,confirmation,exclusionScope};
}

export function compareSeasonPartialDps(before, after, fullComparison, {compareCopy=false}={}) {
  if (fullComparison.encounterMatches !== true) return null;
  const baseline=seasonPartialDpsReview(before.document,before.report);
  const candidate=seasonPartialDpsReview(after.document,after.report);
  if (!baseline || !candidate) return null;
  if (compareCopy ? JSON.stringify(baseline.exclusionScope)!==JSON.stringify(candidate.exclusionScope)
    : baseline.confirmation!==candidate.confirmation) return null;
  const excludedReasons=new Set([
    ...before.report.fullDps.blockers.map(reason=>`기준: ${reason}`),
    ...after.report.fullDps.blockers.map(reason=>`현재: ${reason}`),
  ]);
  if (fullComparison.reasons.some(reason=>!excludedReasons.has(reason))) return null;
  return {confirmation:baseline.confirmation,baseValue:baseline.dps,value:candidate.dps,delta:candidate.dps-baseline.dps};
}
