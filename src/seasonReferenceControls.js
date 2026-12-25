import {RUNTIME_POLICY} from './runtimePolicy.js';

export function referenceStatus(counts,panel,button) {
  const busy=panel?.fileRequest?'<small role="status" data-reading-reference>이 기기에서 조회 자료를 확인 중입니다…</small>':'';
  if (!counts) return busy+'<small>저장한 빌드와 연결한 자료에서만 찾습니다. 게임 서버에는 접속하지 않습니다.</small>';
  const skipped=counts.skipped?' · 불완전한 응답 '+counts.skipped+'건 제외':'';
  return `${busy}<div class="reference-status"><small role="status">이 탭에 연결됨 · 캐릭터 ${counts.character} · 파밍 ${counts.farm}${skipped}</small>
    ${button('자료 연결 해제','disconnect-references')}</div>`;
}

export function referencePicker(kind,busy=false) {
  const logs=RUNTIME_POLICY.allowGameLogs;
  const label=logs?'JSON·로그 연결':(kind==='farm'?'파밍 JSON 열기':'게임 JSON 열기');
  return `<label class="reference-file">${label}<input type="file" multiple accept=".json,application/json${logs?',.log':''}" data-reference-file="${kind}" ${busy?'disabled':''}></label>`;
}
