import {assertFarming, emptyFarming, farmItem, farmPetByGameId, farmPoint, validGameNumber} from './seasonFarming.js';
import {readReferenceJSON} from './seasonReferenceInput.js';

const prefix='TOB14-F1.';
const miniOrigin='https://tools.winterer.dev';
const invalid=()=>{throw Error('SS14 파밍 코드나 허공의 성도 배치 링크를 확인하세요.');};
function encodeBytes(bytes){
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/u,'');
}
function bytesOf(code){
  if(!/^[\w-]{1,4096}$/u.test(code))invalid();
  let data;
  try{data=Uint8Array.from(atob(code.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));}
  catch{invalid();}
  if(encodeBytes(data)!==code)invalid();
  return data;
}
export function encodeFarmCode(f){
  const {nodes,compasses,probe,seasonCompass,pets,target,gameCode}=assertFarming(f);
  return prefix+encodeBytes(new TextEncoder().encode(JSON.stringify([nodes,compasses,probe,seasonCompass,pets,target,gameCode])));
}
function decodeTob(code){
  let a;
  try{a=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(bytesOf(code.slice(prefix.length))));}
  catch{invalid();}
  if(!Array.isArray(a)||a.length!==7)invalid();
  const [nodes,compasses,probe,seasonCompass,pets,target,gameCode]=a;
  return assertFarming({nodes,compasses,probe,seasonCompass,pets,target,gameCode});
}

function setItem(f,id,slot){
  const k=farmItem(id)?.type;
  if(k==='probe'&&!f.probe)f.probe=id;
  else if(k==='season'&&!f.seasonCompass)f.seasonCompass=id;
  else if(k==='compass'&&slot>=0&&slot<4&&!f.compasses[slot])f.compasses[slot]=id;
  else invalid();
}
// The chart interchange format is a version followed by length-prefixed
// groups. Character and game farming identifiers never go through this path.
export function readChart(code){
  const bytes=bytesOf(code);
  let at=0;
  function readInt(){
    let v=0;
    for(let shift=0;shift<=14;shift+=7){
      if(at>=bytes.length)invalid();
      const byte=bytes[at++];
      v+=(byte&127)*2**shift;
      if(byte<128){
        if(shift&&byte===0)invalid();
        return v;
      }
    }
    invalid();
  }
  if(readInt()!==1)invalid();
  const f=emptyFarming(), seen=new Set();
  while(at<bytes.length){
    const group=readInt(),count=readInt();
    if(seen.has(group)||!count||count>96)invalid();
    seen.add(group);
    if(group===9000){
      if(count!==5)invalid();
      f.probe=readInt();
      for(let i=0;i<4;i++){
        const id=readInt();
        if(id&&farmItem(id)?.type!=='compass')invalid();
        f.compasses[i]=id;
      }
    }else if(group===9001){
      if(count!==6)invalid();
      f.pets=f.pets.map(()=>[readInt(),readInt()]);
    }else{
      let id=group*100;
      for(let i=0;i<count;i++){
        const delta=readInt();
        if(!delta||Math.floor((id+=delta)/100)!==group)invalid();
        f.nodes.push(id);
      }
    }
  }
  f.nodes.sort((a,b)=>a-b);
  return assertFarming(f);
}
export function miniChartLink(f){
  assertFarming(f);
  // The game has a sixth slot. Do not silently discard it or put it in
  // one of the four ordinary slots when sharing with another tool.
  if(f.seasonCompass)return '';
  const bytes=[1];
  function write(n){
    while(n>=128){bytes.push(n%128+128);n=Math.floor(n/128);}
    bytes.push(n);
  }
  const groups=new Map();
  for(const id of [...f.nodes].sort((a,b)=>a-b)){
    const group=Math.floor(id/100);
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push(id);
  }
  for(const [group,ids] of groups){
    write(group);write(ids.length);
    let base=group*100;
    for(const id of ids){write(id-base);base=id;}
  }
  if(f.probe||f.compasses.some(Boolean))[9000,5,f.probe,...f.compasses].forEach(write);
  if(f.pets.some(([id])=>id))[9001,6,...f.pets.flat()].forEach(write);
  return miniOrigin+'/tli/void/?c='+encodeBytes(bytes);
}

// FarmReferenceMgr.ShowBDByShareCode -> ViewPlayerMgr.CreatePetDatas.
// Join the displayed slot to its own servant. Collection order, combat
// contracts, and unrelated metadata cannot supply either the slot or rank.
function gameDrops(build){
  const contracts=build.featuresInfo?.ContractInfosV2?.ContractDatas;
  if(contracts===undefined)return null;
  if(!Array.isArray(contracts)||contracts.length>6)invalid();
  const pets=emptyFarming().pets, slots=new Set();
  for(const contract of contracts){
    const area=contract?.areaId;
    if(!Number.isInteger(area)||area<1||area>6||slots.has(area))invalid();
    slots.add(area);
    if(area<=3||contract.servantId===0)continue;
    const pet=farmPetByGameId(contract.servantId);
    const servants=build.servantInfo?.viewServants;
    if(!pet||!Array.isArray(servants))throw Error('계약한 드롭 정령을 확인할 수 없습니다. 기존 배치를 유지했습니다.');
    const rows=servants.filter(v=>v?.servantId===contract.servantId);
    const rank=rows[0]?.starLevel;
    if(rows.length!==1||!Number.isInteger(rank)||rank<0||rank>5)
      throw Error('드롭 정령의 승급 단계를 확인할 수 없습니다. 기존 배치를 유지했습니다.');
    const level=build.baseInfo?.Level;
    if(level!==undefined&&(!Number.isInteger(level)||level<60))
      throw Error('드롭 정령은 캐릭터 60레벨부터 장착할 수 있습니다.');
    pets[area-4]=[pet.id,rank+1];
  }
  return [...slots].some(n=>n>=4)?pets:null;
}

