import {cardHelp} from './seasonLinkedHelp.js';
import {castCycle,frostContacts,usesNaturalCharge} from './seasonDemolisher.js';
import {timedDemolisher,chargeTimeline} from './seasonChargeTimeline.js';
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

// A count is per cast, not per second. Only contacts on the same damage
// row can share the main hit. In particular, a jump is not a new projectile.
export function linkedContactWeight({record,links,hitChance,reasons,compound,projectileBonus}) {
  const get=kind=>links.find(m=>m.kind===kind)?.value;
  const extra=get('merge-chains'),volley=get('split-volley'),jump=get('overload-repeat'),offshoot=get('offshoot-hits');
  if(!extra&&!volley&&!jump&&!offshoot&&!(get('fang-volley')>1))return 1;
  if(compound)reasons.push('연속 적중 중 별도 발동과 적중 순서를 함께 계산하는 조합은 미지원입니다.');
  if(extra&&record?.sourceRecordKey==='Chain_Lightning'){
    if(get('secondary-chain')>0)reasons.push('다른 적을 우선하는 추가 사슬과 합류의 대상 선택 순서 미지원');
    return groupDamage(1+extra,get('merge-falloff'),hitChance,reasons);
  }
  if(volley&&record?.sourceRecordKey==='Split_Shot'){
    // SS14 Split Shot: 1 base + 2 innate + 2 on Volley. Kill projectiles
    // are separate and are guarded by secondaryKill at the call site.
    const text=record.detail??'';
    if(!text.includes('The skill fires 1 Projectile in its base state.')||!text.includes('Projectile Quantity of this skill +2')
      ||!text.includes("The skill's Shotgun Effect falloff coefficient is 77%."))reasons.push('분열 사격 기본 투사체 수와 감쇠 계수 미지원');
    if(volley>5)reasons.push('일제 사격 적중 수가 발사 수를 초과했습니다.');
    return groupDamage(volley,77,hitChance,reasons);
  }
  // 564323 has equal coefficients for rows 381 and 382. This equivalence
  // does not extend to an arrow-specific bonus or to simultaneous chains.
  if(offshoot&&record?.sourceRecordKey==='Lightning_Shot'){
    if(projectileBonus)reasons.push('화살 전용 보정과 독립 번개 사슬의 분리 계산 미지원');
    if(hitChance!==100)reasons.push('독립 번개 사슬은 첫 타격 적중률을 100%로 선택하세요.');
    return 1+offshoot;
  }
  // 531 is reused on each landing, 1321 on each sequential small fang.
  if(jump&&record?.sourceRecordKey==='Thunderbolt_Overload')return 1+jump;
  if(get('fang-volley')>1&&record?.sourceRecordKey==='Hounds_Fangs')return get('fang-volley');
  reasons.push('보조의 반복 적중 대상 스킬 미지원');
  return 1;
}

// https://tlidb.com/en/Combo — only uninterrupted cycles on one target.
// A full cycle uses three casts, even if the finisher lands more than once.
export function comboCycle(key,links,speed,reasons){
  const mod=k=>links.filter(m=>m.kind===k).reduce((total,m)=>total+m.value,0);
  const crescent=key==='Crescent_Slash';
  const spectral=key==='Spectral_Slash';
  if(!crescent&&!spectral&&key!=='Serpent_Beam'){
    reasons.push('해당 스킬의 콤보 순서 미지원');
    return null;
  }
  const starter=(1+mod('starter-speed')/(100+speed))*(1+mod('starter-speed-more')/100);
  const finish=(crescent||spectral?.6:.67)*(1+mod('finisher-speed-more')/100);
  if(!(starter>0&&finish>0))reasons.push('콤보 공격 속도를 확인하세요.');
  const duration=(1+(crescent?1/.6:1))/starter+1/finish;
  const points=2*(1+mod('starter-points'));
  const more=links.filter(m=>m.kind==='finisher-hit-more').reduce((v,m)=>v*(1+m.value/100),1);
  const amp=1+points*(30+mod('finisher-amplification'))/100;
  if(spectral)return {duration,points,finisher:127/406*amp*more};
  const single=mod('finisher-single');
  if(single&&points>=mod('combo-deterioration'))reasons.push('콤보 피니시가 추가 부여하는 악화 대미지 미지원');
  if(mod('beam-contacts')>0)reasons.push('추가 광선의 동일 대상 감쇠 미지원');
  const flash=mod('combo-extra')?Math.min(mod('combo-extra-cap'),Math.floor(Math.max(0,speed)/mod('combo-speed-step')))*mod('combo-extra'):0;
  const hits=crescent?(single?1:3+Math.min(4,points)+flash):1+mod('finisher-recast');
  const ratio=hits*amp*more*(1+single*Math.min(points,mod('finisher-max'))/100);
  return {duration,weight:crescent?1+(6*83+100*ratio)/502:2+ratio,
    ...(key==='Serpent_Beam'&&{finisher:ratio,withoutPoints:hits*more})};
}

