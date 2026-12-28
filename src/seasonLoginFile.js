import {parseTree,LOCAL_LOG_MAX_BYTES} from './gameLogSnapshot.js';
import {loginPactHistory,loginOwner} from './seasonLoginPact.js';

function logTime(line){
  const m=/^\[(\d{4})\.(\d\d)\.(\d\d)-(\d\d)\.(\d\d)\.(\d\d):(\d{3})\]/u.exec(line);
  return m?Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6],+m[7]):NaN;
}

// This is the equipment preview's BEFORE value, not a combat measurement.
// Keep it separate from account-wide history and out of the saved document.
function observePreview(session,line){
  const setup=/AttributeMgr:SetPlayerEquipment\(BaseId=(\d{1,9}), GoldId=(\d{1,9}), \d{1,2}\)/u.exec(line);
  if(setup){session.preview={base:setup[1],gold:setup[2],time:logTime(line)};return;}
  const m=/AttributeMgr:Log\(BaseId=(\d{1,9}), GoldId=(\d{1,9})\) DPS:\s*(\d{1,18}(?:\.\d+)?)\s*->\s*\d+(?:\.\d+)?\s*$/u.exec(line);
  if(!m||!session.preview)return;
  const {base,gold,time}=session.preview;
  session.preview=null;
  const elapsed=logTime(line)-time;
  if(m[1]===base&&m[2]===gold&&elapsed>=0&&elapsed<3000&&+m[3]>0&&Number.isFinite(+m[3]))
    session.panelDps=+m[3];
}
// Accept only the initial reset batch. Later equipment changes must never
// turn a login snapshot into a mixture of two different builds.
function observeRefresh(session,line){
  const at=logTime(line);
  if(!(at>=session.time&&at-session.time<=5000))return;
  const reset=/ItemChange@ Reset PageId=(-1|-4|-6)\s*$/u.exec(line);
  const pages=session.pages;
  if(reset){
    const p=reset[1];
    pages[p]=Object.hasOwn(pages,p)?null:{};
    return;
  }
  const m=/ItemChange@ (Add|Update|Delete) Id=(\d{1,9}_[a-f\d-]{20,80})(?: BagNum=\d+)? in PageId=(-1|-4|-6) SlotId=(\d{1,5})(?:\s|$)/iu.exec(line);
  if(!m||!pages[m[3]])return;
  const [,action,id,page,index]=m,slots=pages[page];
  if(action==='Delete'||slots[index]&&slots[index]!==id||Object.keys(slots).length>=128){
    pages[page]=null;return;
  }
  slots[index]=id;
}

// These two adjacent debug blocks have no owner field. Accept a trace only
// if its entire player roster equals this login's refreshed equipped page.
// Keep at most one bounded candidate, and invalidate it on a later partial one.
function observeSkills(session,s,line){
  const match=/\[(Player|Mercenary)SkillDebug\] ([^\r\n]{1,240})\s*$/u.exec(s);
  if(!match){session.trace=null;return;}
  const player=match[1]==='Player',t=session.trace;
  if(!t||t.last+1!==line||player&&t.mercenary.length)
    session.trace={players:[],mercenary:[],last:line,invalid:!player};
  const current=session.trace;
  current.last=line;
  const rows=player?current.players:current.mercenary;
  if(rows.length>=64)current.invalid=true;
  if(!current.invalid)rows.push(match[2].trim());
}

