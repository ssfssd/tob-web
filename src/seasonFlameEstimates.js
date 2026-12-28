import {SS14_EXTENSIONS} from './data/ss14Extensions.generated.js';
import {seasonTalentLayout} from './seasonTalentLayout.js';
import {inspectSeasonPrism} from './seasonPrismPlacement.js';
import {validFlameFollower} from './seasonFlameFollower.js';

const list=o=>Object.values(o??{});
const paired=f=>validFlameFollower(f)&&f.beam&&f.circle;
export {CHANT_MORE} from './seasonFlameFollower.js';

// The login logger can stop after the 30th printed node. Recheck the current
// placement on every calculation. Do not spend points or alter the source board.
function prismTail(build){
  const t=build.talents,place=t?.placedPrism;
  if(place?.nodeId!=='talents-31060400'||t.boards?.[place.boardIndex]?.treeSlug!=='Magister')return;
  const item=t.prismInventory?.find(p=>p.instanceId===place.instanceId);
  if(item?.appliedRareId!=='1224300551')return;
  const plan=inspectSeasonPrism(build,item,SS14_EXTENSIONS.pages['en/Ethereal_Prism']);
  if(!plan.supported||plan.tenacityBonus!==2||plan.affected.length!==3||plan.multiplier!==5.25)return;
  const nodes=seasonTalentLayout('Magister').nodes.slice().sort((a,b)=>Number(a.dataId)-Number(b.dataId));
  const tail=nodes.slice(30);
  const inside=n=>plan.coordinates.some(c=>c.x===n.x&&c.y===n.y);
  const points=t.boards[place.boardIndex].nodePoints;
  if(tail.length!==2||!tail.every(n=>inside(n)&&n.nodeType==='legendary'&&n.maxPoints===1&&!points[n.flatItemId])
    ||!tail.some(n=>n.dataId==='31070400')||nodes.slice(0,30).some(n=>inside(n)&&n.nodeType==='legendary'&&points[n.flatItemId]!==1))return;
  return {plan,nodes,tail};
}

export function clippedOriginPrism(snapshot,build){
  const evidence=prismTail(build);
  if(!evidence)return false;
  const {nodes,plan}=evidence;
  const index=String(plan.boardIndex+1);
  const tree=snapshot.root.geniusInfos?.info?.[index];
  const rows=list(tree?.geniusList),positions=list(tree?.prismEffectPositions);
  if(tree?.geniusCareerId!==31||tree.prismInfo?.geniusId!==31060400||rows.length!==31||list(rows[30]).length||
    !snapshot.truncated.some(({path})=>path.join('/')==='geniusInfos/info/'+index+'/geniusList/31')||
    positions.length!==9||new Set(positions.map(p=>p?.x+':'+p?.y)).size!==9||
    !positions.every(p=>[3,4,5].includes(p?.x)&&[5,6,7].includes(p?.y)))return false;
  return rows.slice(0,30).every((r,i)=>{
    const n=nodes[i];
    if(r?.geniusId!==Number(n.dataId))return false;
    if(!plan.coordinates.some(c=>c.x===n.x&&c.y===n.y))return true;
    if(!r.inPrismArea)return false;
    if(n.flatItemId===plan.suppressedNodeId)return r.disable===true&&!r.point;
    if(r.disable)return false;
    if(n.nodeType!=='legendary')return true;
    const mods=list(r.extAffix),args=list(mods[0]?.DynArgs);
    return r.point===1&&mods.length===1&&mods[0]?.Id===1204430631&&args.length===1&&args[0]===21;
  });
}

export function flameEstimates(build){
  const {flameEstimates:options,flameFollower}=build.ss14Inputs;
  const result={};
  if(typeof options?.chant==='boolean'&&paired(flameFollower)){
    result.chant=options.chant;
    // Keep older documents and their local log signatures unchanged until
    // the user explicitly chooses a different initial skill.
    if([0,1,2].includes(options.initial))result.initial=options.initial;
  }
  if(typeof options?.prism==='boolean'&&prismTail(build))result.prism=options.prism;
  return result;
}

export function validFlameEstimates(build){
  const options=build.ss14Inputs.flameEstimates;
  if(options===undefined)return true;
  if(!options||Array.isArray(options)||typeof options!=='object')return false;
  const keys=Object.keys(options);
  return keys.length>0&&keys.length===Object.keys(flameEstimates(build)).length;
}
