import {SS14_EXTENSION_RULES} from './data/ss14ExtensionRules.generated.js';

// All counts describe a single target and a single volley. A volley with
// unknown ordering of misses cannot be replaced by an average hit count.
export function groupDamage(hits,falloff,hitChance,reasons,subsequent=1) {
  if(hits===0||hits===1)return hits;
  const rule=SS14_EXTENSION_RULES.pages['en/Shotgun_Effect'];
  if(!rule?.body.includes('The first effect hit deals 100% damage')||
     !rule.body.includes("Special Skills' Shotgun Effect")||!Number.isInteger(hits)||hits<1
     ||!Number.isFinite(falloff)||falloff<0||falloff>100){
    reasons.push('같은 대상에 대한 후속 적중 감쇠 계수 미지원');
    return 0;
  }
  if(hitChance!==100)reasons.push('같은 대상에 여러 발이 닿을 때 첫 적중 순서는 적중률 100%에서만 계산합니다.');
  return 1+(hits-1)*(1-falloff/100)*subsequent;
}

export function resolveImpactGroup({key,b,rate,casts,links,hitChance,reasons,secondaryUnsupported,maxBurst}){
  if(!b)return rate;
  const mod=kind=>links.find(m=>m.kind===kind)?.value;
  const shotgun=(n,falloff,more)=>groupDamage(n,falloff,hitChance,reasons,more);
  if(key==='Sparkle'){
    const interval=.25-(mod('spark-interval')??0);
    const duration=1.5*(1-(mod('spark-duration-loss')??0)/100);
    const repeats=mod('spark-repeat-hits')??0;
    if(Math.max(b.sparkHits,repeats)>1+Math.floor(duration/interval+1e-8))
      reasons.push('투사체 지속 시간과 적중 간격으로 가능한 횟수를 초과합니다.');
    // The newly generated projectile cannot generate a third projectile.
    return casts*(b.sparkHits+repeats*(mod('spark-chance')??0)/100);
  }
  if(key==='Shackles_of_Malice'){
    if(!b.chainCurses)return casts;
    if(hitChance!==100||secondaryUnsupported)
      reasons.push('사슬 적중 후 폭발의 적중 순서와 별도 추가 대미지 효율 미지원');
    const falloff=mod('curse-falloff');
    const multiplier=falloff===undefined?1:shotgun(2,falloff)-1;
    return casts*(1+multiplier*1.25**b.chainCurses*(1+(mod('curse-explosion')??0)/100));
  }
  if(key==='Thunder_Core'){
    const bolts=mod('no-jump-bolts');
    if(b.coreContacts>1&&(!b.coreNearby||bolts))
      reasons.push('같은 적에게 연속 점프하려면 10m 이내에 있고 점프할 수 있어야 합니다.');
    return rate*shotgun(b.coreContacts,70)*(1+(mod('core-frequency')??0)/100);
  }
  if(key==='Frost_Core')return rate*(b.coreNearby&&b.coreFrozen?1.32:1);
  if(['Psionic_Missile','Rain_of_Arrows','Electrifying_Shot'].includes(key)){
    const n=b.volleyContacts;
    if(n>b.volleySize)reasons.push('대상에 닿은 투사체 수가 발사 수를 초과합니다.');
    if(key==='Rain_of_Arrows'&&n>1&&mod('rain-tracking'))
      reasons.push('추적 보조의 후속 기본 계수와 샷건 계수 합산 방식 미지원');
    const coefficient=key==='Psionic_Missile'?80:key==='Rain_of_Arrows'?70:mod('shot-falloff');
    const more=1+Math.min(b.volleySize,mod('subsequent-cap')??0)*(mod('subsequent-more')??0)/100;
    const pulse=mod('landing-pulse')??0;
    if(pulse&&(n!==1||hitChance!==100||more!==1))
      reasons.push('파동이 참조할 폭발이 여러 개거나 불확실하면 대미지 계산 미지원');
    return casts*(shotgun(n,coefficient,more)+pulse/100);
  }
  if(key==='Blizzard'){
    const waves=3+(mod('extra-waves')??0);
    if(b.icicleWaves>waves)reasons.push('대상에 닿은 눈보라 횟수가 총 웨이브 수를 초과합니다.');
    if(b.icicleWaves>1&&b.blizzardDebuff===0&&hitChance!==100)reasons.push('눈보라 첫 디버프의 적용 순서 미지원');
    // Only waves after the first benefit when the target starts without the debuff.
    return casts*(b.icicleWaves+.1*Math.max(0,b.icicleWaves-(b.blizzardDebuff?0:1)));
  }
  if(key==='Fallen_Star'){
    const waves=mod('starfall-waves')??0;
    if(waves&&mod('comet-burst'))reasons.push('추가 유성과 매직 버스트 소모의 적용 순서 미지원');
    if(mod('comet-burst')&&mod('wave-stacks')!==maxBurst)reasons.push('매직 버스트 최대 중첩을 확인하세요.');
    return shotgun(b.cometHits,70)*(rate*(1+(mod('comet-burst')??0)/100)+waves*(1+(mod('starfall-more')??0)/100));
  }
  if(key==='Storm_Field'){
    const targets=b.currentTargets+b.currentAllies;
    if(targets>8+(mod('extra-current-targets')??0))reasons.push('전류가 적중할 수 있는 최대 대상 수를 초과합니다.');
    if(b.currentAllies||targets>8)reasons.push('아군과 추가 대상의 전류 보너스 중첩 순서 미지원');
    const strike=targets>=3;
    if(strike&&secondaryUnsupported)reasons.push('벼락의 별도 추가 대미지 효율 또는 증폭 미지원');
    if(mod('thunderstrike-more')&&(!strike||mod('wave-stacks')!==maxBurst))reasons.push('벼락 발동 대상과 매직 버스트 최대 중첩을 확인하세요.');
    if(strike&&mod('current-more'))reasons.push('변경된 전류 보너스의 벼락 적용 범위 미지원');
    const currents=1+(mod('current-more')??3)*b.currentTargets/100;
    const secondary=strike?(205+380)/(137+254)*(1+(mod('thunderstrike-more')??0)/100):0;
    return rate*currents*(1+secondary);
  }
  if(key==='Blazing_Bullet'&&mod('small-explosions')){
    if(b.bombContacts!==2)reasons.push('본타와 원래 폭발의 적중을 먼저 확인하세요.');
    return rate+casts*shotgun(mod('small-explosions'),mod('small-explosion-falloff'));
  }
  return rate;
}
