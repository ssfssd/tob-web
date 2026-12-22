import {SS14_FARM as data} from './data/ss14Farm.generated.js';

export const FARM_LIMITS={star:92,main:4};
export const farmClusters=data.clusters.map(([id,name,unlock,type])=>({id,name,unlock,type,points:[]}));
export const farmItems=data.gear.map(([id,name,type,effects])=>({id,name,type,effects}));
export const farmPets=data.pets.map(([id,name,rarity,xdName,ranks,gameIds])=>({id,name,rarity,xdName,ranks,gameIds}));
const gamePets=new Map(farmPets.flatMap(p=>p.gameIds.map(id=>[id,p])));
export const farmPetByGameId=id=>gamePets.get(id);
export const farmTargets=data.targets.map(([id,play,branch,loot,primary,entries])=>({id,play,branch,loot,primary,entries}));
const byId=list=>new Map(list.map(v=>[v.id,v]));
const groups=byId(farmClusters), items=byId(farmItems), pets=byId(farmPets), targets=byId(farmTargets);
const clusterOf=id=>Math.floor(id/100);
const free=node=>data.free.includes(clusterOf(node));
const bypass=30018;
const points=new Map();
for(const [id,x,y,parents,star,main,kind,lines] of data.points){
  const n={id,x,y,parents,star,main,kind:data.names[kind],effects:lines.map(k=>data.descs[k])};
  groups.get(clusterOf(id)).points.push(n);
  points.set(id,n);
}
export const farmPoint=id=>points.get(id);
export const farmItem=id=>items.get(id);
export const farmPet=id=>pets.get(id);
export const farmCluster=id=>groups.get(id);
export const farmTarget=id=>targets.get(id);
export const defaultFarmTarget='outlaw/outlaw/fossil';
export const emptyFarming=()=>({nodes:[],compasses:[0,0,0,0],probe:0,seasonCompass:0,
  pets:[[0,0],[0,0],[0,0]],target:'',gameCode:''});
export function validGameNumber(code){
  return typeof code==='string'&&/^[A-Za-z0-9+/]{22}==$/u.test(code)&&btoa(atob(code))===code;
}
export function farmCost(ids){
  let star=0,main=0;
  for(const id of ids){
    const n=points.get(id);
    if(!n||id%100===0)throw Error('SS14 별무리 노드를 확인하세요.');
    star+=n.star;main+=n.main;
  }
  return {star,main};
}
const unique=ids=>new Set(ids).size===ids.length;
const okItem=(id,type)=>id===0||items.get(id)?.type===type;
function connected(ids){
  const live=new Set(), independent=ids.includes(bypass);
  let size=-1;
  while(size!==live.size){
    size=live.size;
    for(const id of ids){
      if((independent&&free(id))||points.get(id).parents.some(p=>p%100===0||live.has(p)))live.add(id);
    }
  }
  return ids.filter(id=>live.has(id));
}
function checkCosts(ids){
  const {star,main}=farmCost(ids);
  if(star>FARM_LIMITS.star||main>FARM_LIMITS.main)
    throw Error(`포인트가 부족합니다. 스타 ${star}/92 · 메인 ${main}/4`);
}
export function assertFarming(f){
  if(!f||typeof f!=='object'||Array.isArray(f)||Object.keys(f).some(k=>!Object.hasOwn(emptyFarming(),k))||
    !(f.gameCode===''||validGameNumber(f.gameCode))||!(f.target===''||targets.has(f.target)))
    throw Error('파밍 빌드의 코드와 드롭 대상을 확인하세요.');
  if(!Array.isArray(f.nodes)||f.nodes.length>96||!unique(f.nodes))throw Error('중복되거나 잘못된 스타 재능입니다.');
  checkCosts(f.nodes);
  if(connected(f.nodes).length!==f.nodes.length)throw Error('선행 노드가 연결되지 않은 스타 재능이 있습니다.');
  if(!okItem(f.probe,'probe')||!okItem(f.seasonCompass,'season')||!Array.isArray(f.compasses)||
      f.compasses.length!==4||!f.compasses.every(v=>okItem(v,'compass'))||!unique(f.compasses.filter(Boolean)))
    throw Error('나침반 4칸·탐침·시즌 나침반의 종류와 중복을 확인하세요.');
  if(!Array.isArray(f.pets)||f.pets.length!==3||!f.pets.every(pair=>Array.isArray(pair)&&pair.length===2&&
      (pair[0]===0?pair[1]===0:pets.has(pair[0])&&Number.isInteger(pair[1])&&pair[1]>=1&&pair[1]<=6))||
      !unique(f.pets.map(pair=>pair[0]).filter(Boolean)))
    throw Error('드롭 정령의 중복과 승급 단계를 확인하세요.');
  return f;
}
export function validFarming(f){
  try{assertFarming(f);return true;}catch{return false;}
}

