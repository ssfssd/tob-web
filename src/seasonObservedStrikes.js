// Observations describe attacks reaching ONE target before the hit roll.
// Cast rate and mana cost remain separate. No propagation to other targets.
export const observedStrikeFields={
  shieldContacts:{label:'시전당 대상에 닿는 방패 수',min:0,max:3,integer:true},
  stormStrikes:{label:'대상에 닿는 낙뢰 횟수 / 초',min:0,max:80},
  bladeContacts:{label:'대상에 닿는 칼날 횟수 / 초',min:0,max:4},
  terraStrikes:{label:'대지 공격 횟수 / 초 (시전 속도 반영 후)',min:0,max:1000},
  windStrikes:{label:'돌풍 공격 횟수 / 초 (보조의 빈도 보너스 제외)',min:0,max:1000},
  lightningBeamStrikes:{label:'대상에 닿는 광선 횟수 / 초 (썬더볼 포함)',min:0,max:1000},
  singleBladeStrikes:{label:'단일 투사체 경로의 대상 공격 횟수 / 초',min:0,max:1000},
  bladeOverlap:{label:'같은 시전의 다른 투사체도 대상에 적중',min:0,max:1,choices:[[0,'아니요'],[1,'예']]},
  sentryStrikes:{label:'보초병 공격 횟수 / 초 (거리 반영, 보조 빈도 제외)',min:0,max:1000},
  overflowSplits:{label:'보조를 제외한 분열 수',min:0,max:1000,integer:true},
  secondaryKill:{label:'다른 적 처치로 발생한 후속 공격',min:0,max:1,choices:[[0,'없음'],[1,'있음']]},
  overlappingShots:{label:'한 번에 대상에 닿는 투사체 수',min:1,max:100,integer:true},
  queuedBolts:{label:'발사 대기 중인 서리 화살 수',min:0,max:1000,integer:true},
  shellContacts:{label:'시전당 대상에 닿는 포탄 수',min:0,max:4,integer:true},
  splitShells:{label:'그중 분열 후 적중한 포탄 수',min:0,max:4,integer:true},
  barrageStrikes:{label:'대상에 닿는 탄막 공격 횟수 / 초',min:0,max:1000},
  barrageSpeed:{label:'투사체 속도 보너스 (%)',min:0,max:10000},
  bombContacts:{label:'시전당 대상에 닿는 탄환과 폭발 수',min:0,max:2,integer:true},
  extraPierces:{label:'기본 2회 외 추가 관통 횟수',min:0,max:1000,integer:true},
  hitPhase:{label:'한 번의 공격에서 대상에 닿는 부분',min:0,max:2,choices:[[0,'본타만'],[1,'후속타만'],[2,'여러 차례 적중']]},
  graspStrikes:{label:'대상에 닿는 손 공격 횟수 / 초',min:0,max:2},
  executeActive:{label:'대지 중앙에서 수확으로 처치',min:0,max:1,choices:[[0,'미적용'],[1,'적용']]},
  glacialSpikes:{label:'가시 공격 횟수 / 초 (유지율 반영, 보조 속도 제외)',min:0,max:2},
  spikeFrostbite:{label:'적중 직전 대상의 빙결 수치',min:0,max:100000},
  spikeContact:{label:'대상에 닿은 공격',min:0,max:1,choices:[[0,'찌르기만'],[1,'얼음 칼날도 적중']]},
  shotFervor:{label:'적중 직전 전의 수치',min:0,max:100,integer:true},
  fervorBonus:{label:'전의 효과 보너스 (%)',min:-100,max:10000},
  distantShot:{label:'대상과 거리',min:0,max:1,choices:[[0,'최대 배율 미도달'],[1,'원거리 최대 배율']]},
};