// Weight isolated volleys by the number of channel steps. Self-Destruct
// removes the caster's resources and never adds to damage dealt to the enemy.
export function resolveChannelGroup({route,phase,links,casts,hitChance,reasons,unsupported}){
  const get=kind=>links.find(m=>m.kind===kind)?.value;
  const ice=get('ring-blade')!==undefined;
  const large=get('chilling-large');
  if(!ice&&!large&&get('immolate-stacks')===undefined)return null;
  if(!route?.primary||!route.secondary||route.maxStacks!==5||!Number.isInteger(phase)){
    reasons.push('광선의 본타·후속타 계수와 최대 중첩을 확인하세요.');
    return null;
  }
  const ratio=route.secondary/route.primary;
  if(phase===2&&(hitChance!==100||unsupported))
    reasons.push('동시 적중은 적중률 100%이고 별도 플랫 대미지·행운 보정이 없을 때만 계산합니다.');
  if(large){
    if(ice)reasons.push('추가 발사와 대형 고드름이 함께 닿는 순서 미지원');
    if(phase===0)reasons.push('대형 고드름이 적중하는 타격 형태를 선택하세요.');
    const small=get('chilling-small'),scale=get('chilling-coefficient')/100;
    const first=get('chilling-first')===1?scale:1;
    // 127219 has the same 35% retained fraction on both blade sizes.
    // Only the first blade escapes falloff, including mixed volleys.
    const total=small+large*scale;
    if(large+small>1&&hitChance!==100)reasons.push('여러 고드름의 첫 적중은 적중률 100%에서만 계산합니다.');
    const blades=casts/route.maxStacks*(first+(total-first)*.35);
    return {blades,targetRate:phase===1?blades:casts+ratio*blades};
  }
  if(ice){
    const n=get('ring-blade'),extra=get('ring-frozen');
    if(phase===0&&(n||extra)||phase===1&&extra||phase===2&&!(n||extra))
      reasons.push('선택한 광선·고드름 적중 형태와 입력한 횟수가 다릅니다.');
    if(extra>casts*hitChance/100)reasons.push('동결 대상에 추가 발사한 횟수가 광선 적중 횟수를 초과했습니다.');
    const shared=get('ring-shared')??0;
    if(shared>0&&(!n||shared>casts/route.maxStacks+1e-8||shared>extra))
      reasons.push('동시 적중 횟수가 최대 중첩과 동결 고드름의 적중 횟수를 초과했습니다.');
    // Each shared projectile adds one subsequent hit, not another first hit.
    const blades=casts/route.maxStacks*groupDamage(n,65,hitChance,reasons)+extra-shared*.65;
    return {blades,targetRate:phase===1?blades:casts+ratio*blades};
  }
  const explosions=casts*get('immolate-explosions')/get('immolate-stacks');
  if(phase!==0&&!(explosions>0))reasons.push('폭발이 발생하는 채널링 중첩 수를 확인하세요.');
  const first=get('immolate-order')===1;
  const targetRate=phase===0?casts:phase===1?explosions:
    casts+explosions*(first?ratio-.7:.3*ratio);
  const self=cardHelp(763);
  return {explosions,targetRate,self:{rate:explosions,baseRemoval:self.cost,increasePerStack:self.selfIncrease}};
}

export const chargeModeField={label:'파괴 에너지 사용',defaultValue:0,min:0,max:2,integer:true,
  choices:[[0,'입력한 소모·적중값'],[1,'자연 회복 상한까지 소모·적중'],[2,'시각별 공격·충전']]};
export const chargeFields=['leapStacks','fissureHits','demolishCharge','chargedFinish','pummelCharged'];
export function chargeSkill(record){
  return record?.tags?.includes('Demolisher')&&['Leap_Attack','Groundshaker','Savage_Charge','Charged_Pummel','Hammer_of_Ash','Frost_Impact'].includes(record.sourceRecordKey);
}

