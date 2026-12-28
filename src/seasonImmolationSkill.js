import {GRANTED_FLAME,IMMOLATING_AMULET} from './seasonCurrentDatabase.js';
import {SS14_GEAR_EN} from './data/ss14Gear.en.generated.js';
import {seasonOverlevelDamageMultiplier} from './seasonSkillLevels.js';

// SS14 stone 403007 is the item 7352 variant. 7318 also casts 382981, but
// uses a different set of blessings. See scripts/verify-ss14-immolation.mjs.
export const FLAME=Object.freeze({
  sourcePageSha256:'7fd3bcff74fa2802a437cecf20981a814dfc483f334c4a557fa67be7df9e5830',
  damageTableSha256:'ded62be13e6328d7f3c5ada1d752fa8b25c4504b0d4b7b511c0f8e7413f99490',
  stone:403007,cast:382981,damageId:1191,baseLevel:20,perStack:233,areaPerStack:5,
  criticalRating:500,addedEffectiveness:100,conversion:100,returnPerRecovery:2.5,
  threshold:20,interval:0.6
});

export function verifiedFlame(locale){
  const item=SS14_GEAR_EN.records[IMMOLATING_AMULET];
  return locale?.season==='SS14'&&locale.itemId===GRANTED_FLAME&&locale.grantedBy===IMMOLATING_AMULET
    &&locale.sourcePageSha256===FLAME.sourcePageSha256&&locale.sourceRecordKey==='Immolating_World'
    &&item?.sourcePageSha256===FLAME.sourcePageSha256&&item?.sourceSeasonEvidence?.actualSeason===14
    &&item.detail.includes('Triggers a Main Skill once every 0.6 s while having at least 20 Max Blessing Stack(s). The interval is affected by Cast Speed')
    &&item.detail.includes('Bonuses to Max Stacks of Tenacity Blessing also apply to Focus Blessing');
}

const count=n=>Number.isInteger(n)&&n>=0&&n<=100;
export function calculateGrantedFlame(result,locale,context){
  const {level}=result;
  if(result.season!=='SS14'||!verifiedFlame(locale)||result.itemId!==GRANTED_FLAME||!Number.isInteger(level)||level<20||level>60)
    return {...result,scope:'gear-granted',levelUnavailable:true,blockers:['장비 부여 스킬의 레벨과 시즌 근거를 확인하세요.']};
  const multiplier=seasonOverlevelDamageMultiplier(level);
  const values={damagePerStack:FLAME.perStack,areaPerStack:FLAME.areaPerStack,conversion:FLAME.conversion};
  const stacks=context.blessings;
  if(count(stacks?.Focus)&&count(stacks?.Tenacity)&&stacks.Focus+stacks.Tenacity>0){
    const used=stacks.Focus+stacks.Tenacity;
    values.averageHit=FLAME.perStack*used*multiplier;
    values.areaIncrease=FLAME.areaPerStack*used;
  }
  // Trigger cadence depends on the gear and blessing caps of the whole build.
  // Never emit an unconditional cast time or a stand-alone total DPS here.
  return {...result,scope:'gear-granted',values,flame:FLAME,
    mechanics:[{kind:'immolation',...FLAME}],progressionReceipt:result.receipt,
    blockers:Number.isFinite(values.averageHit)?[]:['중첩당 대미지 확인 · 축복 소모량과 발동 간격은 화염의 정수 계산에서 확인하세요.']};
}