// Walk toward a reachable ancestor. A cost of 25 on the main tree must
// count against the regular pool as well as the four main points.
function pathTo(f,id){
  const have=new Set(f.nodes);
  if(free(id)&&have.has(bypass))return [id];
  const queue=[[id]],seen=new Set();
  while(queue.length){
    const path=queue.shift(),end=path.at(-1);
    if(end%100===0||have.has(end))return path.slice(0,-1).reverse();
    if(seen.has(end))continue;
    seen.add(end);
    for(const parent of points.get(end).parents)queue.push([...path,parent]);
  }
  throw Error('시작 노드까지의 연결을 확인하세요.');
}
export function previewFarmNodes(f,id,{clear=false,from=null}={}){
  if(from!==null){
    if(clear||!f.nodes.includes(from)||f.nodes.includes(id))throw Error('이동할 빈 재능을 선택하세요.');
    const released=previewFarmNodes(f,from).next;
    const result=previewFarmNodes(released,id);
    if(result.next.nodes.includes(from))throw Error('기존 재능을 선행 조건으로 쓰지 않는 칸을 선택하세요.');
    return {...result,add:result.next.nodes.filter(n=>!f.nodes.includes(n)),remove:f.nodes.filter(n=>!result.next.nodes.includes(n))};
  }
  if(!Number.isInteger(id)||!points.has(id)||(!clear&&id%100===0))throw Error('편집할 별무리 노드를 선택하세요.');
  const before=f.nodes;
  let after;
  if(clear||before.includes(id)){
    const remaining=before.filter(n=>clear?clusterOf(n)!==clusterOf(id):n!==id);
    const linked=connected(remaining);
    // Losing this specific main node resets all five affected clusters,
    // including paths which could otherwise have reached their roots.
    after=before.includes(bypass)&&!linked.includes(bypass)?linked.filter(n=>!free(n)):linked;
  }else after=[...before,...pathTo(f,id)];
  after.sort((a,b)=>a-b);
  const cost=farmCost(after);
  return {next:{...f,nodes:after},add:after.filter(v=>!before.includes(v)),remove:before.filter(v=>!after.includes(v)),
    ...cost,over:cost.star>FARM_LIMITS.star||cost.main>FARM_LIMITS.main};
}
export function editFarm(f,edit){
  let next=structuredClone(f);
  switch(edit.type){
    case 'node':case 'clear':
      next=previewFarmNodes(f,edit.id,{clear:edit.type==='clear',from:edit.from}).next;break;
    case 'move-pet':case 'move-gear':{
      const slots=edit.type==='move-pet'?next.pets:next.compasses;
      const {from,to}=edit;
      if(![from,to].every(i=>Number.isInteger(i)&&i>=0&&i<slots.length)||from===to||
        !(edit.type==='move-pet'?slots[from][0]:slots[from]))throw Error('옮길 항목과 위치를 확인하세요.');
      [slots[from],slots[to]]=[slots[to],slots[from]];
      break;
    }
    case 'target':next.target=edit.id;break;
    case 'gear':
      if(edit.slot==='probe'||edit.slot==='seasonCompass')next[edit.slot]=edit.id;
      else if(Number.isInteger(edit.slot)&&edit.slot>=0&&edit.slot<4)next.compasses[edit.slot]=edit.id;
      else throw Error('나침반을 넣을 칸을 선택하세요.');
      break;
    case 'pet':
      if(!Number.isInteger(edit.slot)||edit.slot<0||edit.slot>2)throw Error('정령을 넣을 칸을 선택하세요.');
      next.pets[edit.slot]=[edit.id,edit.id?edit.rank:0];break;
    case 'code':next.gameCode=edit.code;break;
    default:throw Error('파밍 편집 항목을 확인하세요.');
  }
  return assertFarming(next);
}

// The status/recommendation is the XD query's summary. Check marks below it
// use the selected rank's matrix. Do not turn either into an expected yield.
export function dropResults(target){
  const t=targets.get(target);
  if(!t)return [];
  const rows=t.entries.map(([id,flags,mask])=>({pet:pets.get(id),status:flags%4,recommended:flags>=4,masks:data.patterns[mask]}));
  return [...rows,...farmPets.filter(p=>!p.xdName).map(p=>({pet:p,status:-1,recommended:false,masks:[]}))];
}
export function dropDetails(row,rank){
  if(!Number.isInteger(rank)||rank<1||rank>6||!row||row.status<0)return [];
  return row.pet.ranks[rank-1].map((idx,i)=>({effect:data.xAffixes[idx],applies:!!(row.masks[rank-1]&(1<<i))}));
}
