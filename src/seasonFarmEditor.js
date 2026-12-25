import {defaultFarmTarget, dropResults, emptyFarming, editFarm, farmClusters, farmCluster, farmTarget,
  farmTargets, farmItem, farmPet, farmPoint, previewFarmNodes} from './seasonFarming.js';
import {parseFarmInput} from './seasonFarmCode.js';

export const farmTabs=[['drops','드롭 정령'],['tree','이계 재능'],['gear','나침반·탐침'],['codes','파밍 코드']];
export const farmSlots=[0,1,2,3,'probe','seasonCompass'];
export const farmSlotTitle=slot=>slot==='probe'?'탐침':slot==='seasonCompass'?'시즌 나침반':'나침반 '+(slot+1);
export const farmSlotType=slot=>slot==='probe'?'probe':slot==='seasonCompass'?'season':'compass';
export const farmSlotValue=(f,slot)=>typeof slot==='number'?f.compasses[slot]:f[slot];
export const farmingOf=s=>s.document.targetBuild.ss14Inputs.farming??emptyFarming();
export function openFarmCode(s,text,{preview=false}={}){
  let paste=text??s.farmUi?.paste??'';
  const parsed=preview===true?parseFarmInput(paste,farmingOf(s)):preview||null;
  if(parsed?.copyOnly)paste=parsed.value?.gameCode??'';
  s.overlay=null;s.fromOverview=false;s.section='farming';
  s.farmUi={tab:'codes',paste,preview:parsed};
  s.focusRole=parsed?'farm-preview':'farm-paste';
}
export const farmSearchKey=s=>s.normalize('NFKC').replace(/\s/gu,'').toLocaleLowerCase('ko');
export function farmScreen(s){
  const f=farmingOf(s), ui=s.farmUi??{};
  const cluster=farmCluster(ui.cluster??Math.floor(f.nodes[0]/100))??farmClusters[0];
  const target=farmTarget(f.target||defaultFarmTarget);
  const slot=ui.slot??0, petSlot=ui.petSlot??0;
  const gearId=farmSlotValue(f,slot);
  const [petId,petRank]=f.pets[petSlot];
  return {f,ui,cluster,target,slot,petSlot,gearId,petId,petRank,
    tab:ui.tab??'drops',query:ui.query??'',rank:ui.rank??(petRank||1),
    pet:ui.pet??(petId||dropResults(target.id)[0].pet.id),gear:ui.gear??gearId};
}

