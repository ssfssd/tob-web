// A log import does not assert that unchanged, unrecorded groups are complete.
export const LOG_REVIEW_GROUPS = { hero: '히어로·특성·추억', talents: '재능·프리즘', pact: '정령·운명', divinity: '석판 배치' };
export const LOGIN_REVIEW_GROUPS = {...LOG_REVIEW_GROUPS, gear:'장비',skills:'스킬·보조'};
// The current rolls and corrosion choices live in SS14 bindings, while
// unequipped inventory has no bearing on reviewing the worn items.
function fingerprint(build,group) {
  if(group==='gear')return JSON.stringify([build.gear?.slots,build.ss14Inputs?.gear]);
  return JSON.stringify([build[group], group === 'hero' ? build.ss14Inputs?.heroTiers : null]);
}
export function sharedLogReview(build) {
  // A stale confirmation may describe gear or another selection the owner
  // has since removed. Only regenerate confirmations for the current build.
  return Object.fromEntries(logReviewRows(build).map(({key,confirmed})=>
    [key,confirmed?fingerprint(build,key):null]));
}
export function validLogReview(value) {
  return value === undefined || value && !Array.isArray(value) && Object.keys(value).every(k => Object.hasOwn(LOGIN_REVIEW_GROUPS, k))
    && Object.values(value).every(v => v === null || typeof v === 'string' && v.length < 200000);
}
export function logReviewRows(build) {
  return Object.entries(build.ss14Inputs?.logReview ?? {}).map(([key, saved]) => ({ key, label: LOGIN_REVIEW_GROUPS[key], confirmed: saved !== null && saved === fingerprint(build, key) }));
}
export function editLogReview(build, key, value) {
  if (!Object.hasOwn(build.ss14Inputs?.logReview ?? {}, key) || ![0, 1].includes(value)) throw new Error('로그에 없는 구성의 확인 항목을 선택하세요.');
  build.ss14Inputs.logReview[key] = value === 1 ? fingerprint(build, key) : null;
}
