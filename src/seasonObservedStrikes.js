// Observations describe attacks reaching ONE target before the hit roll.
// Cast rate and mana cost remain separate. No propagation to other targets.
export const observedStrikeFields={
  shadowPhase:{label:'대상에 적중한 어둠의 탄환',min:0,max:2,choices:[[0,'폭발만'],[1,'투사체만'],[2,'투사체와 폭발 모두 · 미지원']]},
  burnBase:{label:'평균 기본 점화 대미지 (주입·자동 반영분 제외)',min:0,max:1e12},
  burnMode:{label:'점화 유지 조건',min:0,max:1,choices:[[0,'점화 유지율 직접 선택'],[1,'겹치지 않는 점화 부여 횟수']]},
  burnObserved:{label:'선택한 점화 유지율 (%) 또는 초당 실제 부여 횟수',min:0,max:100},
  burnExplosions:{label:'대상에 실제 적중한 점화 폭발 횟수 (초당)',min:0,max:100},
  burnOtherIgnite:{label:'폭발 직전 다른 출처의 점화 DPS (방어 적용 후)',min:0,max:1e18},
  wiltBuff:{label:'적중 직전 4초 내 윌트 스파이크 버프 중첩',min:0,max:5,integer:true},
  wiltShadows:{label:'직접 찌르기마다 같은 적에 닿은 환영 수',min:0,max:100,integer:true},
  laterStatusShare:{label:'유지한 상태 이상 중 같은 발사의 후속타에서 생긴 비율 (%)',min:0,max:100},
  wiltStacks:{label:'이 스킬의 평균 몰락 중첩 (추가 부여 보조 제외)',min:0,max:30},
  settledPerHit:{label:'이 스킬의 적중당 실제 정산되는 악화 중첩',min:0,max:99},
  corrosionOnTerra:{label:'대상 위치',min:0,max:1,choices:[[0,'침식 지면 밖'],[1,'침식 지면 위']]},
  corrosionSplit:{label:'대상에 닿은 부식탄',min:0,max:1,choices:[[0,'분열 전'],[1,'분열 후 한 발']]},
  corrosionWiltBase:{label:'평균 기본 몰락 대미지 (주입·자동 반영분 제외)',min:0,max:1e12},
  orbFrequency:{label:'침식 오브가 범위 대미지를 준 횟수 (초당)',min:0,max:100},
  orbContacts:{label:'한 번에 같은 대상에 닿는 오브 수',min:1,max:3,integer:true},
  orbLimit:{label:'오브 발동 구간',min:0,max:1,choices:[[0,'주입 소모 중인 짧은 구간'],[1,'기본 회복으로 지속 사용']]},
  jetActive:{label:'적이 화염 지면 안에 있는 시간 비율 (%)',min:0,max:100},
  jetSpeed:{label:'분출 간격에 적용되는 최종 시전 속도 보너스 (%)',min:0,max:10000},
  jetBombs:{label:'분출당 대상에 닿는 화염탄 수',min:0,max:8,integer:true},
  jetSplit:{label:'대상에 닿는 화염탄',min:0,max:1,choices:[[0,'분열 전'],[1,'분열 후']]},
  jetEruption:{label:'분출 자체도 대상에 적중',min:0,max:1,choices:[[0,'아니요'],[1,'예']]},
  rainContacts:{label:'기본 폭발 화살 5개 중 대상에 닿는 수',min:0,max:5,integer:true},
  markedBefore:{label:'첫 화살 적중 직전 표식',min:0,max:1,choices:[[0,'없음'],[1,'일반 표식 적용 중']]},
  extraSequenceChance:{label:'기본 20%와 연결 보조를 제외한 연속 공격 확률 (%)',min:0,max:1000},
  extraSequenceIncrement:{label:'스킬 자체와 연결 보조를 제외한 연속 공격 대미지 증가량 (%)',min:0,max:1000},
  slashBank:{label:'공격 시작 전 보유한 슬래시 횟수',min:0,max:100,integer:true},
  slashCredit:{label:'시작 전 누적된 휘두르기 연속 공격 수',min:0,max:1,integer:true},
  steepBonus:{label:'장비·재능 등으로 얻은 슬래시 확률 (%)',min:0,max:1000},
  slashFirstSpeed:{label:'첫 연속 공격 직전 공격 속도 6% 중첩',min:0,max:1,choices:[[0,'아직 없음'],[1,'이미 1회 적용']]},
  throwMoment:{label:'투척 시 버프 반영 시점',min:0,max:1,choices:[[0,'다음 공격부터'],[1,'획득한 공격부터']]},
  spectralMark:{label:'두 번째 시작기와 피니시 적중 전 각인 상태 (5초)',min:0,max:1,integer:true,choices:[[0,'둘 다 만료'],[1,'둘 다 유지']]},
  spectralContacts:{label:'피니시에서 각인된 대상에 닿는 분신 수 (본체 제외)',min:0,max:9,integer:true},
  deployedSentries:{label:'이 스킬로 현재 배치한 보초병 수',min:1,max:100,integer:true},
  ghostChance:{label:'기본 100%를 포함한 보초병 연속 공격 확률 (%)',min:100,max:1000},
  ghostOverlap:{label:'최대 카운팅 공격에서 대상에 닿는 부분',min:0,max:2,integer:true,choices:[[0,'유령 칼날만'],[1,'폭발만'],[2,'두 부분 모두 (감쇠 미확인)']]},
  arrowStacks:{label:'화살의 영령 현재 버프 중첩',min:0,max:10,integer:true},
  arrowHits:{label:'한 번 발사할 때 대상에 닿는 화살 수',min:1,max:4,integer:true},
  focusDistance:{label:'주입을 획득한 이동 거리 / 초 (m)',min:0,max:1000},
  focusAttacks:{label:'이동 스킬을 제외한 공격 사용 횟수 / 초',min:0,max:100},
  thrustTrauma:{label:'외상 기본 대미지',min:0,max:1,integer:true,choices:[[0,'0 (외상 없음)'],[1,'0 초과 (미지원)']]},
  thrustShadow:{label:'그림자가 같은 대상에 적중',min:0,max:1,integer:true,choices:[[0,'아니요'],[1,'예']]},
  thrustShadowCount:{label:'두 찌르기 모두 같은 대상에 닿는 그림자 수',min:1,max:100,integer:true},
  gravelForm:{label:'대상에 닿은 투사체',min:0,max:2,integer:true,choices:[[0,'분열 전 1회'],[1,'분열 후 1회'],[2,'중복 적중 (미지원)']]},
  frigidContact:{label:'냉기 적중 위치',min:0,max:1,integer:true,choices:[[0,'출발지 또는 도착지 한 곳'],[1,'양쪽 중복 (미지원)']]},
  acuteStrikes:{label:'서슬의 주입이 대상에게 발동한 횟수 / 초 (관측값)',min:0,max:5},
  acuteTrauma:{label:'외상 대미지 발생',min:0,max:1,integer:true,choices:[[0,'발생하지 않음'],[1,'발생함 (미지원)']]},
  galeHits:{label:'같은 적에게 완료한 윈드 슬래시 콤보 / 초 (공격 속도 감쇠 포함)',min:0,max:100},
  galePoints:{label:'피니시에서 실제 소모한 콤보 포인트',min:0,max:100,integer:true},
  galeWake:{label:'적중 시 유지한 버프 중첩 (전 타격 동일)',min:0,max:20,integer:true},
  galeSpeed:{label:'공격 속도 보너스 (%)',min:0,max:10000},
  focusTriggers:{label:'대상에 닿은 번개의 주입 발동 횟수 / 초 (후속타 제외)',min:0,max:100},
  leapDistance:{label:'점프 거리 (최대 거리 대비 %)',min:0,max:100,defaultValue:100},
  leapMode:{label:'점프 공격 속도',min:0,max:1,integer:true,defaultValue:1,
    choices:[[0,'거리로 자동 계산'],[1,'실측값 사용']]},
  leapRate:{label:'실측 공격 횟수 (회/초)',min:0.01,max:100},
  leapStacks:{label:'점프 공격 전체 적중의 평균 버프 중첩',min:0,max:20},
  leapTarget:{label:'점프 적중 대상',min:0,max:4,integer:true,defaultValue:0,
    choices:[[0,'일반·마법 몬스터 1마리'],[1,'희귀 몬스터 1마리'],[2,'전설 보스 1마리'],[4,'여러 대상'],[3,'중첩 직접 지정']]},
  chargeHand:{label:'첫 충전 공격 무기',min:0,max:1,integer:true,defaultValue:0,choices:[[0,'메인 무기'],[1,'서브 무기']]},
  spikeMask:{label:'적중한 웨이브',min:0,max:127,integer:true},
  leapGain:{label:'버프를 받은 점프 공격의 평균 중첩',min:0,max:20},
  leapBuffHits:{label:'충전 1회당 2초 동안 버프를 받은 점프 횟수',min:0,max:200,hint:'같은 점프는 한 번만 셉니다.'},
  spikeWaves:{label:'첫 타부터 연속으로 적중한 얼음 가시 웨이브 수',min:1,max:7,integer:true},
  // Retain the obsolete field for lossless import of earlier SS14 documents.
  spikeFirst:{label:'이전 얼음 가시 설정',min:0,max:1,integer:true},
  hammerHits:{label:'첫 강타도 같은 적에게 적중',min:0,max:1,integer:true,choices:[[0,'아니요'],[1,'예']]},
  hammerExplosions:{label:'같은 적에 닿은 폭발 수 (투사체 직접 적중 제외)',min:0,max:9,integer:true},
  hammerShots:{label:'같은 적에 닿은 투사체 수 (폭발 제외)',min:0,max:3,integer:true},
  shadowContacts:{label:'본체 외에 같은 대상에 적중한 그림자 수',min:0,max:100,integer:true},
  demolishCharge:{label:'이번 공격에서 파괴 충전 소모',min:0,max:1,integer:true,choices:[[0,'미소모'],[1,'소모']]},
  comboChain:{label:'콤보 연속 사용 조건',min:0,max:1,integer:true,choices:[[0,'중단·다른 대상 포함 (미지원)'],[1,'시작기 2회와 피니시 1회 모두 같은 적에 적중']]},
  tideWaves:{label:'대상에 닿는 급류 분출 횟수 / 초 (시전 속도 반영 후)',min:0,max:100},
  slowStacks:{label:'적중 직전 대상의 감속 중첩',min:0,max:5,integer:true},
  coldTorrents:{label:'한 번 분출할 때 같은 적에 닿는 급류 수',min:1,max:4,integer:true},
  slashShare:{label:'실제 공격 중 슬래시 비율 (%)',min:0,max:100},
  bladeBursts:{label:'슬래시 1회에 같은 적에게 추가 적중한 폭발 수',min:0,max:100,integer:true},
  torrentContacts:{label:'슬래시 1회에 같은 적에 닿은 화염 수',min:1,max:100,integer:true},
  torrentArea:{label:'스킬 범위 보너스 (%)',min:0,max:10000},
  chargeContacts:{label:'채널링 중 대상에 닿는 돌진 횟수 / 초 (마지막 타격 제외)',min:0,max:100},
  finishRate:{label:'최대 중첩에서 대상에 닿는 마지막 타격 / 초',min:0,max:100},
  chargedFinish:{label:'마지막 타격에 파괴 충전 소모',min:0,max:1,integer:true,choices:[[0,'미소모'],[1,'소모']]},
  pummelRate:{label:'채널링 종료 시 대상에 닿는 강타 횟수 / 초',min:0,max:100},
  pummelStacks:{label:'강타 시 채널링 중첩 수',min:0,max:5,integer:true},
  pummelCharged:{label:'강타 시 파괴 충전 소모',min:0,max:1,integer:true,choices:[[0,'미소모'],[1,'소모']]},
  fieldContacts:{label:'생성된 전기장 하나당 대상에 닿는 횟수',min:0,max:100,integer:true},
  cloudHits:{label:'모든 구름에서 대상에 닿는 공격 / 초 (유지 시간·중첩 갱신 반영)',min:0,max:1000},
  sparkHits:{label:'원래 투사체 한 발이 대상에 닿은 횟수',min:0,max:100,integer:true},
  chainCurses:{label:'사슬 적중 직전 대상에게 걸린 저주 수',min:0,max:100,integer:true},
  fangForm:{label:'이번 시전에서 적중하는 송곳니',min:0,max:1,integer:true,choices:[[0,'소형'],[1,'대형']]},
  fangBonus:{label:'추가 투사체 수 (기본 발사 수 제외)',min:0,max:100,integer:true},
  volleyContacts:{label:'한 번의 발사에서 같은 적에 닿은 투사체 수',min:1,max:100,integer:true},
  volleySize:{label:'한 번에 실제 발사한 투사체 수',min:1,max:100,integer:true},
  icicleWaves:{label:'시전당 대상에 닿는 눈보라 웨이브 수',min:0,max:100,integer:true},
  blizzardDebuff:{label:'적중 전에 눈보라 냉기 디버프 적용',min:0,max:1,integer:true,choices:[[0,'없음'],[1,'적용 중']]},
  starWaves:{label:'대상에 닿은 기본 혜성 웨이브 / 초 (추가 발동 제외)',min:0,max:100},
  cometHits:{label:'한 웨이브에서 대상에 닿은 혜성 수',min:1,max:3,integer:true},
  currentWaves:{label:'대상에 닿은 전류 횟수 / 초',min:0,max:100},
  currentTargets:{label:'전류에 적중한 적 수 (자신·소환체 제외)',min:1,max:12,integer:true},
  currentAllies:{label:'전류에 적중한 자신·소환체 수',min:0,max:11,integer:true},
  ashHits:{label:'시전당 실제로 적중한 재 폭발 수',min:0,max:100,integer:true},
  largeOrb:{label:'대상에 닿은 화염구',min:0,max:1,integer:true,choices:[[0,'대형 화염구'],[1,'소형 화염구 한 발']]},
  chainContact:{label:'첫 화살과 번개가 같은 적에 적중',min:0,max:1,integer:true,choices:[[0,'한 번만 적중'],[1,'중복 적중']]},
  shieldContacts:{label:'시전당 대상에 닿는 방패 수',min:0,max:3,integer:true},
  stormStrikes:{label:'대상에 닿는 낙뢰 횟수 / 초',min:0,max:80},
  bladeContacts:{label:'대상에 닿는 칼날 횟수 / 초',min:0,max:4},
  terraStrikes:{label:'대지 공격 횟수 / 초 (시전 속도 반영 후)',min:0,max:1000},
  windStrikes:{label:'돌풍 공격 횟수 / 초 (보조의 빈도 보너스 제외)',min:0,max:1000},
  lightningBeamStrikes:{label:'대상에 닿는 광선 횟수 / 초 (썬더볼 포함)',min:0,max:1000},
  singleBladeStrikes:{label:'단일 투사체 경로의 대상 공격 횟수 / 초',min:0,max:1000},
  bladeOverlap:{label:'같은 시전의 다른 투사체도 대상에 적중',min:0,max:1,choices:[[0,'아니요'],[1,'예']]},
  sentryStrikes:{label:'보초병 공격 횟수 / 초 (거리 반영, 보조 빈도 제외)',min:0,max:1000},
  coreContacts:{label:'보초병 공격 한 번에 같은 적에 닿은 번개 수',min:1,max:100,integer:true},
  coreNearby:{label:'보초병과의 거리',min:0,max:1,integer:true,choices:[[0,'10m 초과'],[1,'10m 이내']]},
  coreFrozen:{label:'적중 시 대상이 동결 상태',min:0,max:1,integer:true,choices:[[0,'아니요'],[1,'예']]},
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
  Shadow_Shot:{checks:['shadowPhase'],lines:[
    "The skill moves an existing Shadow Swamp to the target's location on hit. The Interval of this effect is 0.5s"]},
  Corrosion_Focus:{field:'orbFrequency',checks:['orbContacts','orbLimit','wiltStacks'],lines:[
    "Adds 2 - 2 Base Wilt Damage",
    "Every 0.1 s, the skill gains 6.5 Focus Pts",
    "After this skill reaches 100 Focus Pts, if the Corrosion Orb no longer exists, using an Active Skill will trigger this skill on an enemy",
    "When Corrosion Orb is active, casting other skills will consume 50 Focus Pts and make it deal Area Damage once. Interval: 0.15 s",
    "Projectile Duration: 2 s"]},
  Corrosive_Shot:{checks:['terraCharges','corrosionOnTerra','corrosionSplit','corrosionWiltBase','wiltStacks'],lines:[
    "+30 % chance to Wilt",
    "+30 % additional Wilt Damage for this skill",
    "Damage Over Time statuses inflicted by the skill can't be spread (excludes Ailments)",
    "Terra Charge cannot be consumed until the Terra Charge of this skill is full",
    "The maximum stack of Terra Charge is 1 .",
    "Gain 1 stack of Terra Charge per 0.5 s.",
    "For every stack of Terra Charge consumed, this skill +26 % additional damage dealt to enemies on the Terra",
    "The skill's Projectiles' effect after splitting -50 % additional damage",
    "Corrosion Terra lasts for 3 s.",
    "This skill's max base Terra quantity is 1"]},
  Burning_Shot:{checks:['burnBase','burnMode','burnObserved','burnExplosions','burnOtherIgnite'],lines:[
    "+30 % additional Ignite Damage for this skill",
    "This skill causes an explosion upon hitting an Ignited enemy, dealing True Damage equal to 100% of the Ignite DPS taken by the enemy to enemies within a 3 m radius. This effect's Cooldown for the same enemy: 5 s",
    "+25 % Ignite chance"]},
  Wilt_Spike:{field:'wiltShadows',checks:['wiltBuff','wiltStacks','settledPerHit'],lines:[
    "+20 % chance to Wilt",
    "Gains 1 stack of buff when this skill hits. Lasts 4 s. Stacks up to 5 times",
    "+3 % additional Erosion Damage (multiplies) for every stack of buffs",
    "Shadow Quantity +1 when buff reaches max stacks",
    "Adds 5 - 5 Base Wilt Damage to this skill",
    "100 % of the increase or decrease on Skill Area is also applied to the Tracking Area of this skill's Shadows , up to 100 %"]},
  Flame_Jet:{field:'jetActive',checks:['terraCharges','jetSpeed','jetBombs','jetSplit','jetEruption'],lines:[
    "Erupts 2 Fire Bomb(s) every 0.7 s. This interval is affected by Cast Speed",
    "The skill's Projectiles' effect after splitting -50 % additional damage",
    "Damage Over Time statuses inflicted by the skill can't be spread (excludes Ailments)",
    "The maximum stack of Terra Charge is 1 .",
    "Gain 1 stack of Terra Charge per 0.5 second.",
    "Flame Terra lasts 6 s",
    "+26 % additional damage for the skill for every Terra Charge consumed"]},
  Marked_Rain_of_Arrows:{field:'rainContacts',pair:[35,162],perCast:true,checks:['markedBefore'],lines:[
    "+100 % chance for the Marked Arrows to Mark the enemy on hit",
    "The Projectile is not affected by Projectile Quantity bonuses.",
    "Projectiles fired by this skill cannot Jump or Penetrate",
    "Projectile Quantity of this skill +4",
    "The skill's Shotgun Effect falloff coefficient is 70%.",
    "Projectiles from this skill cannot Jump",
    "Projectiles from this skill cannot Penetrate",
    "The Explosive Arrows fired by the skill can hit the same enemy."]},
  Thunder_Slash:{checks:['extraSequenceChance','extraSequenceIncrement','movementAttacks','resourceAttacks','slashBank','slashCredit','steepBonus','slashFirstSpeed'],lines:[
    "Gains a Steep Strike for every 2 Multistrikes performed during Sweep Slash",
    "This skill cannot obtain Steep Strike attempts with Steep Strike Chance",
    "The skill's Multistrikes gain 2 % additional damage increment for every +1 % Steep Strike chance",
    "+6 % Attack Speed for this skill for every attack made during Multistrike",
    "+20 % Multistrike Chance for this skill"]},
  Corrosive_Throw:{checks:['extraSequenceChance','extraSequenceIncrement','movementAttacks','resourceAttacks','throwMoment'],lines:[
    "Projectile Quantity of this skill +2",
    "Every time this skill Multistrikes , gains 1 stack of buff. +1 Projectile Quantity for each stack of the buff, up to 3 , which is reset when Multistrike ends. The increased Projectile Quantity is affected by the Multistrike Count of the current skill",
    "In general, the Projectiles shot by this skill cannot hit the same enemy.",
    "The skill's Shotgun Effect falloff coefficient is 87%.",
    "+20 % Multistrike Chance for this skill"]},
  Spectral_Slash:{field:'comboChain',pair:[406,127],checks:['spectralContacts','spectralMark'],lines:[
    "This skill can only hit 1 enemy",
    "When defeating an enemy, this skill directly spreads the target's Mark to other enemies within 8 m",
    "On hit, spreads the target's Mark to other enemies within 8 m (affected by Skill Area)",
    "Generates 1 additional Clone for every Combo Point consumed, up to 4 Clone(s)",
    "The falloff coefficient of the Clones' Shotgun Effect is 70%",
    "-40 % additional Attack Speed for the Combo Finisher of this skill",
    "+30 % Combo Finisher Amplification for this skill",
    "-12 % additional damage when this skill is triggered",
    "On hit, inflicts Mark to the enemy",
    "Removes Mark from enemies after this skill ends"]},
  Ghost_Blade_Einherjar:{field:'sentryStrikes',pair:[93,185],checks:['deployedSentries','ghostChance','ghostOverlap'],lines:[
    "Base Sentry Cast Frequency is 100% of average Weapon Attack Speed.",
    "Skill's max base Sentry quantity is 1",
    "+100 % Multistrike chance for the Sentry/Sentries placed by this skill",
    "Multistrikes deal 15 % increasing damage for every 1 Sentry(ies) deployed by this skill",
    "Sentries placed by this skill can only attack again 1 s after launching a Multistrike",
    "The interval is affected by Sentry Cast Frequency bonus",
    "Projectile Quantity bonuses also apply to Target Quantity.",
    "Projectiles fired by the skill are not affected by Projectile Quantity bonuses.",
    "Sentries placed by this skill can only attack again 1 s after launching a Multistrike \\nThe interval is affected by Sentry Cast Frequency bonus",
    "Converts 100 % of the Physical Damage dealt by the Sentries placed by this skill to Erosion Damage",
    "Sentries placed by this skill can Multistrike"]},
  Arrow_Einherjar:{field:'sentryStrikes',checks:['deployedSentries','arrowStacks','arrowHits'],lines:[
    "The Base Sentry Cast Frequency is equal to 100% of average Weapon Attack Speed.",
    "The skill fires 3 Projectiles in its base state.",
    "Skill's max base Sentry quantity is 1",
    "Sentries placed by this skill gain 1 stack of buff every 1 s. Stacks up to 5 time(s)",
    "-10 % interval for every 1 Sentry(ies) placed by this skill",
    "+8 % additional Sentry Damage (multiplies) for every stack of buffs",
    "Projectiles fired by the skill are not affected by Projectile Quantity bonuses.",
    "The Projectiles shot by the skill can hit the same enemy.",
    "The skill's Shotgun Effect falloff coefficient is 70%.",
    "Sentries placed by this skill gain 1 stack of buff every 1 s. Stacks up to 5 time(s)\\n -10 % interval for every 1 Sentry(ies) placed by this skill"]},
  Double_Thrusts:{checks:['thrustTrauma','thrustShadow'],pair:[186],lines:[
  "If the first thrust inflicts Trauma , the second thrust deals +30 % additional Trauma Damage",
  "If a Shadow 's first thrust inflicts Trauma , the Trauma inflicted by its second thrust will spread to nearby enemies",
  "+20 % chance for this skill to inflict Trauma",
  "100 % of the increase or decrease on Skill Area is also applied to the Tracking Area of this skill's Shadows , up to 100 %"
]},
  Gravelshot:{checks:['gravelForm'],lines:["The skill's Projectiles' effect after splitting -50 % additional damage"]},
  Frigid_Transmission:{checks:['frigidContact'],lines:['Inflicts Frostbite when dealing Hit Cold Damage. Lasts for 1 s']},
  Acuteness_Focus:{field:'acuteStrikes',checks:['acuteTrauma'],pair:[479],lines:[
    "+10 % chance to inflict Trauma",
    "Adds 5 - 5 Base Trauma Damage",
    "This skill gains 25 Focus Pts on Melee hits. Interval: 0.2 s",
    "After this skill reaches 100 Focus Pts, the next Melee hit consumes 100 Focus Pts and triggers this skill on up to 4 enemies within 5m of the target hit. Generates Spikes within a rectangular area, dealing Physical Attack Damage"
  ]},
  Gale_Slash:{field:'galeHits',checks:['galePoints','galeWake','galeSpeed'],pair:[407,407],
    lines:[
    "Charges forward 3.5m. If the enemy is too far away, instead charges 6m",
    "+20 % additional Attack Speed for the Combo Starter 1 of this skill",
    "Move forward 2.5m",
    "When the Starter 2 hits, it knocks back enemies in the direction this skill was cast",
    "Jump forward 4m",
    "-50 % additional Attack Speed for the Combo Finisher of this skill",
    "+30 % Combo Finisher Amplification for this skill",
    "This skill's Attack Speed bonus falls off at a rate equal to that of a normal Mobility Skill",
    "After casting this skill's Starter, gains 1 stack of Wind Wake for every 1 Combo Point(s) gained from the Starter",
    "+5 % movement distance for this skill's Starter for each current Combo Point. Stacks up to 4 time(s)",
    "1.5 % additional Critical Strike Rating for this skill for each stack of buff",
    "0.2 % additional damage for this skill for every +1 % Attack Speed"
  ]},
  Thunder_Focus:{field:'focusTriggers',checks:['focusDistance','focusAttacks'],lines:[
    'For every 2 m moved, the skill gains 5 Focus Pts',
    'After this skill reaches 100 Focus Pts, using a non-Mobility Attack Skill will consume 100 Focus Pts and trigger this skill in front of you']},
  Thunder_Spike:{field:'shadowContacts',pair:[277],lines:[
    "When the skill's Shadow Strike True Body hits an enemy, it inflicts 1 stack of Numbed on enemies within 1000 m of the enemy hit. Interval: 1 s",
    "100 % of the increase or decrease on Skill Area is also applied to the Tracking Area of this skill's Shadows , up to 100 %"]},
  Hammer_of_Ash:{field:'hammerHits',checks:['hammerExplosions','hammerShots','demolishCharge'],pair:[369],lines:[
    "Projectile Quantity of this skill +2",
    "Projectiles fired by this skill cannot Penetrate , Jump , or Return",
    "The skill gains Demolisher Charge once every 3 s.",
    "+215 % additional Hit Damage when the skill consumes Demolisher Charge",
    "The skill's Shotgun Effect falloff coefficient is 70%."]},
  Leap_Attack:{field:'leapRate',checks:['leapStacks'],pair:[228],lines:[
    'This skill gains Demolisher Charge once every 4 s.',
    'This skill grants the following buff upon consuming Demolisher Charge : Gains a buff once for each enemy hit, up to 20 time(s).',
    'The buff lasts 2 s.',
    '+10 % Skill Area to the skill per bonus gained',
    '-40 % additional Attack Speed for this skill',
    '75 % of the bonuses for Movement Speed is also applied to the additional Attack Speed of the skill, up to +60 % additional Attack Speed',
    'The closer the jump distance, the faster the Base Attack Speed of this skill']},
  Frost_Impact:{field:'spikeWaves',checks:['demolishCharge'],pair:[264],lines:[
    "+30% additional Hit Damage (multiplies) for each wave of Ice Spikes.",
    "+20% additional Skill Area for each wave of Ice Spikes.",
    "This skill's Demolisher Charge Recovery Speed bonuses are also applied to Ice Spike generation interval.",
    "This skill gains 1 Demolisher Charge",
    "every 3 s.Converts 100 % of the skill's Physical Damage to Cold Damage",
    "In any situation, when inflicting Freeze , if this skill doesn't have Demolisher Charge , it immediately gains Demolisher Charge . Interval: 3 s"]},
  Crescent_Slash:{field:'comboChain',pair:[502,83,100],lines:[
    '-25 % additional damage when this skill is triggered',
    'Combo Finisher: Unleashes 3 sword slashes forward, dealing 100% Weapon Attack Damage.',
    "+3 % Skill Area for this skill's Combo Starter per 1 Combo Point(s)",
    "Deals 6 hit(s) of damage in total",
    "-40 % additional Attack Speed for the Combo Starter 2 of this skill",
    "When the Combo Starter of this skill hits, gains 1 stacks of Moon Halo",
    "Deals an additional hit of damage for every Combo Point consumed, up to 4 additional hit(s)",
    "-40 % additional Attack Speed for the Combo Finisher of this skill",
    "+5 % Skill Area for this skill's Combo Finisher for every 1 Combo Point(s) consumed",
    "+30 % Combo Finisher Amplification for this skill"]},
  Tidewell:{field:'tideWaves',bonus:'terraCharges',checks:['slowStacks','coldTorrents'],lines:[
    '+26 % additional damage for the skill for every Terra Charge consumed',
    "Water Area: Inflicts Slow on enemies within every 1.5s",
    "This skill deals +5 % additional Hit Damage to an enemy for every stack of Slow that enemy has",
    "Erupts every 0.8 s. This interval is affected by Cast Speed",
    "Each eruption fires 2 Torrent(s)",
    "This skill's Shotgun Effect falloff coefficient is 70%",
    "The maximum stacks of Terra Charge are 1",
    "Gain 1 stack of Terra Charge per 0.5 s"]},
  Serpent_Beam:{field:'comboChain',lines:[
    "When defeating an enemy, this skill spreads Serpent Bind from the enemy to other enemies within 5 m",
    "-15% Attack Speed, Cast Speed, and Movement Speed for the enemy on hit for 2 s",
    "On hit, spreads the Serpent Bind from the target to other enemies within 5 m",
    "This skill can refract 3 time(s) in its base state",
    "+1 additional refraction(s) for this skill's Combo Starters per +1 Beam(s)",
    "Deals damage to the target and all other enemies that have Serpent Bind",
    "-33 % additional Cast Speed for the Combo Finisher of this skill",
    "+30 % Combo Finisher Amplification for this skill",
    "The Beam Quantity of this skill is not affected by the number of Beams"]},
  Savage_Charge:{field:'chargeContacts',checks:['finishRate','chargedFinish'],pair:[57,570],lines:[
    "When consuming Demolisher Charge , this skill deals +90% additional Hit Damage.",
    "The skill gains Demolisher Charge once every 3 s.",
    "+12 % Skill Area per channeled stack",
    "The character will be forced to move forward when channeling the skill.",
    "You can pass through enemies while channeling this skill"]},
  Icy_Blade:{field:'slashShare',checks:['bladeBursts'],pair:[142,213],lines:[
    "+100 % chance to grant 1 Steep Strike attempt(s) when this skill hits a Frozen enemy. Interval: 0.01s",
    "The skill's Shotgun Effect falloff coefficient is 70%.",
    "+100 % chance for this skill to gain 1 Steep Strike attempt(s) upon inflicting Freeze in any situation"]},
  Charged_Pummel:{field:'pummelRate',checks:['pummelStacks','pummelCharged','fieldContacts'],pair:[438,22],lines:[
    "When consuming Demolisher Charge , 70% additional Hit Damage for the Pummel per channeled stacks.",
    "Each channeled stack grants +0.2 s Electric Field Duration.",
    "The Electric Field deals damage once every 0.3 s",
    "The skill gains Demolisher Charge once every 3 s.",
    "Movement is not restricted when the skill is being channeled"]},
  Focused_Slash:{field:'slashShare',checks:['shotFervor','fervorBonus'],pair:[154,308],lines:[
    "Gains Fervor when this skill hits"]},
  Berserking_Blade:{field:'slashShare',pair:[210,421],lines:[
    "The skill has a 50 % chance to obtain an additional stack of buff upon hitting an Elite with Steep Strikes",
    "This skill 2.5 % Skill Area for each stack of buff",
    "Grant a stack of buff when this skill defeats an enemy or hits an Elite"]},
  Flame_Slash:{field:'slashShare',checks:['torrentContacts','torrentArea'],pair:[346],lines:[
    "For every 115% Area bonus for this skill, the number of fire torrents +2.",
    "For every 115% Area bonus for this skill, the distance of fire torrents +30%.",
    "The damage from multiple fire torrents can be stacked.",
    "This skill's Shotgun Effect falloff coefficient is 50%"]},
  Whirlwind:{field:'slashShare',pair:[199,398],lines:[
    "Movement is not restricted when the skill is being channeled.",
    "At max channeled stacks, there's a chance to deal damage to enemies in a large area. The chance is equal to the skill's Steep Strike chance."]},
  Thundercloud:{field:'cloudHits',lines:['Thundercloud Duration +2.5 s for every stack.',
    'Thundercloud attacks up to 3 targets.','+1 Jumps for the skill',"Thundercloud's Attack Frequency reaches max at 9 channeled stacks"]},
  Sparkle:{field:'sparkHits',perCast:true,lines:['Projectiles hit once every 0.25s','Projectile Duration: 1.5s']},
  Shackles_of_Malice:{field:'chainCurses',perCast:true,lines:['Malice Chain:','Explosion:',
    'The explosion removes all Curse Effects from the enemy hit by the chain',
    'For every 1 Curse Effect inflicted on the enemy hit by the chain, the explosion 25% additional Hit Damage (multiplies)']},
  Hounds_Fangs:{phase:'spell-physical-damage',phaseField:'fangForm',checks:['fangBonus'],lines:[
    'Max Bite Charge: 15 stacks','+8 % additional Damage for every +1 Projectile Quantity of this skill']},
  Lightning_Shot:{checks:['chainContact'],lines:['The enemy deals 334% Weapon Damage.',
    'The skill fires 1 Projectile in its base state.','Deals 334% Weapon Attack Damage.']},
  Psionic_Missile:{field:'volleyContacts',perCast:true,checks:['volleySize'],lines:[
    "This skill's Shotgun Effect falloff coefficient is 80%","Projectiles of this skill cannot Penetrate , Jump , Return, or Recall"]},
  Rain_of_Arrows:{field:'volleyContacts',perCast:true,checks:['volleySize'],bonus:'barrageSpeed',lines:[
    'Projectile Quantity of this skill +14',
    "25 % of bonuses to Projectile Speed for this skill (up to 200 % ) also apply to this skill's additional damage",
    'The Projectiles shot by the skill can hit the same enemy.',"The skill's Shotgun Effect falloff coefficient is 70%."]},
  Blizzard:{field:'icicleWaves',perCast:true,checks:['blizzardDebuff'],lines:['Drops 1 wave of Blizzard in its base state',
    '+2 total waves of the skill',"+10 % additional Cold Damage taken","This skill's Drop Speed is affected by Cast Speed, up to +100%, but never slower than base speed"]},
  Fallen_Star:{field:'starWaves',bonus:'terraCharges',checks:['cometHits'],lines:[
    '80 % of the damage increase per Barrage Wave of this skill is also applied to Comet\'s Hit Damage',
    'Rains down a wave of Comets every 0.8 s. This interval is affected by Cast Speed','Each wave rains down 3 Comet(s)',
    "This skill's Shotgun Effect falloff coefficient is 70%",'The maximum stacks of Terra Charge are 1','Gain 1 stack of Terra Charge per 0.5 s',
    '+26 % additional damage for the skill for every Terra Charge consumed']},
  Storm_Field:{field:'currentWaves',bonus:'terraCharges',checks:['currentTargets','currentAllies'],lines:[
    'Currents Generation Interval: 0.8 s (affected by Cast Speed)',
    'Additional Hit Damage Boost per Target Hit by Currents: 3% . Stacks up to 8 time(s)',
    'The maximum stack of Terra Charge is 1 .','Gain 1 stack of Terra Charge per 0.5 second.',
    '+26 % additional damage for the skill for every Terra Charge consumed',
    'Deals 137-254 Spell Lightning Damage','Deals 205-380 Spell Lightning Damage']},
  Blazing_Meteor:{checks:['ashHits'],lines:['Deals 322-483 Spell Fire Damage',
    'Causes 1 explosion that deals 431-646 Spell Fire Damage. Disappears after taking 1 hit',
    'Projectiles from this skill cannot return']},
  Split_Firebolt:{checks:['largeOrb'],lines:['+1 Penetration for the small fireballs split off from this skill',
    'On hit, the fireball forks into 3 small fireballs','Small Fireballs launched by this skill cannot return or be Recalled']},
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
  Thunder_Core:{field:'sentryStrikes',checks:['coreNearby','coreContacts'],lines:["Skill's max base Sentry quantity is 1",'Deals damage once every 1 s.',
    'If the player is within 10m from the Sentry, the skills cast by the Sentry can Jump at the same enemy repetitively.',
    "The skill's Shotgun Effect falloff coefficient is 70%."]},
  Frost_Core:{field:'sentryStrikes',checks:['coreNearby','coreFrozen'],lines:["Skill's max base Sentry quantity is 1",'Deals damage once every 1 s.',
    'If you are within 10m from the Sentry placed by the skill, the Sentry deals +32 % additional damage to Frozen enemies',
    'Projectiles fired by the skill are not affected by Projectile Quantity bonuses.']},
  Flame_Core:{field:'sentryStrikes',lines:['Flame Core deals damage 1 time every 1 s.',"Skill's max base Sentry quantity is 1",
    'If you are within 10m from the Sentry placed by the skill, the Sentry has +20 % additional Cast Frequency']},
  Howling_Gale:{field:'windStrikes',bonus:'additionalChannelStacks',lines:[channelBonus,
    'Base Attack Frequency: 1.5','Each channeled stack +2.5 s Duration for Gale.','Each channeled stack +10% Skill Area for Gale.',
    'Each channeled stack increases Movement Speed for Gale.',"Bonuses and additional bonuses for Cast Speed are also applied to Gale's Attack Frequency"]},
};

