import {matchingTrainingDummy} from './seasonTrainingDummy.js';
import {primaryAttributeKeys,missingAttributeReason,SEASON_CHARACTER_INPUTS} from './seasonCharacter.js';
import {
  SEASON_DPS_SKILL_FIELDS,SEASON_DPS_ENEMY_FIELDS,ICE_RING_REPEATS_REQUIRED,PRE_HIT_NUMBED_REQUIRED,
  seasonDpsEnemyFieldDefinition,seasonDpsSkillFieldDefinition,seasonDpsSkillFieldKeys,singleSkillCastShare,
} from './seasonDps.js';
import {MISSING_BASE_CRITICAL} from './seasonOffense.js';
import {seasonSkillSlotCalculation} from './seasonSkillLevels.js';
import {displayedCharge} from './seasonDemolisher.js';
import {MISSING_WEAPON_DAMAGE,weaponInputSlot} from './seasonWeaponRestrictions.js';
import {isTwoHandedWeapon,SEASON_GEAR_SLOT_LABELS} from './seasonSelections.js';
import {SS14_CARDS_EN} from './data/ss14Cards.en.generated.js';

// Suggestions belong to the form. Only an explicit calculation writes them
// to the workspace, and only for missing inputs on the current primary skill.
const singleTarget = [
  ['useShare','시전 배분 (%)'],
  ['hitChance','적중률 (%)',100],
  ['repeatHits','처치 재발동/초',0],
];

export function dpsStartPlan(s){
  const inputs=s.document?.targetBuild.ss14Inputs;
  const dummy=matchingTrainingDummy(inputs?.dps?.enemy);
  const result=s.report.fullDps;
  if(!dummy||result.supported||s.pending.size||result.rows?.length!==1||s.report.coupledSkills?.rows?.length!==1)return;
  const [row]=result.rows;
  if(row.rowIndex!==0||!row.id||row.id!==s.document.targetBuild.skills.active[0]?.skillId)return;
  const card=SS14_CARDS_EN.records[row.id], binding=inputs.dps.skills?.[0];
  if(card?.season!=='SS14'||binding&&(binding.itemId!==row.id||binding.sourcePageSha256!==card.sourcePageSha256))return;
  const slots=s.document.targetBuild.gear?.slots;
  for(const reason of result.blockers){
    const required=weaponInputSlot(reason);
    if(required===undefined||slots?.[0]?.itemId&&reason.endsWith(MISSING_WEAPON_DAMAGE))continue;
    const index=required===1&&isTwoHandedWeapon(slots?.[0]?.itemId)?0:required;
    const label=SEASON_GEAR_SLOT_LABELS[index]+(slots?.[index]?.itemId?' 교체':' 선택');
    return {needsWeapon:true,index,label,fields:[]};
  }
  const fields=[];
  for(const key of primaryAttributeKeys){
    const reason=missingAttributeReason(key);
    if(inputs.character?.[key]!==undefined||!row.blockers.includes(reason))continue;
    fields.push({kind:'character-input',key,reason,...SEASON_CHARACTER_INPUTS[key],initial:''});
  }
  const entry=seasonSkillSlotCalculation(s.report,0);
  for(const [field,label,suggested] of singleTarget){
    const def=SEASON_DPS_SKILL_FIELDS[field];
    const reason=field==='repeatHits'?ICE_RING_REPEATS_REQUIRED:def.label+' 미입력';
    if(binding?.[field]!==undefined||!row.blockers.includes(reason))continue;
    const initial=field==='useShare'?singleSkillCastShare(entry,s.report.components):suggested;
    const title=field==='useShare'&&initial===0?'직접 시전 배분 (%) · 자동 발동은 0':label;
    fields.push({kind:'dps-input',key:'0:'+field,reason,...def,label:title,initial});
  }
  const covered=reason=>fields.some(field=>field.reason===reason);
  if(entry&&result.blockers.some(reason=>!covered(reason))){
    // Reuse only exposed controls whose exact missing input is reported for
    // this slot. Never infer a hit count or an event from a skill name.
    const keys=seasonDpsSkillFieldKeys(entry,row.id,s.document.targetBuild,displayedCharge(s.report,0));
    const extras=[];
    if(!inputs.offense?.[0]&&row.blockers.includes(MISSING_BASE_CRITICAL)){
      extras.push({kind:'offense-input',key:'0',reason:MISSING_BASE_CRITICAL,label:'스킬 기본 크리티컬 수치',
        min:0,max:100000,initial:'',specific:true});
    }
    for(const [field,reason] of [['affliction',SEASON_DPS_ENEMY_FIELDS.affliction.label+' 미입력'],
      ['numbedStacks',PRE_HIT_NUMBED_REQUIRED]]){
      if(inputs.dps.enemy[field]!==undefined||!row.blockers.includes(reason))continue;
      extras.push({kind:'dps-input',key:'enemy:'+field,reason,
        ...seasonDpsEnemyFieldDefinition(s.document.targetBuild,field),initial:'',specific:true});
    }
    for(const field of new Set(keys)){
      const def=seasonDpsSkillFieldDefinition(row.id,field,row.terraChargeMaximum);
      if(!def||def.windows||def.times||binding?.[field]!==undefined||!Number.isFinite(def.min)||!Number.isFinite(def.max))continue;
      const reason=def.label+' 미입력';
      if(!covered(reason)&&row.blockers.includes(reason))
        extras.push({kind:'dps-input',key:'0:'+field,reason,...def,initial:'',specific:true});
    }
    if(result.blockers.every(reason=>covered(reason)||extras.some(field=>field.reason===reason)))fields.push(...extras);
  }
  if(!fields.length)return;
  return {level:dummy.level,fields,coversBlockers:result.blockers.every(covered)};
}