function matchedFollower(session){
  const t=session.trace,page=session.pages[-6];
  if(!t||t.invalid||!page||!page[1]||!Object.keys(page).length)return;
  const equipped=new Set(Object.values(page));
  if(equipped.size!==t.players.length||equipped.size!==Object.keys(page).length)return;
  for(const row of t.players){
    const m=/^ItemId=(\d{1,9}_[a-f\d-]{20,80}) BaseId=(\d{1,9}) PrefixCount=\d{1,2} ModifierCount=\d{1,2}$/iu.exec(row);
    if(!m||parseInt(m[1],10)!==+m[2]||!equipped.delete(m[1]))return;
  }
  const rows=t.mercenary;
  const n=/^SkillItemCount=([12])$/u.exec(rows[0])?.[1];
  if(!n||rows.length!==1+4*n)return;
  const positions=new Set(),instances=new Set(),indices=new Set();
  const flags={beam:false,circle:false};
  for(let i=1;i<rows.length;i+=4){
    const item=/^Index=([01]) SkillPos=(1000[23]) ItemId=(\d{1,9}_[a-f\d-]{20,80}) BaseId=(\d{1,9}) Level=20 PrefixCount=2$/iu.exec(rows[i]);
    if(!item||positions.has(item[2])||instances.has(item[3])||indices.has(item[1])||
      parseInt(item[3],10)!==+item[4]||rows[i+3]!=='ModifierCount=2')return;
    indices.add(item[1]);positions.add(item[2]);instances.add(item[3]);
    const a=/^Prefix\[1\] Id=(\d{1,9})$/u.exec(rows[i+1]),b=/^Prefix\[2\] Id=(\d{1,9})$/u.exec(rows[i+2]);
    if(!a||!b||a[1]===b[1])return;
    const mods=[+a[1],+b[1]];
    if(+item[4]===3970652&&mods.includes(773000011)&&mods.includes(773000044)&&!flags.beam)flags.beam=true;
    else if(+item[4]===3980152&&mods.includes(775000029)&&mods.includes(775000012)&&!flags.circle)flags.circle=true;
    else return;
  }
  return flags;
}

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
  let previousSkills=null;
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
          previousSkills=null;
          if(prior&&!prior.malformed.length){
            history.observe(prior);
            const owner=loginOwner(prior.root),items=Object.values(prior.root.skills?.skills??{});
            if(owner&&items.length<=2048){
              const skills=[];
              for(const [index,id] of Object.entries(last.pages[-6]??{})){
                const hits=items.filter(x=>x.Id===id);
                if(hits.length===1&&Number.isInteger(hits[0].Level)&&parseInt(id,10)===hits[0].BaseId)
                  skills.push({index:Number(index),Id:id,Level:hits[0].Level,BaseId:hits[0].BaseId,
                    ...(hits[0].BaseId===8005?{Prefix:hits[0].Prefix}:{})});
              }
              const follower=matchedFollower(last);
              previousSkills={owner,level:prior.root.player.Level,time:last.time,skills,
                ...(follower?{follower,page:last.pages[-6]}:{})};
            }
          }
        }
        history?.newSession();
        last={line,lines:[],size:0,complete:false,time:logTime(s),pages:{}};
      }else if(last&&!last.complete&&(last.lines.length||s.includes('Socket RecvMessage STT----'))){
        last.complete=true;
      }
      if(last?.complete&&s.includes('ItemChange@'))observeRefresh(last,s);
      if(last?.complete&&s.includes('AttributeMgr:'))observePreview(last,s);
      if(last?.complete&&s.includes('SkillDebug]'))observeSkills(last,s,line);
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
  const same=previousSkills&&previousSkills.owner===loginOwner(parsed.root)&&previousSkills.time<last.time
    &&previousSkills.level<=parsed.root.player.Level;
  const earlier=same?previousSkills.skills:[];
  const currentFollower=loginOwner(parsed.root)&&matchedFollower(last);
  const prior=same&&previousSkills.follower&&!Object.hasOwn(last,'trace')&&last.pages[-6]&&
    Object.keys(last.pages[-6]).length===Object.keys(previousSkills.page).length&&
    Object.entries(previousSkills.page).every(([key,id])=>last.pages[-6][key]===id);
  const flameFollower=currentFollower?{...currentFollower,previous:false}:prior?{...previousSkills.follower,previous:true}:undefined;
  return {...parsed,complete:true,line:last.line,endLine:last.line+last.lines.length,time:last.time,pages:last.pages,
    earlier,flameFollower,...(!flameFollower&&Object.hasOwn(last,'trace')?{unmatchedSkillTrace:true}:{}),panelDps:last.panelDps};
}

export async function scanLogin(file,current,progress){
  const past=loginPactHistory();
  const snapshot=await lastLogin(file,current,past,progress);
  if(!snapshot)return null;
  return {snapshot,history:past.resolve(snapshot)};
}