// A sustained ceiling, never an estimate of the initial charge or of resets.
// The SS14 cards pin 4 s for Leap Attack and 3 s for the other routes.
export const chargeRecovery=effects=>effects.reduce((n,e)=>e.stat==='demolisher_charge_recovery_speed'
  &&e.operation==='add_percent'?n+e.value:n,0);
export function regularCharge(record,b,casts,recovery,links,reasons,maxRate=casts,gear={}){
  if(!chargeSkill(record)||record.sourceRecordKey==='Groundshaker'||!b)return;
  const interval=(record.sourceRecordKey==='Leap_Attack'?4:3)/(1+recovery/100);
  const rate=record.sourceRecordKey==='Savage_Charge'?b.finishRate:record.sourceRecordKey==='Charged_Pummel'?b.pummelRate:casts;
  const max=Math.min(rate,1/interval);
  if(!(interval>0&&Number.isFinite(interval)))reasons.push('파괴 에너지 회복 속도를 확인하세요.');
  const key=record.sourceRecordKey;
  const automatic=usesNaturalCharge(key,b);
  if(timedDemolisher(key)){
    const {spentMore,formation,nearMore}=gear;
    if(!automatic&&key==='Leap_Attack'&&spentMore&&b.demolishCharge===undefined)
      reasons.push('파괴 전투화 적용을 위해 파괴 에너지 소모 여부를 선택하세요.');
    return {interval,max,automatic,...(spentMore&&{spentMore}),...(formation&&{formation,nearMore:b.sentryNear===1?nearMore:0}),
      ...(b.chargeMode===2?chargeTimeline(key,b,interval,rate,maxRate,reasons,formation)
      :automatic&&castCycle(interval,rate))};
  }
  if(automatic&&links.some(m=>m.kind==='demolish-reset'))
    reasons.push('최대 중첩에서 충전을 초기화할 때는 마지막 타격의 실제 소모 여부를 선택하세요.');
  return {interval,max,automatic,...(automatic&&{share:rate>0?max/rate:0})};
}

