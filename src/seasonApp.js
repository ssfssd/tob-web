import {createSeasonPlanner,ACTIVE_SEASON_WORKSPACE_KEY} from './seasonPlanner.js';
import {loadSeasonWorkspaces} from './seasonWorkspace.js';
import {createDefaultBuild} from './buildModel.js';
import {readBuildStorage} from './buildStorageTransaction.js';
import {watchWebRelease} from './webRelease.js';

// The full legacy editor takes over the existing planner and its undo stack
// only after its modules have loaded. A network failure leaves SS14 usable.
let handoff;
export function takeSeasonEditor(){
  if(!handoff)return null;
  const {planner,controller}=handoff;
  handoff=null;
  controller.abort();
  planner.active=false;
  return planner;
}

export function hasBoardChanges(state){
  const board=state.overlay?.type==='board'?state.overlay:state.overlay?.boardDraft;
  return !!board&&(board.pending.size>0||
    JSON.stringify(board.document.targetBuild)!==JSON.stringify(state.document.targetBuild));
}

// Only a first migration from a legacy current build needs its storage reader.
// An active SS14 workspace already contains its own immutable source snapshot.
async function startupSource(storage){
  try{
    const selected=storage.getItem(ACTIVE_SEASON_WORKSPACE_KEY);
    if(selected){
      const active=loadSeasonWorkspaces(storage).documents.find(d=>d.id===selected);
      if(active)return {source:active.sourceBuild};
    }
    if(!readBuildStorage(storage).current&&!storage.getItem('tob.currentBuild.v1'))
      return {source:createDefaultBuild()};
  }catch{return {source:createDefaultBuild(),sourceUnavailable:true};}
  const {loadCurrentBuild,getBuildStorageRevision}=await import('./storage.js');
  const source=loadCurrentBuild();
  return {source,sourceUnavailable:!!getBuildStorageRevision(source)?.unreadable};
}

export async function startSeasonEditor(){
  const root=document.querySelector('#app');
  let storage,unavailable=false;
  try{storage=window.localStorage;}catch{
    unavailable=true;
    storage={getItem:()=>null,setItem(){throw Error('브라우저 저장소를 사용할 수 없습니다.');}};
  }
  const {source,sourceUnavailable}=unavailable?{source:createDefaultBuild(),sourceUnavailable:true}:await startupSource(storage);
  const planner=createSeasonPlanner(storage,source,{sourceUnavailable,recoverDraft:true});
  const {state}=planner;
  const controller=new AbortController(),{signal}=controller;
  const listen=(target,type,fn)=>target.addEventListener(type,fn,{signal});
  const release=document.querySelector('[data-current-release]');
  const resumeKey='tob.web-release.resume';
  let legacy=false;
  if(release)try{
    const resume=JSON.parse(sessionStorage.getItem(resumeKey));
    sessionStorage.removeItem(resumeKey);
    if(resume&&!location.hash){
      if(resume.legacy)legacy=true;
      else{
        if(resume.id!==state.document?.id)planner.open(resume.id);
        if(['hero','gear','skills','talents','divinity','pact','farming','combat'].includes(resume.section))
          state.section=resume.section;
      }
    }
  }catch{state.error||='이전 편집 위치를 복원하지 못했습니다.';}

  async function openLegacy(){
    if(handoff)return;
    try{
      if(state.dirty||state.pending.size)planner.save();
    }catch{state.error='빌드를 먼저 저장하세요. 브라우저 저장 공간을 확인하세요.';planner.render(root);return;}
    handoff={planner,controller};
    state.notice='이전 시즌 자료를 불러오는 중입니다.';
    planner.render(root);
    root.inert=true;
    try{await import('./app.js');}
    catch{
      handoff=null;
      state.overlay=null;
      state.notice='';
      state.error='이전 시즌 자료를 불러오지 못했습니다. SS14 편집은 계속할 수 있습니다. 이전 시즌을 다시 열려면 새로고침하세요.';
      planner.render(root);
    }finally{root.inert=false;}
  }
  listen(root,'click',event=>{
    if(event.target.closest?.('[data-action="open-preserved-build"]'))void openLegacy();
    else planner.click(event);
  });
  listen(root,'focusout',event=>planner.blur(event));
  listen(root,'input',event=>planner.input(event));
  listen(root,'change',event=>planner.change(event));
  listen(window,'keydown',event=>{if(!handoff)planner.keydown(event);});
  listen(window,'storage',event=>{
    if(event.key!=='tob.season-workspaces.v1'&&event.key!==null)return;
    state.notice='다른 탭에서 저장 내용이 변경되었습니다. 불러오기에서 확인하세요.';
    if(!state.pending.size)planner.render(root);
  });
  listen(window,'beforeunload',event=>{
    if(state.pending.size||hasBoardChanges(state)||(state.dirty&&!state.draftSaved)){
      event.preventDefault();event.returnValue='';
    }
  });
  watchWebRelease(release,()=>{
    if(location.hash.startsWith('#build='))throw Error('공유 빌드를 연 뒤 업데이트하세요.');
    if(hasBoardChanges(state))throw Error('열린 보드 편집을 적용한 뒤 업데이트하세요.');
    planner.save({ifChanged:true});
    sessionStorage.setItem(resumeKey,JSON.stringify({id:state.document.id,section:state.section}));
  },signal);
  planner.render(root);
  const linked=()=>planner.followShareLink(location,history);
  listen(window,'hashchange',linked);
  if(legacy)void openLegacy();
  else void linked();
}