const draftValue=(values,field)=>values?.[field.key]??field.initial;
export function dpsStartEdits(plan,values,{optional=false}={}){
  const edits=[];
  for(const field of plan.fields){
    const {kind,key,label,min,max}=field;
    const raw=String(draftValue(values,field)).trim();
    if(!raw&&optional)continue;
    const value=Number(raw);
    if(!raw||!Number.isFinite(value)||value<min||value>max||(field.integer&&!Number.isInteger(value))
      ||(field.choices&&!field.choices.some(([key])=>key===value))){
      return {invalid:key,error:label+(field.choices?' 항목을 선택하세요.':' 값을 '+min+'~'+max+' 범위에서 '+(field.integer?'정수로 ':'')+'입력하세요.')};
    }
    edits.push({kind,key,value});
  }
  return {edits};
}

function control(field,values,esc,id){
  const {key,label,choices,min,max,integer}=field;
  const raw=draftValue(values,field);
  const attrs=id?`data-candidate-dps="${key}" data-id="${esc(id)}"`:`data-dps-start="${key}" data-role="dps-start-${key}" required`;
  const widget=choices
    ? `<select ${attrs}><option value="">선택</option>${choices.map(([k,name])=>`<option value="${k}"${String(k)===String(raw)?' selected':''}>${esc(name)}</option>`).join('')}</select>`
    : `<input type="number" min="${min}" max="${max}" step="${integer?'1':'any'}" inputmode="${integer?'numeric':'decimal'}" ${attrs}
        value="${esc(raw)}" placeholder="${id&&key==='0:repeatHits'?'처치 없으면 0':'직접 입력'}">`;
  return `<label>${esc(label)}${widget}</label>`;
}

export function renderCandidateDpsInputs(draft,esc){
  if(!draft)return '';
  return `<div class="candidate-dps-fields">${draft.fields.map(f=>control(f,draft.values,esc,draft.id)).join('')}</div>`;
}

export function renderDpsStart(s,plan,esc,button){
  if(!plan?.fields.length)return '';
  const group=kind=>plan.fields.filter(f=>(f.specific?'specific':f.kind)===kind)
    .map(f=>control(f,s.dpsStartValues,esc)).join('');
  const stats=group('character-input'),conditions=group('dps-input'),specific=group('specific');
  return `<section class="dps-start" data-role="dps-start" aria-label="허수아비 계산">
    <h3>${plan.level}레벨 허수아비 · 단일 대상</h3>
    ${stats?`<div>${stats}</div>`:''}
    ${conditions?`<div>${conditions}</div>`:''}
    ${specific?`<div class="dps-start-specific">${specific}</div>`:''}
    ${s.dpsStartError?`<small role="alert">${esc(s.dpsStartError)}</small>`:''}
    ${button(plan.coversBlockers?'전체 DPS 계산':'조건 적용','apply-dps-start')}
  </section>`;
}
