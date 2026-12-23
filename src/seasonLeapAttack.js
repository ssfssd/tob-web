// SS14 skill 7001 / stone 1020 / graph 674712. Only the two-handed
// animation without a shield differs between the two animation sets.
const setOne=new Set(['anger','seething-silhouette','ranger-of-glory','lethal-flash','zealot-of-war',
  'blast-nova','creative-genius','spacetime-illusion','spacetime-elapse','order-calling','charge-calling']);
const setTwo=new Set(['wind-stalker','lightning-shadow','vendetta-27s-sting','flame-of-pleasure',
  'frostbitten-heart','ice-fire-fusion','wisdom-of-the-gods','incarnation-of-the-gods','blasphemer',
  'high-court-chariot','unsullied-blade','growing-breeze','vigilant-breeze','sing-with-the-tide','licorice-note']);

export const usesMeasuredLeap=b=>b?.leapMode===1 || (b?.leapMode===undefined && b?.leapRate!==undefined);

// SS14 graph 674712 reads skill_damage[31]. Both the combat calculation and
// GetSkillDamageEffective choose the greatest lower level when a row is absent.
// Only the efficiency comes from row 20. The buff always uses its own TLIDB row.
export function bindLeapEffectiveness(locale,parsed,sourceDetail){
  const receipt=parsed.progressionReceipt;
  if(!parsed.missingAddedDamageEffectiveness||receipt?.season!=='SS14'
    ||!Number.isInteger(receipt.level)||receipt.level<21||receipt.level>40
    ||receipt.sourcePageSha256!=='63a837868c90e3bd1562b2935d972360d58ca411c7fc0989e4e533d3da49da74'
    ||locale.sourcePageSha256!=='772bf32c60162be278737852fab86c4170c64ec84fbc9782e417b775ce6c8afa'
    ||parsed.effects.some(e=>e.stat==='added-damage-effectiveness'))return;
  const original=/^Effectiveness of added damage\n228%$/mu.exec(sourceDetail);
  if(!original||!parsed.effects.some(e=>e.stat==='weapon-attack-damage-coefficient'&&e.value===228))return;
  parsed.effects.push({stat:'added-damage-effectiveness',operation:'set',unit:'percent',value:228,
    sourceText:original[0],sourceUrl:locale.sourceUrl,sourcePageSha256:locale.sourcePageSha256,
    installedSource:{graph:674712,damageId:31,level:20,patch:6158164}});
  parsed.missingAddedDamageEffectiveness=false;
}

export function leapTimingProfile({binding,heroId,twoHand,effects},reasons){
  if(usesMeasuredLeap(binding))return {measured:true,rate:binding.leapRate};
  const hero=heroId?.replace(/^hero-tlidb-com-cn-/u,'');
  const set=heroId==='hero-ss14-the-ultimate-one'||setOne.has(hero)?1:setTwo.has(hero)?2:null;
  if(twoHand&&!set){
    reasons.push('양손 무기의 점프 동작을 결정하려면 히어로를 선택하세요.');
    return;
  }
  let movement=0;
  for(const effect of effects){
    if(effect.stat!=='movement_speed')continue;
    // Conversion 811059904 reads increased movement, not final movement.
    if(['more','more_percent'].includes(effect.operation))continue;
    if(effect.operation!=='add_percent'||!Number.isFinite(effect.value)||effect.condition||
      effect.conditionRequirements||effect.target||effect.per){
      reasons.push('점프 공격에 적용할 이동 속도 증가 수치를 확인하세요.');
      return;
    }
    movement+=effect.value;
  }
  return {distance:binding?.leapDistance??100,movement,animation:twoHand?set:0,
    movementMore:Math.min(60,movement*.75),moreEffectiveness:.8};
}

// The native attack timer applies the 0.25 s term to additive speed only.
// Every additional speed modifier (including this skill's -40%) is scaled
// separately before multiplication. Only the airborne part is shortened.
export function leapCadence(profile,baseTime,speedIncrease,speedMore){
  if(profile.measured)return {measured:true,rate:profile.rate};
  const {distance,movement,movementMore,animation,moreEffectiveness}=profile;
  const additional=speedMore*(1-.40*moreEffectiveness)*(1+movementMore/100*moreEffectiveness);
  const period=baseTime+.25*speedIncrease/100;
  const speed=(1+speedIncrease/100)*additional;
  if(!(speed>0&&period>0))return {rate:NaN};
  const fixed=(animation===0?.030:.033)+(animation===2?.133667:.130667);
  const jump=animation===2?.4:.406;
  const scale=period/(speed*(fixed+.406));
  const airborne=Math.max(1/30,jump*scale*distance/100);
  const grounded=fixed*scale;
  return {distance,movement,movementMore,animation,airborne,grounded,additional,rate:1/(grounded+airborne)};
}