export const automaticStrikeField=field=>['orbFrequency','acuteStrikes','focusTriggers'].includes(field);

export function hasAutomaticStrikeRate(card){
  const profile=card?.season==='SS14'&&profiles[card.sourceRecordKey];
  return Boolean(profile&&automaticStrikeField(profile.field)&&profile.lines.every(line=>card.detail?.includes(line)));
}

export function bindObservedStrikes(locale,parsed,mechanics,options,sourceDetail=locale.detail){
  const profile=profiles[locale.sourceRecordKey];
  if(!profile||!profile.lines.every(line=>locale.detail.includes(line)))return;
  const {field,perCast,bonus}=profile;
  const lines=new Set(profile.lines);
  // The authenticated SS14 level row replaces Details, omitting Simple. Use
  // the original card for the wave count and the resolved row for all rolls.
  if(field==='spikeWaves'&&!sourceDetail.includes('When the skill consumes Demolisher Charge , generates 3 additional waves of Ice Spikes'))return;
  let pair=profile.pair,leapBuff;
  if(field==='leapRate'||field==='spikeWaves'){
    const progressed=locale.progressionReceipt?.season==='SS14';
    const attack=field==='leapRate'
      ?/^Leap Attack:\nDeals (\d+)% Weapon Attack Damage\.$/mu
      :/^Ice Spike:\nDeals (\d+)% Weapon Attack Damage\.$/mu;
    const damage=attack.exec(locale.detail);
    if(!damage||!(Number(damage[1])>0))return;
    if(progressed)pair=[Number(damage[1])];
    if(field==='leapRate'){
      const buff=/^\+?(\d+(?:\.\d+)?) % damage to the skill per bonus gained$/mu.exec(locale.detail);
      if(!buff||!progressed&&Number(buff[1])!==20)return;
      leapBuff={value:Number(buff[1]),sourceText:buff[0]};
      lines.add(buff[0]);
    }
  }
  if(field==='hammerHits'&&(!locale.detail.includes('generates 3 auto-tracing Ember Projectiles, dealing 369% Weapon Attack Damage')
    ||!locale.detail.includes('Embers cause explosion on hit, dealing 369% Weapon Attack Damage')))return;
  if(pair){
    const coefficients=parsed.effects.filter(e=>e.stat==='weapon-attack-damage-coefficient');
    if(coefficients.length!==pair.length||coefficients.some((e,i)=>e.value!==pair[i]))return;
    // The first hit establishes the damage pools. The other form is weighted
    // separately, never as an extra weapon coefficient on every attack.
    const omit=new Set(['skill-steep-strike-chance']);
    if(field==='pummelRate')omit.add('electric-field-duration');
    if(locale.sourceRecordKey==='Berserking_Blade')omit.add('effect-stacks');
    if(locale.sourceRecordKey==='Focused_Slash'){
      const line="0.4 % additional damage for this skill for every 1 Fervor Rating . This skill is affected by Fervor Effect";
      if(!locale.detail.includes(line))return;
      lines.add(line);
    }
    if(field==='slashShare'&&!locale.detail.includes('This skill +20 % Steep Strike chance.'))return;
    parsed.effects=parsed.effects.filter(e=>!coefficients.slice(1).includes(e)&&!omit.has(e.stat)&&!lines.has(e.sourceText));
    if(field==='spikeWaves')
      parsed.effects.push({stat:'skill-cold-damage-conversion',operation:'set',unit:'percent',value:100,
        sourceDependency:"the skill's Physical Damage",sourceText:"Converts 100 % of the skill's Physical Damage to Cold Damage"});
  }
  if((locale.sourceRecordKey==='Flame_Jet'||locale.sourceRecordKey==='Corrosive_Shot')&&options.combat?.terraCharges>0
    &&(locale.sourceRecordKey==='Flame_Jet'||options.combat.corrosionOnTerra)){
    const sourceText=profile.lines.find(l=>l.includes('26 % additional damage'));
    if(sourceText)parsed.effects.push({stat:'skill-damage',operation:'more',unit:'percent',value:26*options.combat.terraCharges,sourceText:'Terra Charge: '+sourceText});
  }
  if(locale.sourceRecordKey==='Flame_Jet'){
    const omitted=[];
    for(const [end,a,b] of [['min',17,110],['max',31,205]]){
      const hits=parsed.effects.filter(e=>e.stat==='spell-fire-damage-'+end);
      if(hits[0]?.value!==a||hits[1]?.value!==b||hits.length!==2)return;
      omitted.push(hits[1]);
    }
    parsed.effects=parsed.effects.filter(e=>!omitted.includes(e)&&e.stat!=='flame-terra-duration'&&e.stat!=='persistent-fire-duration');
  }
  if(locale.sourceRecordKey==='Corrosion_Focus')
    parsed.effects=parsed.effects.filter(e=>!['sealed-mana','skill-erosion-damage','skill-wilt-chance'].includes(e.stat));

  if(locale.sourceRecordKey==='Thunder_Slash'){
    const coefficients=parsed.effects.filter(e=>e.stat==='weapon-attack-damage-coefficient');
    if(coefficients.length!==2||coefficients[0].value!==274||coefficients[1].value!==547)return;
    parsed.effects=parsed.effects.filter(e=>e!==coefficients[1]);
  }
  if(locale.sourceRecordKey==='Ghost_Blade_Einherjar'){
    parsed.effects.push({stat:'skill-erosion-damage-conversion',value:100,operation:'set',unit:'percent',
      sourceDependency:"the skill's Physical Damage",sourceText:profile.lines.find(l=>l.startsWith('Converts 100 %'))});
  }
  if(locale.sourceRecordKey==='Serpent_Beam'){
    if(!locale.detail.includes('Fires a Finisher Fire Beam at an enemy, dealing 403-672 Spell Physical Damage'))return;
    for(const [end,value] of [['min',403],['max',672]]){
      const hits=parsed.effects.filter(e=>e.stat==='spell-physical-damage-'+end);
      if(hits.length!==2||hits.some(e=>e.value!==value))return;
    }
    for(const end of ['min','max']){
      const hits=parsed.effects.filter(e=>e.stat==='spell-physical-damage-'+end);
      parsed.effects=parsed.effects.filter(e=>e!==hits[1]);
    }
  }
  if(locale.sourceRecordKey==='Storm_Field'||locale.sourceRecordKey==='Split_Firebolt'){
    const storm=locale.sourceRecordKey==='Storm_Field';
    const index=storm||!options.combat?.largeOrb?0:2;
    for(const end of ['min','max']){
      const stat='spell-'+(storm?'lightning':'fire')+'-damage-'+end;
      const rolls=parsed.effects.filter(e=>e.stat===stat);
      if(rolls.length!==(storm?2:3))return;
      parsed.effects=parsed.effects.filter(e=>e.stat!==stat||e===rolls[index]);
    }
    if(index===2)parsed.missingAddedDamageEffectiveness=true;
  }
  if(field==='acuteStrikes'){
    parsed.effects=parsed.effects.filter(e=>!['sealed-mana','skill-physical-damage'].includes(e.stat));
  }
  if(field==='galeHits'){
    const speed=options.combat?.galeSpeed;
    if(speed>0&&!options.linkedMechanics?.some(m=>m.kind==='gale-recast'))
      parsed.effects.push({stat:'skill-damage',operation:'more',unit:'percent',value:.2*speed,sourceText:profile.lines.at(-1)});
  }
  if(field==='focusTriggers'){
    parsed.effects=parsed.effects.filter(e=>!['sealed-mana','skill-lightning-damage'].includes(e.stat));
  }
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
    const phase=options.combat?.[profile.phaseField??'hitPhase'];
    const stats=profile.phase.startsWith('spell')?[profile.phase+'-min',profile.phase+'-max']:[profile.phase];
    const pairs=stats.map(stat=>parsed.effects.filter(e=>e.stat===stat));
    if(!pairs.every(pair=>pair.length===2&&pair.every(e=>Number.isFinite(e.value))))return;
    // Never sum two coefficients into a single hit. A combined route needs
    // actual overlap/order and a second added-damage effectiveness receipt.
    const omitted=pairs.map(pair=>pair[phase===1?0:1]);
    parsed.effects=parsed.effects.filter(e=>!omitted.includes(e));
    const beam=['Icebound_Beam','Scorching_Beam'].includes(locale.sourceRecordKey);
    mechanics.push({kind:'strike-route',field:profile.phaseField??'hitPhase',
      ...(beam&&{primary:pairs.reduce((v,p)=>v+p[0].value/2,0),secondary:pairs.reduce((v,p)=>v+p[1].value/2,0),
        maxStacks:parsed.effects.find(e=>e.stat==='max-channeled-stacks')?.value}),
      sourceText:pairs.flat().map(e=>e.sourceText).join('\n'),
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
  parsed.effects=parsed.effects.filter(e=>!profile.lines.includes(e.sourceText)||e.stat==='skill-duration'
    ||locale.sourceRecordKey==='Ghost_Blade_Einherjar'&&e.stat==='skill-erosion-damage-conversion'
    ||locale.sourceRecordKey==='Storm_Field'&&e.stat.startsWith('spell-lightning-damage-')
    ||locale.sourceRecordKey==='Blazing_Meteor'&&e.stat.startsWith('spell-fire-damage-')
    ||locale.sourceRecordKey==='Lightning_Shot'&&e.stat==='weapon-attack-damage-coefficient');
  if(locale.sourceRecordKey==='Wilt_Spike'&&options.combat?.wiltBuff>0&&!options.linkedMechanics?.some(m=>m.kind==='wilt-replace')){
    parsed.effects.push({stat:'skill-erosion-damage',operation:'more',unit:'percent',value:100*(1.03**options.combat.wiltBuff-1),sourceText:profile.lines[2]});
  }
  if(profile.phaseField==='fangForm'&&options.combat?.fangBonus>0)
    parsed.effects.push({stat:'skill-damage',operation:'more',unit:'percent',value:8*options.combat.fangBonus,sourceText:profile.lines[1]});
  if(locale.sourceRecordKey==='Frost_Spike'&&options.combat){
    const rating=options.combat.spikeFrostbite;
    // Only the card's explicit +1 is additional. The two base projectiles are not a bonus.
    if(rating>=30)parsed.effects.push({stat:'skill-damage',operation:'more',unit:'percent',value:10,sourceText:profile.lines[2]});
    if(rating>=60)parsed.effects.push({stat:'skill-damage',operation:'more',unit:'percent',value:8,sourceText:profile.lines[4]});
  }
  const storm=field==='glacialSpikes'&&options.linkedMechanics?.find(m=>m.kind==='ice-focus-dot');
  if(storm){
    parsed.effects=parsed.effects.filter(e=>!['spell-cold-damage-min','spell-cold-damage-max'].includes(e.stat));
    parsed.effects.push({stat:'persistent-cold-damage-per-second',operation:'set',unit:'flat',value:storm.value,sourceText:storm.sourceText});
    return;
  }
  mechanics.push({...source,kind:field?'observed-strikes':'single-target-route',field,perCast,...(leapBuff&&{leapBuff})});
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
  const speedRatio=options.linkedMechanics?.find(m=>m.kind==='rain-speed-ratio')?.value??25;
  const value=({overflowSplits:30*Math.max(0,count-3),terraCharges:26*count,additionalChannelStacks:21.5*count,
    queuedBolts:Math.min(24,4*count),barrageSpeed:Math.min(200,count)*speedRatio/100,extraPierces:(2+count)*7})[bonus];
  parsed.effects.push({stat:'skill-damage',operation:'more',unit:'percent',value,sourceText:source.sourceText});
}
