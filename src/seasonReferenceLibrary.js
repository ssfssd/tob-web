import {referenceRecords,readReferenceFile,selectReference} from './seasonReferenceInput.js';
import {readReferenceLog} from './seasonReferenceLog.js';
import {referenceFarmLayout,currentFarmPreview} from './seasonFarmCode.js';
import {prepareReferenceCharacter} from './seasonReferenceCharacter.js';
import {shareableSeasonBuild,openSharedSeasonBuild} from './seasonWorkspace.js';
import {assertLocalLogAccess} from './runtimePolicy.js';

// The tab keeps only the same projections as a normal import, never the files,
// profiles, request bodies, account data, or a copy of the log.
function entryOf(record,document) {
  if (record.kind==='farm') return {kind:'farm',preview:referenceFarmLayout(record)};
  const {document:copy,...preview}=prepareReferenceCharacter(record,document);
  return {kind:'character',preview,build:shareableSeasonBuild(copy)};
}

export function lookupReference(library,code,current) {
  const row=library?.entries.get(code);
  if (!row) return null;
  const preview=row.kind==='farm' ? currentFarmPreview(row.preview,current) :
    {...structuredClone(row.preview),document:openSharedSeasonBuild(structuredClone(row.build))};
  if (row.kind==='farm' && code) preview.fromLibrary=true;
  return {kind:row.kind,code,preview};
}

export async function readReferenceLibrary(files,document,{code='',kind,current=()=>true}={}) {
  if (!files.length || files.length>24) throw Error('조회 자료는 한 번에 24개 파일까지 연결할 수 있습니다.');
  const groups=new Map();
  let bytes=0,skipped=0,logs=0;
  function add(row) {
    if (!groups.has(row.code)) groups.set(row.code,[]);
    const group=groups.get(row.code);
    const prior=group.find(r=>!!r.part===!!row.part);
    if (prior) {
      if (JSON.stringify(prior)===JSON.stringify(row)) return;
      throw Error('같은 게임 번호에 서로 다른 자료가 있습니다. 사용할 자료만 선택하세요.');
    }
    bytes+=new TextEncoder().encode(JSON.stringify(row)).length;
    if (bytes>8_000_000 || groups.size>100) throw Error('게임 번호 100개, 조회 본문 합계 8MB까지 연결할 수 있습니다.');
    group.push(row);
  }
  for (const file of files) {
    if (!current()) return null;
    if (/\.log$/iu.test(file?.name)) {
      assertLocalLogAccess();
      if (++logs>4) throw Error('게임 로그는 한 번에 4개까지 연결할 수 있습니다.');
      const report=await readReferenceLog(file,add,current);
      if (!report || !current()) return null;
      skipped+=report.skipped;
    } else {
      for (const row of referenceRecords(await readReferenceFile(file))) add(row);
    }
  }
  if (!current()) return null;
  if (!groups.size) throw Error('번호와 빌드 본문이 함께 기록된 조회 결과가 없습니다. 로그인 정보만으로는 복원할 수 없습니다.');
  if (code && !groups.has(code)) throw Error('선택한 자료에서 입력한 게임 번호를 찾지 못했습니다.');
  if (groups.has('') && groups.size!==1) throw Error('번호가 없는 조회 결과는 한 건씩 열어 주세요.');
  const entries=new Map(),counts={character:0,farm:0,skipped};
  for (const [key,rows] of groups) {
    const record=selectReference(rows,{code:key});
    if ((code===key || groups.size===1) && kind && record.kind!==kind)
      throw Error('파밍 빌드 조회 결과를 선택하세요.');
    entries.set(key,entryOf(record,document));
    counts[record.kind]++;
    if (groups.size>1 && entries.size%4===0) {
      await new Promise(resolve=>setTimeout(resolve,0));
      if (!current()) return null;
    }
  }
  const selected=code || (entries.size===1 ? entries.keys().next().value : null);
  return {entries,counts,selected};
}