export function resolveImpactGroup({key,b,missingStrikeInput,rate,casts,links,hitChance,reasons,secondaryUnsupported,maxBurst,combo,critical,critDamage,increaseFactor,burstChargeSpeed,shadowMultiplier=1,charge,shadowNumbed}){
  if(!b)return rate;
  const mod=kind=>links.find(m=>m.kind===kind)?.value;
  // A rebound skill may already have an accuracy but no observed contacts.
  // The required field is blocking DPS. A missing count says nothing about falloff.
  const shotgun=(n,falloff,more)=>missingStrikeInput&&!Number.isFinite(n)
    ?NaN:groupDamage(n,falloff,hitChance,reasons,more);
  if(key==='Leap_Attack')return (charge?.contactsPerSecond??casts)*(charge?.spentMultiplier??1)*(1+(charge?.nearMore??0)/100);
  if(key==='Wilt_Spike'){
    const wave=n=>shadowMultiplier*shotgun(n,cardHelp(136).falloff);
    return casts*(1+wave(b.wiltShadows))+(mod('wilt-shadow-rate')??0)*wave(mod('wilt-extra-shadows')??0);
  }
  if(key==='Corrosion_Focus'){
    if(b.orbContacts>1+(mod('orb-extra')??0))reasons.push('실제 생성되는 침식 오브 수를 초과했습니다.');
    if(b.orbFrequency>1/.15+1e-8)reasons.push('침식 오브의 0.15초 발동 간격을 초과했습니다.');
    if(b.orbLimit&&b.orbFrequency>6.5/.1/50+1e-8)reasons.push('침식 오브의 기본 주입 회복량을 초과했습니다.');
    return rate*shotgun(b.orbContacts,mod('orb-falloff'))*(1+(mod('orb-more')??0)/100);
  }
  if(key==='Flame_Jet'){
    const fixed=mod('jet-taken')!==undefined;
    const interval=.7*(1+(mod('bomb-interval')??0)/100)/(fixed?1:1+b.jetSpeed/100);
    const intervalKnown=fixed||b.jetSpeed!==undefined;
    if((intervalKnown&&!(interval>0))||b.jetBombs>2+(mod('bomb-count')??0))reasons.push('화염탄 분출 간격과 수량을 확인하세요.');
    if(b.jetBombs>1)reasons.push('여러 화염탄의 동일 대상 적중 감쇠 미확인');
    if(fixed&&b.jetSplit)reasons.push('작은 연소 지면 보조는 분열을 허용하지 않습니다.');
    if(b.jetBombs&&secondaryUnsupported)reasons.push('분출과 화염탄에 적용할 별도 플랫 대미지·행운 계수 미확인');
    let bonus=1;
    if(mod('bomb-burst')){
      if(!(maxBurst>0&&burstChargeSpeed>0))reasons.push('화염탄에 소모할 매직 버스트 최대 중첩과 충전 속도를 확인하세요.');
      else{
        // Full charge is spent at the next eruption, never on each projectile.
        const every=Math.max(1,Math.ceil(2/(interval*burstChargeSpeed)-1e-10));
        bonus+=mod('bomb-burst')/100*maxBurst/every;
      }
    }
    const bombs=b.jetBombs*(110+205)/(17+31)*(b.jetSplit?.5:1)*bonus;
    return b.jetActive/100/interval*(b.jetEruption+bombs);
  }
  if(key==='Marked_Rain_of_Arrows'){
    const channel=mod('rain-channel');
    const doubled=mod('rain-double');
    const chance=critical/100;
    if(!Number.isFinite(chance)||!Number.isFinite(critDamage)||hitChance!==100)
      reasons.push('표식 화살비의 첫 적중과 크리티컬 확률을 확인하세요. 적중률 100%만 지원합니다.');
    if(secondaryUnsupported)reasons.push('표식 화살과 폭발 화살의 별도 플랫 대미지·행운 보정은 미지원입니다.');
    if(mod('rain-true')>0&&!(chance>0))reasons.push('표식 폭파에는 크리티컬이 필요합니다.');
    let arrows=shotgun(b.rainContacts,70);
    if(doubled!==undefined){
      if(doubled<b.rainContacts)reasons.push('수량 두 배일 때 적중 수가 기본 적중 수보다 적습니다.');
      arrows+=(shotgun(doubled,70)-arrows)*chance;
    }
    const bonus=cardHelp(718).criticalTaken/100*(1+(mod('rain-mark')??0)/100);
    const marked=1+chance*critDamage*bonus/(1+chance*(critDamage-1));
    const extra=mod('rain-extra')??0;
    if(extra&&!b.markedBefore)reasons.push('포커스의 추가 화살은 적중 전 표식이 있는 대상만 선택합니다.');
    if(channel&&extra)reasons.push('채널링으로 변경되면 표식 화살을 발사하지 않습니다.');
    const initial=channel?0:b.markedBefore?marked:1;
    const groups=(mod('rain-original')??1)+extra;
    const first=mod('rain-first')??groups;
    // 284905: only explosive arrows (damage index 1) use 30% retention.
    // Count each marked arrow once. The critical count is already averaged.
    const blasts=groups*arrows-(b.rainContacts>0?(groups-first)*.7:0);
    return casts*(groups*initial+162/35*blasts*marked)*(1+(mod('rain-speed')??0)/100);
  }
  if(key==='Arrow_Einherjar'){
    const limit=5+(mod('arrow-cap')??0);
    const quantity=3+(b.arrowStacks===limit?(mod('arrow-full')??0):0);
    if(b.arrowStacks>limit)reasons.push('화살의 영령 버프의 최대 중첩을 초과했습니다.');
    if(b.arrowHits>quantity)reasons.push('대상에 닿는 화살이 현재 발사 수량을 초과했습니다.');
    // Observed stacks already include deployment count and time since placement.
    if((1+(mod('arrow-interval')??0))*(1-.1*b.deployedSentries)<=0)
      reasons.push('화살의 영령 버프 획득 간격을 확인하세요.');
    return rate*shotgun(b.arrowHits,70)*1.08**b.arrowStacks*(1+(mod('arrow-frequency')??0)/100);
  }
  if(key==='Ghost_Blade_Einherjar'){
    const noBlast=mod('ghost-continuous')>0;
    if(noBlast&&b.ghostOverlap!==0)reasons.push('폭발하지 않는 보조를 사용 중입니다. 유령 칼날만 선택하세요.');
    if(!noBlast&&b.ghostOverlap===2)reasons.push('유령 칼날과 폭발의 중복 적중 감쇠 미확인');
    if(noBlast&&mod('ghost-maximum'))reasons.push('멈추지 않는 연속 공격의 최대 카운팅 재시작 순서 미확인');
    const max=Math.ceil(b.ghostChance/100);
    // Use the observed rate of all throws, including the post-series delay.
    // A forced maximum changes this throw only, never adds another throw.
    const increment=.15*b.deployedSentries*(1+(mod('ghost-increment-more')??0)*b.deployedSentries/100);
    const p=(mod('ghost-maximum')??0)/100;
    const finish=(1+increment*max)*(b.ghostOverlap===1?185/93*(1+Math.min(mod('ghost-cap')??0,Math.floor(b.ghostChance))*(mod('ghost-explosion')??0)/100):1);
    const extra=b.ghostChance/100;
    const full=1+extra-max;
    const other=max+increment*max*(max-1)/2;
    // The blade in 623651 has no shotgun coefficient. Count confirmed
    // damaging contacts, never the number of projectiles made available.
    const hits=noBlast?1+(mod('ghost-contacts')??0):1;
    return hits*rate*((other*(1-p)+finish*(max*p+full))/(1+extra));
  }
  if(key==='Thunder_Focus'){
    const cost=100+links.filter(m=>m.kind==='focus-threshold').reduce((n,m)=>n+m.value,0);
    if(!(cost>0)||rate>Math.min(b.focusAttacks,b.focusDistance*5/2/cost)+1e-8)
      reasons.push('이동으로 획득한 주입 수치와 이동 외 공격 횟수를 확인하세요.');
    if(mod('focus-repeat')&&hitChance!==100)reasons.push('번개의 주입 후속 적중은 첫 적중이 확실할 때만 계산합니다.');
    return rate*(1+(mod('focus-repeat')??0));
  }
  if(key==='Thunder_Spike'){
    if(!b.shadowContacts)return casts;
    if(!Number.isFinite(shadowNumbed)){
      reasons.push('환영 적중 직전의 마취 중첩을 입력하세요.');
      return casts;
    }
    return casts*(1+shadowMultiplier*shadowNumbed*shotgun(b.shadowContacts,cardHelp(136).falloff));
  }
  if(key==='Frost_Impact')return frostContacts({b,casts,charge,links,reasons,hitChance})*(1+(charge?.nearMore??0)/100);
  if(key==='Hammer_of_Ash'){
    if(b.hammerExplosions>3*(1+(mod('hammer-extra')??0))||b.hammerExplosions&&!b.demolishCharge&&!charge?.automatic)
      reasons.push('파괴 충전 소모 여부와 폭발 횟수를 확인하세요.');
    if(b.hammerShots>0&&b.hammerExplosions>0)reasons.push('투사체 직접 적중과 폭발의 적용 순서 미지원');
    const extra=1+(mod('hammer-more')??0)/100;
    const count=b.hammerExplosions+b.hammerShots;
    const total=shotgun(count+b.hammerHits,70);
    const charged=b.hammerHits+(total-b.hammerHits)*(b.hammerExplosions?extra:1);
    if(charge?.automatic){
      const normal=shotgun(b.hammerHits+b.hammerShots,70);
      return casts*(normal*(1-charge.share)+charged*3.15*charge.share);
    }
    return casts*charged*(b.demolishCharge?3.15:1);
  }
  if(combo){
    if((b.comboChain!==1&&!(missingStrikeInput&&b.comboChain===undefined))||hitChance!==100)
      reasons.push('콤보 전 타격이 같은 적에 적중하는 조건만 지원합니다.');
    if(key==='Spectral_Slash'){
      const replaced=mod('spectral-replace');
      const allowed=replaced??(Math.min(4,combo.points)+(mod('spectral-extra')??0));
      if(replaced&&mod('spectral-extra'))reasons.push('분신을 교체하면서 추가 분신을 생성하는 순서 미확인');
      if(b.spectralContacts>allowed)reasons.push('각인된 대상에 닿는 분신 수가 생성 한도를 초과했습니다.');
      if(!b.spectralMark&&b.spectralContacts>0&&!replaced)reasons.push('각인이 없는 적에게 분신을 적용할 수 없습니다.');
      const mark=cardHelp(392);
      // Starter 1 applies the mark after hitting. It is removed at the end.
      const after=1+(b.spectralMark?mark.damageTaken:0)/100;
      // The repeated attack in 358900 has no shotgun record. Its kill
      // explosion, like that in 626480, uses the second damage row (983).
      const impacts=replaced?b.spectralContacts+(mod('spectral-forward')??0):1+shotgun(b.spectralContacts,70);
      const bombs=mod('spectral-bombs')??0,first=mod('spectral-groups')??0;
      const detonations=(first+(bombs-first)*.30)*101/127;
      return casts*(1+after*(1+combo.finisher*(impacts+detonations)))/3;
    }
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
    return rate+b.finishRate*570/57*(1+.9*(charge?.share??b.chargedFinish));
  }
  if(key==='Charged_Pummel'){
    const share=charge?.share??b.pummelCharged;
    const n=b.pummelStacks;
    const transfer=mod('field-transfer');
    if(b.fieldContacts&&(!b.pummelCharged&&!charge?.automatic||b.fieldContacts>1+Math.floor((2+.2*n)/.3+1e-8)))
      reasons.push('전기장 생성 조건과 지속 시간에 맞는 적중 횟수를 선택하세요.');
    const bonus=transfer?0:.7*n;
    const field=22/438*(1+(transfer??0)*n/100);
    return rate*(1+share*(bonus+b.fieldContacts*field));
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
    const chain=mod('spark-chain');
    if(chain!==undefined){
      const perProjectile=Math.floor(duration*mod('spark-chain-rate')+1e-8);
      if(chain>perProjectile)reasons.push('번개 사슬 횟수가 투사체 지속 시간을 초과합니다.');
      if(chain&&(secondaryUnsupported||mod('spark-chance')>0))reasons.push('추가 투사체와 번개 사슬의 보정·중복 적중 미지원');
      // The 36% field belongs to each projectile volley. The loss changes
      // that field in percentage points. Lightning has a separate damage row.
      const follow=mod('spark-follow')??0;
      const projectiles=shotgun(1+follow,64+(mod('spark-loss')??0));
      const followedChains=mod('spark-extra-chain')??0;
      const lightning=chain+followedChains;
      if(followedChains>perProjectile*follow)
        reasons.push('번개 사슬 적중 횟수가 투사체별 지속 시간을 초과했습니다.');
      return casts*(b.sparkHits*projectiles+lightning*mod('spark-chain-base')/((43+810)/2));
    }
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
    // Missing contacts are reported by the required strike controls. No
    // shotgun falloff can be checked until the number of contacts is known.
    if(b.coreContacts===undefined)return NaN;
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
  if(key==='Inexhaustible_Barrage'&&mod('carpet-rate')!==undefined){
    // Observed contacts already incorporate missed waves and the shorter
    // interval. Equal-weight projectiles only need their mean wave index.
    if(!(increaseFactor>0)||!Number.isFinite(mod('carpet-average')))
      reasons.push('탄막의 적중별 웨이브 증가 횟수와 증가 대미지를 확인하세요.');
    return rate*(1+mod('carpet-average')*mod('carpet-rate')/100/increaseFactor);
  }
  if(key==='Blizzard'){
    const empower=mod('blizzard-empower');
    const waves=empower!==undefined?1:3+(mod('extra-waves')??0);
    if(b.icicleWaves>waves)reasons.push('대상에 닿은 눈보라 횟수가 총 웨이브 수를 초과합니다.');
    if(b.icicleWaves>1&&b.blizzardDebuff===0&&hitChance!==100)reasons.push('눈보라 첫 디버프의 적용 순서 미지원');
    if(mod('carpet-rate')!==undefined){
      const first=mod('carpet-first');
      if(first+b.icicleWaves>waves+1)reasons.push('눈보라의 증가 횟수와 적중 웨이브 수를 확인하세요.');
      if(!(increaseFactor>0))reasons.push('웨이브에 적용할 증가 대미지 합계 미확인');
      let equivalent=0;
      for(let i=0;i<b.icicleWaves;i++){
        const taken=(b.blizzardDebuff||i>0)?1+.1*(1+(empower??0)/100):1;
        equivalent+=taken*(1+(i+first)*mod('carpet-rate')/100/increaseFactor);
      }
      return casts*equivalent;
    }
    // Only waves after the first benefit when the target starts without the debuff.
    return casts*(b.icicleWaves+.1*(1+(empower??0)/100)*Math.max(0,b.icicleWaves-(b.blizzardDebuff?0:1)));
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
