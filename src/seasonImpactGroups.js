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

// https://tlidb.com/en/Combo — only uninterrupted cycles on one target.
// A full cycle uses three casts, even if the finisher lands more than once.
export function comboCycle(key,links,speed,reasons){
  const mod=k=>links.filter(m=>m.kind===k).reduce((total,m)=>total+m.value,0);
  const crescent=key==='Crescent_Slash';
  if(!crescent&&key!=='Serpent_Beam'){
    reasons.push('해당 스킬의 콤보 순서 미지원');
    return null;
  }
  const starter=(1+mod('starter-speed')/(100+speed))*(1+mod('starter-speed-more')/100);
  const finish=(crescent?.6:.67)*(1+mod('finisher-speed-more')/100);
  if(!(starter>0&&finish>0))reasons.push('콤보 공격 속도를 확인하세요.');
  const duration=(1+(crescent?1/.6:1))/starter+1/finish;
  const points=2*(1+mod('starter-points'));
  const more=links.filter(m=>m.kind==='finisher-hit-more').reduce((v,m)=>v*(1+m.value/100),1);
  const amp=1+points*(30+mod('finisher-amplification'))/100;
  const single=mod('finisher-single');
  if(single&&points>=mod('combo-deterioration'))reasons.push('콤보 피니시가 추가 부여하는 악화 대미지 미지원');
  if(mod('beam-contacts')>0)reasons.push('추가 광선의 동일 대상 감쇠 미지원');
  const flash=mod('combo-extra')?Math.min(mod('combo-extra-cap'),Math.floor(Math.max(0,speed)/mod('combo-speed-step')))*mod('combo-extra'):0;
  const hits=crescent?(single?1:3+Math.min(4,points)+flash):1+mod('finisher-recast');
  const ratio=hits*amp*more*(1+single*Math.min(points,mod('finisher-max'))/100);
  return {duration,weight:crescent?1+(6*83+100*ratio)/502:2+ratio};
}

