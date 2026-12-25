import {parseTree} from './gameLogSnapshot.js';
import {assertLocalLogAccess} from './runtimePolicy.js';
import {REFERENCE_BYTES, referenceMethods, referenceRecord} from './seasonReferenceInput.js';

// Look only at received reference replies. Never pair the last request with
// the next profile, login snapshot or an unnumbered reply.
const start = /Socket RecvMessage STT----([A-Za-z0-9]+)----/u;
const boundary = /^\[\d{4}\.\d{2}\.\d{2}-/u;
const limit = 256 * 1024 * 1024;

function fromLua(value, depth=0) {
  if (!value || typeof value !== 'object') return value;
  if (depth>32) throw Error();
  const keys=Object.keys(value);
  if (keys.length && keys.every((key,i)=>key===String(i+1)))
    return keys.map(key=>fromLua(value[key],depth+1));
  for (const key of keys) value[key]=fromLua(value[key],depth+1);
  return value;
}

export async function readReferenceLog(file, accept, current=()=>true) {
  assertLocalLogAccess();
  const sizeError=()=>Error('256MB 이하의 PC 게임 로그를 선택하세요.');
  if (!file || !Number.isSafeInteger(file.size) || file.size<1 || file.size>limit || !/\.log$/iu.test(file.name))
    throw sizeError();
  let block=null, line=0, skipped=0, found=0;
  function finish() {
    const {lines,method}=block;
    block=null;
    let record;
    try {
      const {root,truncated,malformed}=parseTree(lines);
      if (truncated.length || malformed.length) throw Error();
      record=referenceRecord({method,response:fromLua(root)});
      if (!record.code) throw Error();
    } catch {
      ++skipped;
      return;
    }
    accept(record);
    ++found;
  }
  function consume(s) {
    ++line;
    if (s.length>1_000_000) throw sizeError();
    if (boundary.test(s)) {
      if (block) finish();
      const name=start.exec(s)?.[1];
      if (referenceMethods.includes(name)) block={method:name,lines:[],size:0};
    } else if (block && s.trim()) {
      if (!/^[ |]*\+/u.test(s) || (block.size+=s.length)>REFERENCE_BYTES || block.lines.length>=50000) {
        block=null;
        ++skipped;
      } else block.lines.push({text:s.replace(/\r$/u,''),line});
    }
  }
  const reader=file.stream().getReader();
  const decoder=new TextDecoder('utf-8');
  let total=0, tail='';
  try {
    while (current()) {
      const {value,done}=await reader.read();
      if (done) break;
      total+=value.byteLength;
      if (total>limit) throw sizeError();
      const lines=(tail+decoder.decode(value,{stream:true})).split('\n');
      tail=lines.pop();
      if (tail.length>1_000_000) throw sizeError();
      for (const row of lines) consume(row);
    }
    if (!current()) return;
    tail+=decoder.decode();
    if (tail) consume(tail);
    // A live log may still be writing the last response.
    if (block) ++skipped;
    return {found,skipped};
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
