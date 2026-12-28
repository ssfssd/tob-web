import {extractSnapshot,itemFields} from './gameLogSnapshot.js';
import {emptyFarming,farmPetByGameId} from './seasonFarming.js';
// A prerequisite proves the node was allocated, not what was installed.
// In multi-file mode use only an explicit older installation for this exact
// pet and scheme. Never overwrite an observed empty, disabled or changed slot.
export function recoverPactSockets(latest,previous,oldest){
  const now=observed(latest.snapshot.root),old=observed(previous.root);
  if(!now||!old||now.key!==old.key||!known(now.scheme)||now.scheme!==old.scheme)return 0;
  const points=latest.history.points;
  if(!validPoints(points))return 0;
  const extra=oldest&&observed(oldest.root);
  let count=0;
  for(const {areaId:area,servantId} of now.pets){
    if(!Number.isInteger(area)||area<1||area>3||!Number.isSafeInteger(servantId)||servantId<=0||
       !old.pets.some(o=>o.areaId===area&&o.servantId===servantId))continue;
    const current=points.filter(p=>inArea(p,area));
    const prior=new Map();
    for(const record of [old,extra]){
      if(!record||record.key!==now.key||record.scheme!==now.scheme||
        !record.pets.some(p=>p.areaId===area&&p.servantId===servantId))break;
      const candidates=record.points.filter(p=>inArea(p,area));
      // Require overlap and continuity through every intervening login. Even
      // an explicitly empty slot prevents borrowing a still older tattoo.
      const newer=[...current,...prior.values()];
      if(!candidates.some(p=>p.isActive&&newer.some(q=>!q.prerequisite&&q.isActive&&q.contractPointId===p.contractPointId))
        ||candidates.some(p=>newer.some(q=>q.contractPointId===p.contractPointId&&
          (q.isActive!==p.isActive||!q.prerequisite&&(q.slotType!==p.slotType||
            JSON.stringify(q.tattoInfo)!==JSON.stringify(p.tattoInfo))))))break;
      for(const entry of candidates)if(!prior.has(entry.contractPointId))prior.set(entry.contractPointId,entry);
    }
    for(const point of current){
      const earlier=prior.get(point.contractPointId);
      if(!point.prerequisite||!point.isActive||point.tattoInfo||!earlier?.isActive||
         !earlier.tattoInfo?.BaseId||point.contractPointId%100>9)continue;
      Object.assign(point,earlier,{earlierLogin:true});
      delete point.prerequisite;
      count++;
    }
  }
  return count;
}


// This collection belongs to a single file read. No identity, source text, or
// raw game record is included in the result or written to browser storage.
const list=o=>o&&typeof o==='object'?Object.values(o):[];
const known=id=>typeof id==='string'?id.length<=128&&!!id.trim()&&id!=='0':Number.isSafeInteger(id)&&id>0;
const rosterOf=root=>list(root.ServantInfos?.servantData).filter(s=>Number.isSafeInteger(s?.servantId))
  .map(({servantId,starLevel})=>({servantId,starLevel}));
const equipped=root=>list(root.ContractInfosV2?.ContractDatas)
  .map(c=>({areaId:c?.areaId,servantId:c?.servantId}));