export function resolveImpactGroup({key,b,rate,casts,links,hitChance,reasons,secondaryUnsupported,maxBurst,combo}){
  if(!b)return rate;
  const mod=kind=>links.find(m=>m.kind===kind)?.value;
  const shotgun=(n,falloff,more)=>groupDamage(n,falloff,hitChance,reasons,more);
  if(key==='Thunder_Focus'){
    const cost=100+links.filter(m=>m.kind==='focus-threshold').reduce((n,m)=>n+m.value,0);
    if(!(cost>0)||rate>Math.min(b.focusAttacks,b.focusDistance*5/2/cost)+1e-8)
      reasons.push('이동으로 획득한 주입 수치와 이동 외 공격 횟수를 확인하세요.');
    if(mod('focus-repeat')&&hitChance!==100)reasons.push('번개의 주입 후속 적중은 첫 적중이 확실할 때만 계산합니다.');
    return rate*(1+(mod('focus-repeat')??0));
  }
  if(key==='Thunder_Spike'){
    if(b.shadowContacts>0)reasons.push('그림자와 본체의 동시 적중 배율·마취 부여 순서 미지원');
    return casts;
  }
  if(key==='Frost_Impact'){
    if(b.spikeWaves>1+3*b.demolishCharge+(mod('spike-waves')??0))reasons.push('얼음 가시 생성 웨이브 수를 초과합니다.');
    if(!mod('flat-waves')&&(b.demolishCharge||b.spikeWaves>1))reasons.push('웨이브별 추가 대미지의 첫 적용 순서 미지원');
    return casts*b.spikeWaves*(1+(mod('spike-wave-more')??0)/100);
  }
  if(key==='Hammer_of_Ash'){
    if(b.hammerExplosions>3*(1+(mod('hammer-extra')??0))||b.hammerExplosions&&!b.demolishCharge)
      reasons.push('파괴 충전 소모 여부와 폭발 횟수를 확인하세요.');
    if(b.hammerShots>0&&b.hammerExplosions>0)reasons.push('투사체 직접 적중과 폭발의 적용 순서 미지원');
    const extra=1+(mod('hammer-more')??0)/100;
    const count=b.hammerExplosions+b.hammerShots;
    const total=shotgun(count+b.hammerHits,70);
    return casts*(b.hammerHits+(total-b.hammerHits)*(b.hammerExplosions?extra:1))*(b.demolishCharge?3.15:1);
  }
  if(combo){
    if(b.comboChain!==1||hitChance!==100)reasons.push('콤보 전 타격이 같은 적에 적중하는 조건만 지원합니다.');
    return casts*combo.weight/3;
  }
  if(key==='Tidewell'){
    const gain=mod('torrent-gain');
    const extra=gain?Math.min(mod('torrent-limit'),gain*Math.floor(b.terraCharges/mod('torrent-step'))):0;
    if(b.coldTorrents>2+extra)reasons.push('대지 충전으로 생성된 급류 수를 초과합니다.');
    if(mod('torrent-burst')&&mod('wave-stacks')!==maxBurst)reasons.push('급류 분출에 소모할 매직 버스트 최대 중첩을 확인하세요.');
    return rate*shotgun(b.coldTorrents,70)*(1+.05*b.slowStacks)*(1+(mod('torrent-burst')??0)/100);
  }
  if(key==='Haunting_Abomination'&&mod('batter-count')){
    // The measured contact rate replaces the periodic hit. Never add both.
    if(rate>Math.min(casts*b.terraCharges*mod('batter-count'),1/mod('batter-delay'))+1e-8)
      reasons.push('대지 충전 소모량과 공격 간격에 맞는 초당 공격 횟수를 선택하세요.');
    return rate*(1+mod('batter-more')/100);
  }
  if(key==='Savage_Charge'){
    if(b.finishRate>0&&mod('demolish-reset')&&!b.chargedFinish)reasons.push('최대 중첩에서 파괴 충전을 소모한 마지막 타격만 계산합니다.');
    return rate+b.finishRate*570/57*(b.chargedFinish?1.9:1);
  }
  if(key==='Charged_Pummel'){
    const n=b.pummelCharged?b.pummelStacks:0;
    const transfer=mod('field-transfer');
    if(b.fieldContacts&&(!b.pummelCharged||b.fieldContacts>1+Math.floor((2+.2*n)/.3+1e-8)))
      reasons.push('전기장 생성 조건과 지속 시간에 맞는 적중 횟수를 선택하세요.');
    const slam=transfer?1:1+.7*n;
    const field=22/438*(1+(transfer??0)*n/100);
    return rate*(slam+b.fieldContacts*field);
  }
  if(['Icy_Blade','Focused_Slash','Berserking_Blade','Flame_Slash','Whirlwind'].includes(key)){
    let share=b.slashShare/100;
    let normal=1,steep=1;
    if(key==='Focused_Slash'){
      if(mod('force-steep'))share=1;
      if(mod('consume-fervor')&&(b.shotFervor<5||share===0))reasons.push('전의 소모 직전 수치와 슬래시 비율을 확인하세요.');
      normal+=.004*b.shotFervor*(1+b.fervorBonus/100)*(1+(mod('fervor-standing')??0)/100);
      steep=normal*308/154*(1+(mod('consume-fervor')??0)/100);
    }
    if(key==='Berserking_Blade')steep=421/210*(1+(mod('blade-area-more')??0)/100);
    if(key==='Whirlwind'){
      if(mod('no-steep'))share=0;
      steep=398/199;
      if(mod('wind-blade')&&share>0)steep*=mod('wind-blade-contacts');
    }
    if(key==='Icy_Blade'){
      if(b.bladeBursts>0&&(!share||hitChance!==100||mod('blade-burst-more')===0))reasons.push('동결 대상의 첫 슬래시가 적중해야 폭발을 계산할 수 있습니다.');
      const extra=(shotgun(1+b.bladeBursts,70)-1)*213/142;
      steep=(1+extra*(1+(mod('blade-burst-more')??0)/100))*(1+(mod('blade-steep-more')??0)/100);
    }
    if(key==='Flame_Slash'){
      if(b.torrentContacts>3+2*Math.floor(b.torrentArea/115))reasons.push('대상에 닿은 화염 수가 생성 수를 초과합니다.');
      steep=shotgun(b.torrentContacts,50);
    }
    return casts*((1-share)*normal+share*steep);
  }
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
  if(key==='Blazing_Bullet'&&mod('blast-hit-more')){
    if(mod('small-explosions')||b.bombContacts!==2)reasons.push('본타와 한 번의 폭발이 모두 적중한 경우만 계산합니다.');
    return rate+casts*mod('blast-hit-more')/100;
  }
  if(key==='Blazing_Bullet'&&mod('small-explosions')){
    if(b.bombContacts!==2)reasons.push('본타와 원래 폭발의 적중을 먼저 확인하세요.');
    return rate+casts*shotgun(mod('small-explosions'),mod('small-explosion-falloff'));
  }
  return rate;
}