const channelBonus='This skill 21.5 % additional damage for every +1 additional Max Channeled Stack(s)';
const profiles={
  Frost_Spike:{checks:['spikeFrostbite','spikeContact'],lines:['Fires 2 Projectiles in its base state',
    '+1 Projectile Quantity when this skill hits an enemy with at least 60 Frostbite Rating',
    '+10 % additional damage when this skill hits an enemy with at least 30 Frostbite Rating',
    "This skill's Projectile Quantity is not affected by bonuses",
    '+8 % additional Damage for every +1 Projectile Quantity of this skill',
    "100 % of the increase or decrease on Skill Area is also applied to the Tracking Area of this skill's Shadows , up to 100 %"]},
  Focused_Shot:{checks:['shotFervor','fervorBonus','distantShot'],lines:['Gains Fervor when this skill hits',
    'Gains 5 Fervor Rating when this skill hits','+2 Projectile Penetration(s) for the skill when having Fervor',
    "For every 10 Fervor Rating , the skill's damage is additionall increased based on the distance between the character and the enemy, up to +4 % additional damage to a distant enemy. This skill is affected by Fervor Effect"]},
  Ice_Focus:{field:'glacialSpikes',lines:['Gains 30 Focus Pts when dealing damage to Frostbitten enemies. Interval: 0.4 s.',
    'Upon reaching 100 Focus Pts, creates an Ice Storm that follows the character. When there are enemies inside the storm, consumes 45 Focus Pts every 0.5 s to generate Glacial Spikes that deal Spell Cold Damage to the enemies',
    'For every 1% Focus Speed, +1% Focus Pts gained, up to +200%. The Ice Storm ends when Focus Pts drop to 0.']},
  Moons_Dawn:{phase:'spell-physical-damage',lines:['Moonblade:','Secondary Moonblade:',
    'Forks into 1-7 Projectile(s) on hit','Moonblade forks up to 1 time(s)',
    '+15 % Projectile Size for this skill for every +1 Projectile Quantity',
    '+25 % to the percentage of additional Skill Area gained from the Projectile Size of Secondary Moonblades launched by this skill',
    'Secondary Moonblades launched by this skill cannot return or be Recalled']},
  Ice_Shot:{phase:'weapon-attack-damage-coefficient',lines:['Icy Lances:','Explosion:','Inflicts Frostbite when this skill deals Hit Cold Damage']},
  Icebound_Beam:{phase:'spell-cold-damage',lines:['Cold Beam:','Icy Blade:',
    'Not affected by beam quantity bonuses and refraction attempt bonuses.','Projectile Quantity of this skill +1',
    'Every 1 Beam reflections of this skill will be converted into 2 Projectile Jumps','Projectile Quantity +1 for every 1 additional Beams',
    'The Projectiles shot by the skill can hit the same enemy.',"The skill's Shotgun Effect falloff coefficient is 65%."]},
  Scorching_Beam:{phase:'spell-fire-damage',lines:['Fire Beam:','Fire Explosion:',
    'The beams fired and explosions caused by the skill can hit the same enemy.',"The skill's Shotgun Effect falloff coefficient is 70%."]},
  Nether_Grasp:{field:'graspStrikes',bonus:'terraCharges',checks:['executeActive'],lines:[
    'Reaping enemies in the central area of Nether Terra eliminates enemies under 10 % Life',
    'The maximum stacks of Terra Charge are 1','Gain 1 stack of Terra Charge per 0.5 s',
    "Damage Over Time statuses inflicted by the skill can't be spread (excludes Ailments)",
    '+26 % additional damage for the skill for every Terra Charge consumed']},
  Chromatic_Shot:{checks:['secondaryKill','overlappingShots'],lines:['This skill fires 1 Projectile in its base state.',
    'Projectile Quantity of this skill +2','10 % chance for enemies to explode when defeated by this skill, dealing True Damage equal to 25 % of their Max Life to enemies within a 5 m radius',
    'The Projectiles shot by this skill can hit the same enemy',"This skill's Shotgun Effect falloff coefficient is 80%"]},
  Split_Shot:{checks:['secondaryKill'],lines:['Projectile Quantity of this skill +2',
    'In general, the Projectiles shot by this skill cannot hit the same enemy.',"The skill's Shotgun Effect falloff coefficient is 77%.",
    'After defeating enemies, Projectiles fired by this skill each have a 50% chance to fire 1 Projectile at up to 2 enemy(ies) within 8m']},
  Bombard:{field:'shellContacts',perCast:true,checks:['splitShells'],lines:['Fires 4 Projectile(s) in a row.',
    "The skill's Projectiles' effect after splitting -50 % additional damage"]},
  Blazing_Bullet:{field:'bombContacts',perCast:true,bonus:'extraPierces',lines:['The skill fires 1 Projectile in its base state',
    'Projectiles and their explosion can hit the same enemy.','+2 Penetration for this skill',
    '+7 % additional damage dealt by this skill for every 1 Projectile Penetration(s) this skill has']},
  Inexhaustible_Barrage:{field:'barrageStrikes',bonus:'barrageSpeed',lines:['The skill drops 1 wave of barrage in its base state.',
    'Each wave of barrage fires 1 Projectile by default.','Each channeled stack will grant a wave of barrage at the end of the channeling process.',
    'Projectile Quantity of this skill +5',"25 % of bonuses to Projectile Speed for this skill (up to 200 % ) also apply to this skill's additional damage",
    'Movement is not restricted when the skill is being channeled.']},
  Homing_Frost_Bolt:{bonus:'queuedBolts',checks:['overlappingShots'],lines:['Generates 1 additional Frost Bolt(s) for this skill for every +2 Projectile Quantity, up to +2',
    '+4 % additional damage for this skill for every 1 unfired Frost Bolt(s), up to +24 %','Base condensation time: 1s',
    'Cast Speed affects Frost Bolt condensation time at 55% efficiency',"This skill's Shotgun Effect falloff coefficient is 60%"]},
  Frost_Shield:{field:'shieldContacts',perCast:true,lines:['Frost Shield:','Lasts 5 s.','While the skill lasts, generates three Frost Shields around the caster,']},
  Lightning_Storm:{field:'stormStrikes',lines:['Strike once every 0.5s.','Lasts 5 s','This skill can summon up to 40 Lightning Storm(s)']},
  Forking_Thunder:{lines:['Electric spear forks up to 2 time(s)','Forks into 2 projectile(s) by default',
    'Bonuses to Projectile Quantity apply to the number of Secondary Projectiles for each fork, up to +6',
    'Secondary Projectiles launched by this skill cannot return or be Recalled .']},
  Thunderbolt_Overload:{bonus:'overflowSplits',lines:["This skill's Max Split Quantity is 3",
    "When this skill's Split Quantity exceed 3 , +30 % additional damage for each additional Split (this effect does not include Split Quantity provided by the Support Skill)"]},
  Ring_of_Blades:{field:'bladeContacts',bonus:'additionalChannelStacks',lines:[channelBonus,
    'For the same enemy, Projectiles can deal damage once every 0.25 s at the fastest',
    'Generates 1 Projectile for each channeling, up to 5 Projectile(s)','After channeling, Projectiles will remain for 5 s',
    'Movement is not restricted when the skill is being channeled','The orbiting radius of Projectiles is also affected by the skill\'s Skill Area bonuses.',
    'This skill is not affected by Projectile Size']},
  Whirlwind_Blade:{field:'singleBladeStrikes',lines:['This skill fires 1 Projectile in its base state.','It deals damage once every 0.25s.',
    'Projectiles will be automatically recovered after 5 s.','The Projectiles shot by the skill can hit the same enemy.',
    "The skill's Shotgun Effect falloff coefficient is 75%."]},
  Haunting_Abomination:{field:'terraStrikes',bonus:'terraCharges',lines:[
    'Haunting Terra expands gradually over its duration, gaining +20% additional Skill Area every 1 second, up to +120%',
    'The maximum stacks of Terra Charge are 1 .','Gain 1 stack of Terra Charge every 0.5 s.',
    '+26 % additional damage for the skill for every Terra Charge consumed']},
  Lightning_Beam:{field:'lightningBeamStrikes',lines:[
    'Every 2 time(s) this skill is cast, generates a Thunderbolt around the caster that follows the caster',
    'This skill generates up to 3 Thunderbolt(s)','The Thunderbolts last for 6 s',
    "For every +1 Beam(s), increases this skill's Thunderbolt generation upper limit by +1",
    'The number of Beams generated by this skill is not affected by Quantity bonuses',
    'The Beams fired by this skill are not affected by Beam Length bonuses',
    "100 % of the bonuses and additional bonuses for the skill's Beam Length is also applied to the skill's Skill Area",
    'No more Thunderbolts will be generated after reaching the upper limit.']},
  Flame_Core:{field:'sentryStrikes',lines:['Flame Core deals damage 1 time every 1 s.',"Skill's max base Sentry quantity is 1",
    'If you are within 10m from the Sentry placed by the skill, the Sentry has +20 % additional Cast Frequency']},
  Howling_Gale:{field:'windStrikes',bonus:'additionalChannelStacks',lines:[channelBonus,
    'Base Attack Frequency: 1.5','Each channeled stack +2.5 s Duration for Gale.','Each channeled stack +10% Skill Area for Gale.',
    'Each channeled stack increases Movement Speed for Gale.',"Bonuses and additional bonuses for Cast Speed are also applied to Gale's Attack Frequency"]},
};