// Order is the installed PrevId chain, not the numeric order of the IDs.
const order=[1,2,7,3,4,8,5,6,9,10,11,12,13,14,15,16];
function pointsOf(root){
  return list(root.ContractInfosV2?.pointDatas).filter(p=>p?.contractPointId!==undefined).map(p=>({
    contractPointId:p.contractPointId,isActive:p.isActive??false,
    slotType:p.pointType==='CPT_SMALL'?'micro':p.pointType==='CPT_MIDDLE'?'medium':null,
    tattoInfo:p.tattoInfo?.Id||p.tattoInfo?.BaseId?{...itemFields(p.tattoInfo),equipped:true}:null,
  }));
}
function validPoints(rows) {
  return rows.length<=96&&rows.every(p=>Number.isSafeInteger(p.contractPointId)&&p.contractPointId>=101&&
    p.contractPointId<=616&&order.includes(p.contractPointId%100)&&typeof p.isActive==='boolean')&&
    new Set(rows.map(p=>p.contractPointId)).size===rows.length;
}
const inArea=(p,area)=>Math.floor(p.contractPointId/100)===area;
function completePoints(root,latest,prior,clipped){
  const points=latest?.points??pointsOf(root);
  if(!clipped||!validPoints(points))return points;
  for(const {areaId,servantId} of latest?.pets??equipped(root)){
    if(!Number.isSafeInteger(areaId)||areaId<1||areaId>3||!Number.isSafeInteger(servantId)||servantId<=0)continue;
    const selected=new Map(points.filter(p=>inArea(p,areaId)).map(p=>[p.contractPointId,p]));
    const path=order.map(n=>areaId*100+n);
    for(const record of prior){
      if(record.scheme!==latest.scheme&&(!record.fromView||record.scheme!=null)||
        !record.pets.some(p=>p.areaId===areaId&&p.servantId===servantId))break;
      const candidates=record.points.filter(p=>inArea(p,areaId));
      // Check the whole area before borrowing any of its points. An older
      // disabled prerequisite cannot explain a newer active descendant.
      const end=path.findLastIndex(id=>selected.get(id)?.isActive);
      const required=path.slice(0,Math.min(Math.max(end,0),11));
      const disabled=path.slice(0,11).findIndex(id=>selected.get(id)?.isActive===false);
      if(candidates.some(p=>{
        const now=selected.get(p.contractPointId);
        if(!now&&!p.isActive&&required.includes(p.contractPointId))return true;
        if(!now&&p.isActive&&disabled>=0&&path.indexOf(p.contractPointId)>disabled)return true;
        return now&&(now.isActive!==p.isActive||now.slotType!==p.slotType||JSON.stringify(now.tattoInfo)!==JSON.stringify(p.tattoInfo));
      }))break;
      for(const p of candidates)if(!selected.has(p.contractPointId)){
        const recovered=record.fromView?{...p,fromView:true}:{...p,earlierLogin:true};
        selected.set(p.contractPointId,recovered);
        points.push(recovered);
      }
    }
    // An explicit inactive node invalidates the inference. Never invent a
    // tattoo, an extra socket size, or the effect of an unobserved item.
    const end=path.findLastIndex(id=>selected.get(id)?.isActive);
    if(end<=0)continue;
    const prefix=path.slice(0,Math.min(end,11));
    if(prefix.some(id=>selected.get(id)?.isActive===false))continue;
    for(const id of prefix)if(!selected.has(id)){
      points.push({contractPointId:id,isActive:true,tattoInfo:null,prerequisite:true});
    }
  }
  return points;
}
export function loginOwner(root){
  const p=root.player;
  if(!known(p?.PlayerId)||p.SeasonId!==1601||!Number.isInteger(p.Level)||p.Level<1||p.Level>100||
     p.UserId!==undefined&&!known(p.UserId)||!known(p.HeroPurchaseId))return null;
  return JSON.stringify([p.SeasonId,p.PlayerId,p.UserId,p.HeroPurchaseId]);
}
function observed(root) {
  const key=loginOwner(root),pets=equipped(root),roster=rosterOf(root);
  if(!key||!pets.length||pets.length>6||roster.length>300||
     new Set(pets.map(p=>p.areaId)).size!==pets.length)return null;
  const points=pointsOf(root);
  if(!validPoints(points))return null;
  return {key,level:root.player.Level,pets,roster,points,scheme:root.ContractInfosV2?.schemeName};
}

