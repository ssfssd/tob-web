// SS14 175116 modifies only the action consuming a charge. 168890
// grants one on Sentry use, independently of the enemy proximity modifier.
const boots='gear-tlidb-com-cn-boots-of-devastation';
const belt='gear-tlidb-com-cn-formation-breaker';
const stamp={
  [boots]:'f3f581da7ae4bbe53799f487f472c7876e2dfe6d26d90f25d08e86b1c855e88e',
  [belt]:'3286ca183497b6bf9e42ff58437b13a624fd06d0e46a77fd600404b1ec89d5c3',
};
const hosts=new Set(['skills-tlidb-com-cn-leap-attack','skills-tlidb-com-cn-frost-impact']);
const utility='skills-tlidb-com-cn-thunderlight-bond';
export function bindChargeGear(id,record,build,effects,blockers){
  if(!stamp[id]||record.sourcePageSha256!==stamp[id])return;
  const active=(build.skills?.active??[]).map(row=>row?.skillId).filter(Boolean);
  // Do not silently drop a Warcry, a damaging Sentry's speed, or other
  // unmodelled actions that could benefit from these two cards.
  if(!active.some(k=>hosts.has(k))||active.some(k=>!hosts.has(k)&&k!==utility))return;
  if(id===boots){
    const action=effects.find(e=>e.sourceText==='+(30–40) % additional skill damage when Demolisher Charge is consumed');
    if(!action)return;
    const valid=Number.isFinite(action.value)&&action.value>=30&&action.value<=40;
    return {chargeGear:{spentMore:action.value},blockers:valid?blockers:
      [...blockers,{sourceText:action.sourceText,reason:'파괴 전투화의 추가 대미지 수치를 선택하세요.'}],
      effects:effects.filter(e=>e!==action&&e.stat!=='warcry_effect')};
  }
  const use=blockers.find(b=>b.sourceText==='Gains Demolisher Charge when using Sentry Skills. Interval: 0.25s');
  const near=effects.find(e=>e.stat==='damage_taken'&&e.operation==='more'&&e.value===30
    &&e.condition==='by enemies in proximity to Sentries');
  if(!use||!near)return;
  return {chargeGear:{formation:active.includes(utility),nearMore:near.value},
    blockers:blockers.filter(b=>b!==use),
    effects:effects.filter(e=>e!==near&&!(e.condition==='for Sentry Skills'&&['attack_speed','cast_speed'].includes(e.stat)))};
}

export function chargeEquipment(gear){
  const result={};
  for(const entry of gear)if(entry.status==='mapped'&&entry.chargeGear)Object.assign(result,entry.chargeGear);
  return result;
}
