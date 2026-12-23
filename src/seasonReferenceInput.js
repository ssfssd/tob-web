import {validGameNumber} from './seasonFarming.js';

const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const invalid = () => { throw Error('게임에서 조회한 캐릭터 또는 파밍 빌드 JSON을 확인하세요.'); };
export const REFERENCE_BYTES = 2_000_000;

// The two managers use the same bdId format. The view data belongs to
// a particular response, never to a nearby login, slot list or file name.
function envelope(input) {
  if (!record(input)) invalid();
  const request = input.request, msg = input.response ?? input;
  if ((request != null && !record(request)) || !record(msg)) invalid();
  const method = input.method;
  if (method != null && !['GetBDContent','BDQuery','FRQuery','GetBDContentV2','GetBDStrategyV2'].includes(method)) invalid();
  const ids = [input.bdId,request?.bdId,msg.bdId,msg.bdContent?.bdId,msg.bdStrategy?.bdId,msg.strategy?.bdId]
    .filter(id => id !== undefined);
  if (ids.some(id => !validGameNumber(id) || id !== ids[0]))
    throw Error('요청과 조회 결과의 게임 번호가 일치하지 않습니다.');
  if (msg.strategy != null && msg.bdStrategy != null) invalid();
  const strategy = msg.strategy ?? msg.bdStrategy;
  const build = msg.bdContent?.bdData;
  const versions=[input.season,msg.season,msg.bdContent?.season,build?.season].filter(v=>v!==undefined);
  const idsOfSeason=[input.seasonId,msg.seasonId,msg.bdContent?.seasonId,build?.seasonId,
    build?.baseInfo?.SeasonId,build?.baseInfo?.seasonId].filter(v=>v!==undefined);
  if (versions.some(v => !['SS14',14,'14'].includes(v)) || idsOfSeason.some(v=>![1601,'1601'].includes(v)) ||
      build?.version?.isOldSchemeVersion === true)
    throw Error('현재는 SS14 빌드만 가져올 수 있습니다.');
  if (strategy!=null && !record(strategy)) invalid();
  if (method === 'GetBDStrategyV2') {
    if (!ids.length || !record(strategy) || build !== undefined) invalid();
    return {code:ids[0],part:true,strategy,kind:'farm'};
  }
  if (!record(build)) invalid();
  if (['GetBDContent','BDQuery'].includes(method) && request?.type==='BDTypeFR') invalid();
  const isFarm = method === 'FRQuery' || request?.type === 'BDTypeFR' ||
    method === 'GetBDContentV2' || (!method && build.spTalentTree != null);
  if (isFarm && !record(build.spTalentTree)) throw Error('파밍 빌드에 이계 재능 배치가 없습니다.');
  return {code:ids[0] ?? '', kind:isFarm?'farm':'character', seasonKnown:!!(versions.length||idsOfSeason.length),
    build, strategy, method};
}

export function readReferenceJSON(text, {code = '', kind} = {}) {
  if (typeof text !== 'string' || !text.length || text.length > REFERENCE_BYTES ||
      new TextEncoder().encode(text).length > REFERENCE_BYTES) throw Error('2MB 이하의 게임 조회 결과 JSON을 선택하세요.');
  if (code && !validGameNumber(code)) invalid();
  let raw;
  try {
    raw = JSON.parse(text, (key,v) => {
      if (['constructor','__proto__','prototype'].includes(key)) invalid();
      return v;
    });
  } catch { invalid(); }
  const list = Array.isArray(raw) ? raw : [raw];
  if (!list.length || list.length > 100) invalid();
  const records = list.map(envelope);
  const matches = records.filter(r => !r.part && (!code || r.code === code) && (!kind || r.kind === kind));
  if (!matches.length) {
    if (code && !records.some(r=>r.code===code)) throw Error('선택한 자료에서 입력한 게임 번호를 찾지 못했습니다.');
    throw Error(kind==='farm'?'파밍 빌드 조회 결과를 선택하세요.':'빌드 본문과 번호를 확인하세요.');
  }
  if (matches.length !== 1) throw Error('빌드가 여러 개입니다. 번호로 한 건만 골라서 불러오세요.');
  const selected = matches[0];
  const extra = records.filter(r => r.part && r.code === selected.code);
  if (extra.length) {
    if (extra.length !== 1 || selected.method !== 'GetBDContentV2' || selected.strategy != null) invalid();
    selected.strategy = extra[0].strategy;
  }
  return selected;
}

export async function readReferenceFile(file) {
  if (!file || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > REFERENCE_BYTES ||
      !/\.json$/iu.test(file.name)) throw Error('2MB 이하의 게임 조회 결과 JSON 파일을 선택하세요.');
  try { return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()); }
  catch { throw Error('게임 조회 결과 파일을 읽지 못했습니다.'); }
}