export function loginPactHistory() {
  const records=[];
  const views=new Map();
  // A map can include several schemes, or belong to a different player.
  // Require the owner's exact ID and a unique match to the equipped drop area.
  const maps=new Map();
  return {
    newSession(){maps.clear();views.clear();},
    view({root,truncated}){
      const data=root.playerData,base=data?.baseInfo,features=data?.featuresInfo;
      if(!known(base?.UserId)||!features||truncated.some(t=>t.path.includes('ContractDatas')))return;
      // ViewPlayerMgr uses zero-based ranks, unlike the login roster. A
      // recommendation or a saved build does not qualify as a player view.
      const view=observed({player:{...base,HeroPurchaseId:base.heroPurchaseId},ContractInfosV2:features.ContractInfosV2,
        ServantInfos:{servantData:data.servantInfo?.viewServants}});
      if(!view||!views.has(view.key)&&views.size>=16)return;
      view.fromView=true;
      view.roster=view.roster.filter(s=>Number.isInteger(s.starLevel)&&s.starLevel>=0&&s.starLevel<6)
        .map(s=>({servantId:s.servantId,starLevel:s.starLevel+1,fromView:true}));
      const blocks=features.talentBlock?.dressingTalentBlocks;
      if(blocks&&list(blocks).length<=48&&!truncated.some(t=>t.path.includes('talentBlock'))){
        const record=extractSnapshot({root:{bag:{dressingTalentBlocks:blocks}},truncated:[],malformed:[],complete:true},{source:'local'});
        if(!record.slatesMalformed&&record.slates.length)view.slates=record.slates;
      }
      views.set(view.key,view);
    },
    map(world){
      const id=world?.ownerPlayerId;
      const rows=list(world?.dropServantContractData);
      if(!known(id)||!rows.length||rows.length>60||!maps.has(id)&&maps.size>=64)return;
      const ranks=maps.get(id)??new Map();
      maps.set(id,ranks);
      for(const row of rows){
        const points=list(row?.contractId),rank=row?.starLevel;
        if(!Number.isSafeInteger(row?.servantId)||!farmPetByGameId(row.servantId)||!Number.isInteger(points[0])||
           points.length>16||!Number.isInteger(rank)||rank<1||rank>6)continue;
        const area=Math.floor(points[0]/100);
        if(area<4||area>6||!points.every(k=>Number.isInteger(k)&&Math.floor(k/100)===area&&order.includes(k%100)))continue;
        const key=area+'-'+row.servantId;
        ranks.set(key,ranks.has(key)&&ranks.get(key)!==rank?null:rank);
      }
    },
    observe({root}){
      const entry=observed(root);
      if(!entry)return;
      records.push(entry);
      if(records.length>128)records.shift();
    },
    resolve({root,truncated}){
      const latest=observed(root);
      const prior=latest?records.filter(r=>r.key===latest.key&&r.level<=latest.level).reverse():[];
      const candidate=views.get(latest?.key);
      const view=candidate&&candidate.level===latest.level&&latest.pets.filter(p=>p.areaId<=3&&p.servantId)
        .every(p=>candidate.pets.some(s=>s.areaId===p.areaId&&s.servantId===p.servantId))?candidate:null;
      if(view)prior.unshift(view);
      const roster=latest?.roster??rosterOf(root);
      const clipped=!root.ServantInfos?.servantData||truncated.some(t=>t.path[0]==='ServantInfos'&&
        (t.path.length===1||t.path[1]==='servantData'));
      if(clipped&&prior.length)for(const {servantId,areaId} of latest.pets){
        if(!Number.isSafeInteger(servantId)||servantId<=0)continue;
        const current=roster.filter(s=>s.servantId===servantId);
        if(current.length>1||current[0]?.starLevel!==undefined)continue;
        for(const record of prior){
          if(!record.pets.some(s=>s.areaId===areaId&&s.servantId===servantId))break;
          const hits=record.roster.filter(s=>s.servantId===servantId);
          if(!hits.length)continue;
          const rank=hits[0].starLevel;
          if(hits.length===1&&Number.isInteger(rank)&&rank>=1&&rank<=6){
            const row=current[0]??{servantId};
            row.starLevel=rank;
            if(record.fromView)row.fromView=true;
            else row.earlierLogin=true;
            if(!current.length)roster.push(row);
          }
          break;
        }
      }
      const pointsClipped=truncated.some(({path})=>path[0]==='ContractInfosV2'&&path[1]==='pointDatas'&&
        (path.length===2||path.length===3&&/^\d+$/u.test(path[2])&&
          !Object.keys(root.ContractInfosV2?.pointDatas?.[path[2]]??{}).length));
      const farming=emptyFarming(),unknownDrops=[];
      if(latest&&latest.level>=60)for(const {areaId,servantId} of latest.pets){
        if(!Number.isInteger(areaId)||areaId<4||areaId>6||servantId===0)continue;
        const pet=farmPetByGameId(servantId);
        const own=roster.filter(s=>s.servantId===servantId&&!s.earlierLogin);
        const mapRank=maps.get(root.player.PlayerId)?.get(areaId+'-'+servantId);
        const rank=own[0]?.starLevel??mapRank;
        if(!pet||own.length>1||!Number.isInteger(rank)||rank<1||rank>6||
           mapRank!==undefined&&rank!==mapRank||farming.pets.some(([id])=>id===pet.id)){
          unknownDrops.push(areaId-3);
          continue;
        }
        farming.pets[areaId-4]=[pet.id,rank];
      }
      const points=completePoints(root,latest,prior,pointsClipped);
      return {roster,points,farming,unknownDrops,viewSlates:view?.slates,
        viewRanks:roster.filter(s=>s.fromView&&latest?.pets.some(p=>p.areaId<=3&&p.servantId===s.servantId)).length,
        viewPoints:points.filter(p=>p.fromView&&p.isActive).length};
    },
  };
}
