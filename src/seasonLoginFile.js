import {parseTree,LOCAL_LOG_MAX_BYTES} from './gameLogSnapshot.js';
import {loginPactHistory} from './seasonLoginPact.js';

const changedLog=()=>Error('파일을 읽는 중 로그가 바뀌었거나 열 수 없습니다. 게임을 종료한 뒤 같은 로그를 다시 선택하세요.');

// A running game appends to the log. Finish the bounded file read before
// parsing so decoding a long session cannot invalidate later OS reads.
async function* chunks(file) {
  if(typeof file.arrayBuffer==='function'){
    let buffer;
    try{buffer=new Uint8Array(await file.arrayBuffer());}
    catch{throw changedLog();}
    if(buffer.byteLength!==file.size)throw changedLog();
    const size=256*1024;
    for(let i=0;i<buffer.length;i+=size)yield buffer.subarray(i,i+size);
    return;
  }
  const reader=file.stream().getReader();
  try{
    for(;;){
      const part=await reader.read();
      if(part.done)break;
      yield part.value;
    }
  }catch{throw changedLog();}
  finally{
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

// The last login owns the build. Only project earlier, complete responses from
// this same file, and discard their raw trees before reading the next login.
export async function lastLogin(file,current=()=>true,history,progress) {
  if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>LOCAL_LOG_MAX_BYTES)
    throw Error('비어 있지 않은 128MB 이하의 게임 로그를 선택하세요.');
  if(!/\.log$/iu.test(file.name)||typeof file.stream!=='function'&&typeof file.arrayBuffer!=='function')
    throw Error('게임 로그 파일(.log) 하나를 선택하세요.');
  if(!current())return null;
  const decoder=new TextDecoder();
  const tooLarge=()=>Error('로그인 기록이 너무 큽니다. 게임을 다시 시작한 뒤 새 로그를 선택하세요.');
  let last=null,line=0,bytes=0,tail='',section=null,viewReply=false;
  function finishSection(){
    if(!section)return;
    const {lines,kind}=section;
    section=null;
    let parsed;
    try{parsed=parseTree(lines);}catch{return;}
    if(parsed.malformed.length)return;
    if(kind==='view')history.view(parsed);
    else if(!parsed.truncated.some(t=>t.path.includes('dropServantContractData')))history.map(parsed.root.worldInitArgs);
  }
  function readLine(s) {
    ++line;
    if(s.length>1_000_000)throw tooLarge();
    if(/^\[\d{4}\.\d{2}\.\d{2}-/u.test(s)){
      finishSection();
      viewReply=s.includes('Socket RecvMessage STT----ViewPlayer----');
      if(s.includes('Socket RecvMessage STT----GetPlayerData----')){
        if(history&&last?.complete&&last.lines.length){
          let prior;
          try{prior=parseTree(last.lines);}catch{ /* No evidence from a broken response. */ }
          if(prior&&!prior.malformed.length)history.observe(prior);
        }
        history?.newSession();
        last={line,lines:[],size:0,complete:false};
      }else if(last&&!last.complete&&(last.lines.length||s.includes('Socket RecvMessage STT----'))){
        last.complete=true;
      }
      return;
    }
    if(!last||!/^[ |]*\+/u.test(s))return;
    if(last.complete){
      if(!history)return;
      if(/^\+worldInitArgs(?:\+|\s*$)/u.test(s))section={kind:'world',lines:[],size:0};
      if(viewReply&&/^\+playerData(?:\+|\s*$)/u.test(s)){
        section={kind:'view',lines:[],size:0};
        viewReply=false;
      }
      if(section){
        const view=section.kind==='view';
        if((section.size+=s.length)>(view?4000000:512000)||section.lines.length>=(view?25000:4096)||
           s.split(' [',1)[0].split('+').length>64){section=null;return;}
        section.lines.push({text:s.replace(/\r$/u,''),line});
      }
      return;
    }
    if((last.size+=s.length)>24_000_000||last.lines.length>=100_000)throw tooLarge();
    const text=s.replace(/\r$/u,'');
    const branch=text.split(' [',1)[0];
    if(branch.length>2048||branch.split('+').length>64)throw tooLarge();
    last.lines.push({text,line});
  }
  let lastProgress=-1,lastYield=0;
  for await(const part of chunks(file)){
    if(!current())return null;
    bytes+=part.byteLength;
    if(bytes>LOCAL_LOG_MAX_BYTES)throw tooLarge();
    const lines=(tail+decoder.decode(part,{stream:true})).split('\n');
    tail=lines.pop();
    if(tail.length>1_000_000)throw tooLarge();
    for(const text of lines)readLine(text);
    const percent=Math.floor(100*bytes/file.size);
    if(percent!==lastProgress){progress?.(percent);lastProgress=percent;}
    if(typeof window!=='undefined'&&bytes-lastYield>=1024*1024){
      lastYield=bytes;
      await new Promise(resolve=>setTimeout(resolve,0));
    }
  }
  if(!current())return null;
  if(bytes!==file.size)throw changedLog();
  tail+=decoder.decode();
  if(tail)readLine(tail);
  if(!last?.lines.length)throw Error('로그인 기록이 없습니다. 게임에서 설정 → 기타 → 로그 오픈을 켜고 캐릭터에 다시 접속하세요.');
  if(!last.complete)throw Error('마지막 로그인 기록이 끝나지 않았습니다. 접속을 마친 뒤 다시 선택하세요.');
  let parsed;
  try{parsed=parseTree(last.lines);}catch{throw Error('로그인 기록의 형식을 확인할 수 없습니다.');}
  if(parsed.malformed.length)throw Error('마지막 로그인 기록에 중복되거나 잘못된 항목이 있습니다. 다시 접속한 뒤 새 로그를 선택하세요.');
  return {...parsed,complete:true,line:last.line,endLine:last.line+last.lines.length};
}

export async function scanLogin(file,current,progress){
  const past=loginPactHistory();
  const snapshot=await lastLogin(file,current,past,progress);
  if(!snapshot)return null;
  return {snapshot,history:past.resolve(snapshot)};
}