function selectTarget(target,key,value){
  const choices=key==='play'?farmTargets.filter(t=>t.play===value):
    key==='branch'?farmTargets.filter(t=>t.play===target.play&&t.branch===value):[farmTarget(value)];
  return (choices.find(t=>t?.primary)??choices[0])?.id;
}
function clearCandidate(ui){
  Object.assign(ui,{gear:null,pet:null,rank:null,point:null,moveFrom:null,clear:false,query:'',filter:'all',preview:null});
}
export function previewFarmCode(api,text,current){
  const parsed=parseFarmInput(text,current);
  if(!parsed.reference)return parsed;
  const local=api.findLocalReference?.(parsed.value.gameCode);
  if(local && local.kind!=='farm')throw Error('캐릭터 번호입니다. 빌드 코드에서 열어 주세요.');
  const matches=api.findGameReferences(parsed.value.gameCode,'farm');
  if(local && !matches.length)return local.preview;
  if(!matches.length)return {...parsed,note:'이 브라우저에 저장된 배치가 없습니다. 게임 조회 결과 JSON을 열거나 번호만 연결하세요.'};
  const seen=new Set(),options=[];
  if(local){
    seen.add(JSON.stringify(local.preview.value));
    options.push({name:'연결한 조회 자료',value:local.preview.value,source:local.preview});
  }
  for(const doc of matches){
    const value=doc.targetBuild.ss14Inputs.farming;
    const key=JSON.stringify(value);
    if(seen.has(key))continue;
    seen.add(key);
    options.push({name:doc.targetBuild.name,value});
  }
  const label='저장된 파밍 배치';
  if(local)return {...local.preview,options:options.length>1?options:undefined};
  if(options.length>1)return {label,options,note:'이 번호에 연결한 배치를 선택하세요.'};
  return {label,value:options[0].value,copyOnly:true,note:options[0].name};
}
export function farmAction(s,api,action,d={}){
  const {f,cluster,slot,petSlot,gear,gearId,pet,petId,rank,target}=farmScreen(s);
  const ui=s.farmUi??={};
  const set=value=>api.edit({kind:'farming',value});
  const apply=edit=>set(editFarm(f,edit));
  const focus=role=>{s.focusRole='farm-'+role;};
  const backToPact=(position=petSlot)=>{
    if(!ui.returnToPact)return false;
    delete ui.returnToPact;
    clearCandidate(ui);
    s.section='pact';s.focusRole='drop-pet-'+position;
    return true;
  };
  ui.error='';ui.notice='';
  const id=Number(d.id);
  switch(action){
    case 'farm-move-pet':case 'farm-move-gear':{
      const isPet=action==='farm-move-pet';
      const from=Number(d.from),to=Number(d.to),current=isPet?petSlot:slot;
      const item=isPet?f.pets[from]?.[0]:f.compasses[from];
      if((ui.tab??'drops')!==(isPet?'drops':'gear')||item!==id||!id||(current!==from&&current!==to))return;
      apply({type:isPet?'move-pet':'move-gear',from,to});
      clearCandidate(ui);
      if(isPet){
        ui.petSlot=to;
        if(!backToPact(to))focus('pet-slot-'+to);
      }else{ui.slot=to;focus('gear-slot-'+to);}
      break;
    }
    case 'farm-back-pact':backToPact();break;
    case 'farm-tab':
      if(!farmTabs.some(([key])=>key===d.key))return;
      clearCandidate(ui);ui.tab=d.key;if(ui.tab!=='drops')delete ui.returnToPact;
      focus('tab-'+ui.tab);
      break;
    case 'farm-mode':
      ui.treeList=d.key==='list';ui.query='';focus(ui.treeList?'tree-query':'cluster');break;
    case 'farm-cluster':
      if(!farmCluster(id))return;
      Object.assign(ui,{cluster:id,point:null,clear:false,query:''});focus('cluster');break;
    case 'farm-move-node':
      if(!f.nodes.includes(ui.point))return;
      ui.moveFrom=ui.point;ui.point=null;ui.query='';ui.clear=false;
      focus('move-source');break;
    case 'farm-point':
      if(!farmPoint(id)||id%100===0)return;
      if(ui.moveFrom){
        ui.point=null;
        previewFarmNodes(f,id,{from:ui.moveFrom});
      }
      ui.cluster=Math.floor(id/100);ui.point=id;ui.clear=false;
      focus('node-detail');break;
    case 'farm-reset-cluster':
      ui.moveFrom=null;ui.clear=true;ui.point=null;focus('node-detail');break;
    case 'farm-cancel-node':
      focus(ui.point?'point-'+ui.point:'cluster');ui.point=null;ui.clear=false;ui.moveFrom=null;break;
    case 'farm-apply-node':
      apply({type:ui.clear?'clear':'node',id:ui.clear?cluster.id*100:ui.point,from:ui.moveFrom});
      focus(ui.point?'point-'+ui.point:'cluster');ui.clear=false;ui.point=null;ui.moveFrom=null;break;
    case 'farm-slot':
      if(!farmSlots.includes(farmSlots[id]))return;
      clearCandidate(ui);ui.slot=farmSlots[id];focus(farmSlotValue(f,ui.slot)?'gear-slot-'+id:'gear-query');break;
    case 'farm-gear':
      if(farmItem(id)?.type!==farmSlotType(slot))return;
      ui.gear=id;focus('gear-detail');break;
    case 'farm-gear-cancel':
      ui.gear=null;focus('gear-query');break;
    case 'farm-quick-gear':case 'farm-equip':case 'farm-unequip':{
      const quick=action==='farm-quick-gear';
      if(quick&&(gearId||farmItem(id)?.type!==farmSlotType(slot)||f.compasses.includes(id)))return;
      if(action==='farm-unequip'&&(!gearId||gear!==gearId))return;
      apply({type:'gear',slot,id:quick?id:action==='farm-equip'?gear:0});
      ui.gear=null;focus('gear-slot-'+farmSlots.indexOf(slot));break;
    }
    case 'farm-pet-slot':
      if(!f.pets[id])return;
      clearCandidate(ui);ui.petSlot=id;focus(f.pets[id][0]?'pet-slot-'+id:'pet-query');break;
    case 'farm-play':case 'farm-branch':case 'farm-loot':{
      const next=selectTarget(target,action.slice(5),d.value);
      if(!next)throw Error('드롭 대상을 확인하세요.');
      apply({type:'target',id:next});ui.filter='all';ui.query='';
      focus(action.slice(5));break;
    }
    case 'farm-filter':ui.filter=d.key;focus('filter-'+d.key);break;
    case 'farm-pet':
      if(!farmPet(id))return;
      ui.pet=id;ui.rank=f.pets.find(([n])=>n===id)?.[1]??rank;
      focus('pet-detail');break;
    case 'farm-rank':
      if(id>=1&&id<=6)ui.rank=id;
      focus('rank');break;
    case 'farm-quick-pet':case 'farm-contract':case 'farm-release':{
      const quick=action==='farm-quick-pet';
      if(quick&&(petId||!farmPet(id)||f.pets.some(([other])=>other===id)))return;
      if(action==='farm-release'&&(!petId||pet!==petId||rank!==f.pets[petSlot][1]))return;
      const next=editFarm(f,{type:'pet',slot:petSlot,id:quick?id:action==='farm-contract'?pet:0,rank});
      if(action!=='farm-release')next.target=target.id;
      set(next);
      ui.pet=null;ui.rank=null;
      if(!backToPact())focus('pet-slot-'+petSlot);
      break;
    }
    case 'farm-preview':
      ui.preview=null;ui.fileRequest=null;
      ui.preview=previewFarmCode(api,ui.paste??'',f);
      if(ui.preview.copyOnly)ui.paste=ui.preview.value.gameCode;
      focus('preview');break;
    case 'farm-choose-saved':{
      const option=ui.preview?.options?.[id];
      if(!option)throw Error('파밍 번호를 다시 확인하세요.');
      ui.preview={...option.source,label:option.source?.label??'저장된 파밍 배치',options:ui.preview.options,
        value:option.value,note:option.source?.note??option.name,copyOnly:true};
      focus('preview');break;
    }
    case 'farm-unlink':apply({type:'code',code:''});ui.preview=null;ui.notice='파밍 번호 연결을 해제했습니다.';break;
    case 'farm-import':
      if(!ui.preview?.value)throw Error('먼저 파밍 코드를 확인하세요.');
      if(ui.preview.copyOnly){
        if(ui.preview.value.gameCode!==ui.paste.trim())throw Error('변경한 번호를 다시 확인하세요.');
        api.openFarmCopy(ui.preview.value);
        break;
      }
      // Re-check against current slots in case the user has undone an edit.
      set(parseFarmInput(ui.paste,f).value);
      ui.cluster=null;ui.slot=0;ui.petSlot=0;ui.paste='';
      clearCandidate(ui);ui.notice='현재 빌드에 연결했습니다.';focus('export');break;
    default:throw Error('파밍 편집 항목을 확인하세요.');
  }
}

