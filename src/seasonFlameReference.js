import {GRANTED_FLAME} from './seasonCurrentDatabase.js';
import {validFlamePanel} from './seasonFlamePanel.js';
import {loadSeasonWorkspaces,openSharedSeasonBuild,shareableSeasonBuild} from './seasonWorkspace.js';

// One explicitly registered reference per browser. Never carry a measurement
// just because a log has the same skill name, character level or DPS.
const KEY='tob.ss14.flameReference.v1';
const hash=value=>typeof value==='string'&&/^[0-9a-f]{64}$/u.test(value);
const groups=['hero','traits','memories','talents','pact','gear','skills','slates'];
async function digest(text){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
// Compare the unmodified login, including any observed layout and history,
// before looking at the backup. Never persist the parse tree or an item ID.
export async function flameLoginStamp({snapshot,history}){
  if(!globalThis.crypto?.subtle||!snapshot?.pages?.[-1]||!snapshot?.pages?.[-6]||
    !Number.isFinite(snapshot.time)||!snapshot.root?.player?.UserId)return null;
  try{return await digest(JSON.stringify([snapshot,history]));}catch{return null;}
}
function receipt(value){
  if(!hash(value?.stamp)||!hash(value?.signature)||!groups.every(k=>
    Number.isInteger(value.counts?.[k])&&value.counts[k]>=0&&value.counts[k]<=128))return null;
  return {stamp:value.stamp,signature:value.signature,counts:Object.fromEntries(groups.map(k=>[k,value.counts[k]]))};
}
export const supportsFlameReference=build=>build?.patchSnapshot?.season==='SS14'&&build.skills?.active?.[0]?.skillId===GRANTED_FLAME
  &&!!build.ss14Inputs?.gear?.[4]?.logGear&&!!build.ss14Inputs.logReview;

async function signature(build){
  if(!supportsFlameReference(build)||!globalThis.crypto?.subtle)return null;
  const {id,name,calculation,...active}=build;
  const data=structuredClone(active);
  const input=data.ss14Inputs;
  // Inactive configuration copies do not participate in this calculation.
  delete input.configurations;
  delete input.flamePanel;
  for(const prism of data.talents.prismInventory??[])delete prism.createdAt;
  // Imports issue fresh slate IDs. Relabel their references, preserving the
  // actual cell occupancy, affix choices, shapes, rotations and dependencies.
  const ids=new Map();
  for(const board of data.divinity.boards){
    for(const slate of board.slateInventory){
      if(!slate.instanceId||ids.has(slate.instanceId))return null;
      const label='slate:'+ids.size;
      ids.set(slate.instanceId,label);
      slate.instanceId=label;
    }
    for(const cell of board.cells)if(cell?.slateInstanceId){
      if(!ids.has(cell.slateInstanceId))return null;
      cell.slateInstanceId=ids.get(cell.slateInstanceId);
    }
  }
  if(input.slateSelections){
    const entries=Object.entries(input.slateSelections);
    if(entries.some(([key])=>!ids.has(key)))return null;
    input.slateSelections=Object.fromEntries(entries.map(([key,value])=>[ids.get(key),value]));
  }
  const canonical=JSON.stringify(data,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
    ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  return digest(canonical);
}

export function createFlameReference(storage){
  let source=null,version=0;
  function read(){
    try{
      const raw=storage.getItem(KEY);
      if(!raw||raw.length>1024)return null;
      const data=JSON.parse(raw);
      if(!hash(data?.signature))return null;
      if(data.panel!==undefined)return validFlamePanel(data.panel)?data:null;
      return receipt(data.login)?.signature===data.signature&&typeof data.workspace==='string'?data:null;
    }catch{return null;}
  }
  return {
    available:()=>!!read(),
    bind(id,value){source={id,receipt:receipt(value)};return !!source.receipt;},
    async capture(doc,stamp,counts){
      if(!stamp)return null;
      try{return receipt({stamp,signature:await signature(doc.targetBuild),counts});}catch{return null;}
    },
    async recover(stamp,partial){
      const saved=read(),ticket=receipt(saved?.login);
      if(!ticket||ticket.stamp!==stamp||ticket.signature!==saved.signature||typeof saved.workspace!=='string')return null;
      try{
        const original=loadSeasonWorkspaces(storage).documents.find(d=>d.id===saved.workspace);
        if(!original||await signature(original.targetBuild)!==ticket.signature)return null;
        const doc=openSharedSeasonBuild(shareableSeasonBuild(original));
        const verified=await signature(doc.targetBuild);
        const latest=read();
        if(verified!==ticket.signature||latest?.login?.stamp!==stamp||
          latest.signature!==ticket.signature||latest.workspace!==saved.workspace)return null;
        // Explicitly changed local spirit levels must supersede the backup.
        const slots=doc.targetBuild.pact.slots;
        if(partial.pact.slots.some((slot,i)=>slot?.spirit&&(
          slot.spirit.spiritId!==slots[i]?.spirit?.spiritId||slot.spirit.level!==slots[i]?.spirit?.level)))return null;
        return {doc,counts:ticket.counts};
      }catch{return null;}
    },
    async remember(build,current=()=>true,id){
      const token=++version;
      const panel=build?.ss14Inputs?.flamePanel;
      if(panel!==undefined&&!validFlamePanel(panel))return false;
      try{
        const key=await signature(build);
        if(!key||token!==version||!current())return false;
        const old=read();
        const bound=id&&source?.id===id?source.receipt:id&&old?.workspace===id?receipt(old.login):null;
        const login=id&&bound?.signature===key?bound:null;
        if(panel===undefined){
          if(!login)return false;
          const stored=loadSeasonWorkspaces(storage).documents.find(d=>d.id===id);
          if(!stored||await signature(stored.targetBuild)!==key||token!==version||!current())return false;
        }
        const value=JSON.stringify({signature:key,panel,...(login?{workspace:id,login}:{})});
        storage.setItem(KEY,value);
        return storage.getItem(KEY)===value;
      }catch{return false;}
    },
    async match(build){
      if(!read()||build?.ss14Inputs?.flamePanel)return null;
      try{
        const key=await signature(build);
        const saved=read();
        return key&&saved?.signature===key?saved.panel??null:null;
      }catch{return null;}
    },
    forget(){
      version++;
      try{storage.removeItem(KEY);return !read();}catch{return false;}
    }
  };
}
