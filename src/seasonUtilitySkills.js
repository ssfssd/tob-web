import { resolveSeasonSkillLevel } from "./seasonSkillLevels.js";
import { SS14_LOG_COMPLETION } from "./data/ss14LogCompletion.generated.js";

export function inspectSeasonUtilitySkill(item, level) {
  const record = item.tlidbText.en;
  if(record.sourceRecordKey==='Thunderlight_Bond'&&level===20&&record.sourceSeasonEvidence?.actualSeason===14
    &&record.sourceSeasonEvidence.verificationComplete&&record.detail.includes('Damage triggers Lucky when buffs are persistent')
    &&record.detail.includes('The Thunderlight Sentry grants Euphoria to allies:')
    &&record.detail.includes('The Sentry lasts 5 s.')&&record.detail.includes("Skill's max base Sentry quantity is 1")
    &&record.detail.includes('+10.5% Numbed Effect')&&record.detail.includes('+20 % Numbed Effect')
    &&record.detail.includes('Mana Cost\n15\nCast Speed\n1.67 s\nCooldown\n3 s')){
    return {values:{manaCost:15,castTime:1/1.67,cooldown:3},blockers:[],
      mechanics:[{kind:'utility-skill',utility:'thunderlight',field:'thunderArea',duration:5,baseLimit:1}]};
  }
  if (record.sourceRecordKey === "Supreme_Descent" && record.season === "SS14"
    && record.detail === SS14_LOG_COMPLETION.records[item.id]?.en?.detail
    && record.detail.includes("Cooldown cannot be reduced below 0.2 s")
    && record.detail.includes("Teleports you and Clockwork Core to the target location.")) {
    return { values: { cooldown: 3.3, castTime: 1 }, blockers: [],
      mechanics: [{ kind: "utility-skill", utility: "supreme-descent", minimumCooldown: 0.2, charges: false, links: 4 }] };
  }
  if (record.sourceRecordKey !== "Compound_Tonic") return null;
  const resolved = resolveSeasonSkillLevel(item, level);
  if (resolved.blockers.length) return null;
  const text = resolved.item.tlidbText.en.detail;
  const restoration = text.match(/Restores ([\d.]+) % Max Life within ([\d.]+) s\nRestores ([\d.]+) Mana in ([\d.]+) s/u);
  if (!restoration || !text.includes("This skill's Restoration Effect and Duration are also affected by Elixir Effect and Duration")) return null;
  return { values: {}, blockers: [], progressionReceipt: resolved.receipt,
    mechanics: [{ kind: "utility-skill", utility: "restoration", lifePercent: +restoration[1], lifeDuration: +restoration[2], mana: +restoration[3], manaDuration: +restoration[4],
      ...(text.includes('At 15 Charging Progress, gains 1 Charge.')&&{chargeThreshold:15}) }] };
}

// Per-use values after linked supports only. Elixir bonuses and the timing of
// spending/recharging charges are not inferred from an enemy kill rate.
export function projectTonicSupports(components) {
  const links=components.filter(c=>c.category==='supports').flatMap(c=>c.calculations??[]);
  for(const component of components.filter(c=>c.category==='skills')){
    for(const entry of component.calculations??[]){
      const base=entry.mechanics?.find(m=>m.utility==='restoration');
      if(!base)continue;
      const attached=links.filter(link=>link.rowIndex===entry.rowIndex);
      if(!attached.length||attached.some(link=>link.blockers.length))continue;
      const mechanics=attached.flatMap(link=>link.mechanics??[]);
      const sum=kind=>mechanics.filter(m=>m.kind===kind).reduce((s,m)=>s+m.value,0);
      const instant=mechanics.filter(m=>m.kind==='instant-restoration');
      const effect=instant.reduce((v,m)=>v*(1+m.value/100),1+sum('tonic-effect')/100);
      const duration=instant.length?0:mechanics.filter(m=>m.kind==='tonic-duration-more')
        .reduce((v,m)=>v*(1+m.value/100),1+(sum('restoration-duration')+sum('tonic-duration'))/100);
      const linked={lifePercent:base.lifePercent*effect,mana:base.mana*effect,
        lifeDuration:base.lifeDuration*duration,manaDuration:base.manaDuration*duration};
      entry.mechanics=entry.mechanics.map(m=>m===base?{...m,linked}:m);
      for(const link of attached)for(const m of link.mechanics??[]){
        if(m.kind==='observed-tonic'){
          for(const [label,value,unit] of [['발동 기준 HP 회복량 (이론상 초당 최대 HP 대비)',linked.lifePercent,'%'],
            ['발동 기준 MP 회복량 (이론상 초당)',linked.mana,'']])link.supportFacts.push({label,value:value*m.value,unit,sourceText:m.sourceText});
        }
        if(m.kind==='casting-charge'&&base.chargeThreshold)link.supportFacts.push({
          label:'시전당 충전 진행도',value:base.chargeThreshold*m.value/100,unit:'',sourceText:m.sourceText});
        if(m.kind==='maximum-charges')link.supportFacts.push({
          label:'최대 충전 횟수 증가',value:m.value,unit:'회',sourceText:m.sourceText});
      }
    }
  }
}