export function handleFarmAction(s,api,action,d){
  if(s.section!=='farming'||s.overlay)return;
  api.run(()=>{
    api.flush();
    try{farmAction(s,api,action,d);}
    catch(error){
      (s.farmUi??={}).error=error.message;
      s.focusRole='farm-error';
    }
  });
}

export function farmInput(s,root,input){
  const ui=s.farmUi??={};
  if(input.dataset.farmInput==='paste'){
    ui.paste=input.value;ui.preview=null;ui.error='';ui.notice='';ui.fileRequest=null;
    root?.querySelector?.('[data-role="farm-preview"]')?.remove();
    root?.querySelector?.('[data-role="farm-error"]')?.remove();
    root?.querySelector?.('[data-role="farm-notice"]')?.remove();
    return;
  }
  ui.query=input.value;
  filterFarmList(root,input.value);
}
export function filterFarmList(root,query){
  const q=farmSearchKey(query);
  let visible=0;
  for(const row of root?.querySelectorAll?.('[data-farm-key]')??[]){
    row.hidden=!row.dataset.farmKey.includes(q);
    if(!row.hidden)visible++;
  }
  const empty=root?.querySelector?.('[data-farm-empty]');
  if(empty)empty.hidden=visible>0;
  const region=root?.querySelector?.('[data-farm-search-results]');
  if(region)region.hidden=!q;
}
export async function copyFarmText(root,field){
  const box=root?.querySelector?.('[data-farm-export="'+field+'"]');
  const status=root?.querySelector?.('[data-farm-copy-result]');
  if(!box?.value||!status)return;
  try{await navigator.clipboard.writeText(box.value);status.textContent='복사했습니다.';}
  catch{
    box.focus();box.select();status.textContent='선택한 내용을 복사하세요.';
  }
}