export function bindObservedStrikes(locale,parsed,mechanics,options){
  const profile=profiles[locale.sourceRecordKey];
  if(!profile||!profile.lines.every(line=>locale.detail.includes(line)))return;
  const {field,perCast,bonus}=profile;
  const lines=new Set(profile.lines);
  if(field==='glacialSpikes'){
    lines.add(profile.lines.slice(1).join('\\n'));
    // The activation buff is projected once for the summoner's entire build.
    parsed.effects=parsed.effects.filter(e=>!['sealed-mana','skill-cold-damage'].includes(e.stat));
  }
  if(locale.sourceRecordKey==='Focused_Shot'&&options.combat){
    const {shotFervor,fervorBonus,distantShot}=options.combat;
    const scale=(1+fervorBonus/100)*(1+(options.linkedMechanics?.find(m=>m.kind==='shot-fervor-more')?.value??0)/100);
    if(Number.isFinite(scale)&&Number.isInteger(shotFervor)&&distantShot===1)
      parsed.effects.push({stat:'skill-damage',operation:'more',unit:'percent',value:4*Math.floor(shotFervor/10)*scale,sourceText:profile.lines[3]});
  }
  if(profile.phase){
    const phase=options.combat?.hitPhase;
    const stats=profile.phase.startsWith('spell')?[profile.phase+'-min',profile.phase+'-max']:[profile.phase];
    const pairs=stats.map(stat=>parsed.effects.filter(e=>e.stat===stat));
    if(!pairs.every(pair=>pair.length===2&&pair.every(e=>Number.isFinite(e.value))))return;
    // Never sum two coefficients into a single hit. A combined route needs
    // actual overlap/order and a second added-damage effectiveness receipt.
    const omitted=pairs.map(pair=>pair[phase===1?0:1]);
    parsed.effects=parsed.effects.filter(e=>!omitted.includes(e));
    mechanics.push({kind:'strike-route',field:'hitPhase',sourceText:pairs.flat().map(e=>e.sourceText).join('\n'),
      sourceUrl:locale.sourceUrl,sourcePageSha256:locale.sourcePageSha256});
    if(phase===1)parsed.missingAddedDamageEffectiveness=true;
  }
  if(field==='terraStrikes'||field==='graspStrikes'){
    const hit=field==='graspStrikes'
      ?locale.detail.match(/^Creates a Nether Grasp to hit enemies every 0\.5s, dealing ([\d.]+)-([\d.]+) Spell Erosion Damage and Reverse Knocking Back enemies toward the central area of Nether Terra$/mu)
      :locale.detail.match(/^Deals ([\d.]+)-([\d.]+) Spell Erosion Damage to enemies within it every 0\.65 s\. Bonuses and additional bonuses for Cast Speed are also applied to the Interval\.$/mu);
    if(!hit||!parsed.blockers.some(b=>b.sourceText===hit[0]))return;
    lines.add(hit[0]);
    if(field==='graspStrikes')parsed.missingAddedDamageEffectiveness=true;
    for(const [index,end] of ['min','max'].entries())
      parsed.effects.push({stat:'spell-erosion-damage-'+end,operation:'set',unit:'flat',value:Number(hit[index+1]),sourceText:hit[0]});
  }
  const source={sourceText:[...lines].join('\n'),sourceUrl:locale.sourceUrl,sourcePageSha256:locale.sourcePageSha256};
  parsed.blockers=parsed.blockers.filter(b=>!lines.has(b.sourceText));
  parsed.effects=parsed.effects.filter(e=>!profile.lines.includes(e.sourceText)||e.stat==='skill-duration');
  if(locale.sourceRecordKey==='Frost_Spike'&&options.combat){
    const rating=options.combat.spikeFrostbite;
    // Only the card's explicit +1 is additional. The two base projectiles are not a bonus.
    if(rating>=30)parsed.effects.push({stat:'skill-damage',operation:'more',unit:'percent',value:10,sourceText:profile.lines[2]});
    if(rating>=60)parsed.effects.push({stat:'skill-damage',operation:'more',unit:'percent',value:8,sourceText:profile.lines[4]});
  }
  mechanics.push({...source,kind:field?'observed-strikes':'single-target-route',field,perCast});
  for(const key of profile.checks??[])mechanics.push({...source,kind:'strike-route',field:key});
  if(field==='singleBladeStrikes')mechanics.push({...source,kind:'blade-overlap',field:'bladeOverlap'});
  if(!bonus)return;
  mechanics.push({...source,kind:'strike-bonus',field:bonus});
  if(options.combat===undefined)return;
  const count=options.combat[bonus];
  if(!Number.isFinite(count)||bonus!=='barrageSpeed'&&!Number.isInteger(count)||count<0||bonus==='terraCharges'&&count>(options.terraChargeMaximum??1)){
    parsed.blockers.push({...source,reason:'ss14-combat-state-required'});
    return;
  }
  const value=({overflowSplits:30*Math.max(0,count-3),terraCharges:26*count,additionalChannelStacks:21.5*count,
    queuedBolts:Math.min(24,4*count),barrageSpeed:Math.min(200,count)*.25,extraPierces:(2+count)*7})[bonus];
  parsed.effects.push({stat:'skill-damage',operation:'more',unit:'percent',value,sourceText:source.sourceText});
}