// Optional local-only copy of a game response. Keep only validated layout
// fields. Account info, raw messages, unrelated strategies and logs never
// become part of a document, even if pasted with the response.
export function referenceFarmLayout(reference,current=emptyFarming()){
  if(reference.kind!=='farm')invalid();
  const {build,code,seasonKnown}=reference;
  const tree=build?.spTalentTree;
  const strategy=reference.strategy?.content?.strategyDetails;
  if(!Array.isArray(tree?.talentTree)||tree.talentTree.length>200)invalid();
  const f=emptyFarming();
  const seen=new Set();
  for(const item of tree.talentTree){
    if(!Number.isSafeInteger(item?.key)||!farmPoint(item.key)||![0,1].includes(item.value)||seen.has(item.key))invalid();
    seen.add(item.key);
    if(item.value&&item.key%100!==0)f.nodes.push(item.key);
  }
  f.nodes.sort((a,b)=>a-b);
  if(strategy!==undefined&&!Array.isArray(strategy))invalid();
  const gear=strategy?.filter(x=>[12,'BDStrategyType12'].includes(x?.strategyType))??[];
  if(gear.length>1)invalid();
  if(gear.length){
    const text=gear[0].strategyContent;
    if(typeof text!=='string'||!/^(?:\d{1,6}\|){0,5}\d{1,6}\|?$/u.test(text))invalid();
    for(const id of text.split('|').filter(Boolean).map(Number))if(id)setItem(f,id,f.compasses.indexOf(0));
  }
  const drops=gameDrops(build);
  if(drops)f.pets=drops;
  if(code)f.gameCode=code;
  if(tree.seasonTalentTree!=null&&(!Array.isArray(tree.seasonTalentTree)||tree.seasonTalentTree.length))
    throw Error('별도 시즌 재능이 들어 있어 기존 배치를 유지했습니다.');
  const note=['이계 재능',gear.length?'나침반':'',drops?'드롭 정령':''].filter(Boolean).join('·')+' 적용';
  const keep=[gear.length?'':'나침반',drops?'':'드롭 정령'].filter(Boolean).join('·');
  return currentFarmPreview({value:f,label:'게임 파밍 데이터',copyOnly:true,seasonKnown,
    keepGear:!gear.length,keepPets:!drops,
    note:note+(keep?' · '+keep+' 기존 선택 유지':'')},current);
}

// An indexed response can be opened under a different build later in the tab.
// Only fields absent in the response may inherit the current selection.
export function currentFarmPreview(source,current=emptyFarming()){
  const preview=structuredClone(source);
  const value=preview.value;
  value.target=current.target;
  if(preview.keepGear){
    value.compasses=[...current.compasses];
    value.probe=current.probe;
    value.seasonCompass=current.seasonCompass;
  }
  if(preview.keepPets)value.pets=structuredClone(current.pets);
  assertFarming(value);
  return preview;
}
export function parseFarmInput(raw,current=emptyFarming()){
  if(typeof raw!=='string'||raw.length>2000000)invalid();
  let code=raw.trim();
  if(validGameNumber(code))return {value:{...current,gameCode:code},label:'인게임 파밍 코드',reference:true,
    note:'게임 조회용 번호만 연결합니다. 재능·나침반·정령은 그대로 유지됩니다.'};
  if(code.startsWith(prefix))return {value:decodeTob(code),label:'TOB 파밍 빌드'};
  if(code.startsWith('{')){
    let value;
    try{value=JSON.parse(code);}catch{invalid();}
    if(value?.ok===true&&typeof value?.item?.code==='string')code=value.item.code;
    else return referenceFarmLayout(readReferenceJSON(code,{kind:'farm'}),current);
  }
  if(code.startsWith('[')){
    return referenceFarmLayout(readReferenceJSON(code,{kind:'farm'}),current);
  }
  if(code.startsWith('https://')){
    const u=URL.parse(code);
    if(!u||u.origin!==miniOrigin||u.username||u.password||u.pathname!=='/tli/void/')invalid();
    const s=u.searchParams.get('s');
    if(s&&u.searchParams.getAll('s').length===1&&/^[\w-]{1,40}$/u.test(s)&&!u.searchParams.has('c'))
      return {label:'미니토치 공유 글',link:miniOrigin+'/tli/void/?s='+s,
        note:'공유 글에는 배치가 없습니다. 미니토치에서 내 연습판으로 가져온 뒤 배치 링크를 복사하세요.'};
    if(u.searchParams.getAll('c').length!==1||u.searchParams.has('s'))invalid();
    code=u.searchParams.get('c');
  }
  return {label:'허공의 성도 배치',value:readChart(code)};
}
