import { UNVERIFIED_SUPPORT } from './seasonCalculationIssues.js';
import { theaCombatEnabled, fixedNumbedStacks } from './seasonTheaCombatInputs.js';
import { SS14_THEA_COMBAT } from './data/ss14TheaCombat.generated.js';
import { seasonFirearmType } from './seasonWeaponRestrictions.js';
import { cardHelp } from './seasonLinkedHelp.js';

// SS14 support rules match a specific source card and its complete remaining
// clause(s). Numeric operands come from the resolved level, tier and rolls.
// Never infer an event rate from a chance, a duration or an extra projectile.
const normalize = text => text.trim().replace(/\s+/gu,' ').replace(/the supported skill/giu,'@');
const parts = lines => [...new Set(lines.flatMap(line=>line.split(/\\n|\n/u)).map(normalize).filter(Boolean))];
const number = /\d+(?:\.\d+)?/gu;
const signature = text => text.replace(number,'#');
const damage = 'supported-skill-damage', hit = 'supported-skill-hit-damage';
const minion = 'minion-damage', aura = 'supported-skill-aura-effect';
const crit = 'supported-skill-critical-strike-rating';
const compound = (rate,n) => 100*((1+rate/100)**n-1);
const yesNo = [[0,'아니요'],[1,'예']];
const speedBasis=(state,name)=>state(name+' 횟수 기준',['속도를 반영한 최종 횟수','이 보조 적용 전 횟수 (속도에 비례)']);
const missing = '보조 효과의 조건 충족 여부 또는 적용 수량을 선택하세요.';
const named = {
  [damage]:'추가 대미지', [hit]:'추가 적중 대미지', [minion]:'소환체 추가 대미지',
  [aura]:'오라 효과', [crit]:'크리티컬 수치','supported-skill-warcry-effect':'함성 효과',
  'supported-skill-critical-strike-damage':'크리티컬 대미지',
  'supported-skill-attack-speed':'추가 공격 속도',
  'supported-skill-lightning-damage':'추가 번개 대미지',
  'supported-skill-elemental-damage':'추가 원소 대미지','supported-skill-erosion-damage':'추가 부식 대미지',
};

// A manual count is the observed state of this hit, not a timeline simulator.
// Only stat effects consumed by the existing damage runtime go to effects.
// Additional slot-specific numbers stay explicit and never scale all damage.
export function supportClauseModel(record, blockers, binding, build, rowIndex) {
  const spec=rules.get(record.sourceRecordKey);
  if(!spec)return null;
  const lines=parts(blockers.map(b=>b.sourceText));
  const texts=spec.patterns.map(p=>lines.find(line=>p.startsWith('±#')
    ? signature(line).replace(/^[+-]?(?=#)/u,'±')===p : signature(line)===p));
  if(texts.some(t=>!t))return null;
  const sourceText=texts.join('\n').replaceAll('@','the supported skill');
  const values=texts.flatMap((line,i)=>[...line.matchAll(number)].map(m=>
    spec.patterns[i].startsWith('±#')&&m.index===1&&line[0]==='-'?-Number(m[0]):Number(m[0])));
  const controls=[],effects=[],facts=[],mechanics=[];
  let pending=false,unsupported=spec.unsupported,blockedControl;
  function input(label,max=1000000000,choices,automatic,integer=true,position=controls.length) {
    // Keep fractional observations separate from discrete counts and choices.
    // Older Focus Fire documents recorded Command here. It must not become the new buff switch.
    const offset=record.sourceRecordKey==='Summon_Spider_Tank_Focus_Fire_Noble'?100:0;
    const key='snapshot-'+((integer?1000:2000)+offset+position);
    const raw=automatic??binding?.conditions?.[key];
    const valid=Number.isFinite(raw)&&(!integer||Number.isInteger(raw))&&raw>=0&&raw<=max;
    controls.push({key,label,min:0,max,integer,choices,value:valid?raw:'',automatic:automatic!==undefined,sourceText});
    if(!valid)pending=true;
    return valid?raw:NaN;
  }
  function fact(label,value,unit='%'){
    if(Number.isFinite(value))facts.push({label,value,unit,sourceText});
  }
  function effect(value,stat=damage,operation='more',unit='percent'){
    if(!Number.isFinite(value))return;
    effects.push({stat,operation,unit,value,sourceText});
    fact(named[stat]??stat,value,unit==='percent'?'%':'');
  }
  function mechanic(kind,value,label,unit='%'){
    if(!Number.isFinite(value))return;
    mechanics.push({kind,value,sourceText,sourceUrl:record.sourceUrl});
    fact(label,value,unit);
  }
  const flag=label=>input(label,1,yesNo);
  const state=(label,labels,position)=>input(label,labels.length-1,labels.map((text,i)=>[i,text]),undefined,true,position);
  const percent=(label,max,position)=>input(label,max,undefined,undefined,false,position);
  const api={input,percent,flag,state,effect,fact,mechanic,build,record,rowIndex,
    // Bind the reason at the point it occurs. Later controls may be unrelated.
    block(reason,index=reason.startsWith(UNVERIFIED_SUPPORT)?controls.length-1:undefined){
      unsupported=reason;
      blockedControl=typeof index==='string'?index:controls[index]?.key;
    }};
  spec.apply(api,values);
  // TLIDB SS14 /en/Trauma, /en/Wilt and /en/Ignite require non-zero base
  // damage. The player confirms the final base after all sources; missing is
  // never treated as zero. A shared, observed status is counted once per host.
  const type=({Deep_Wounds:'외상',Improved_Corrosion:'몰락',Additional_Ignite:'점화',Blazing_Scorch:'점화'})[record.sourceRecordKey];
  if(type){
    const active=state(type+' 기본 대미지 (모든 출처 합계)',['0 · 부여 불가','0 초과']);
    if(active===0){
      const conflict=record.sourceRecordKey==='Blazing_Scorch'&&controls[0]?.value>0;
      if(type==='점화'&&theaCombatEnabled(build)&&build.ss14Inputs.theaEvents.igniteEnabled===1)
        unsupported='기본 점화 대미지 0과 주력 점화 계산을 함께 사용할 수 없습니다.';
      else if(conflict)api.block('점화한 적이 있으면 점화 기본 대미지를 0 초과로 선택하세요.',1);
      else{
        unsupported=undefined;
        mechanic('no-base-ailment',0,type+' 기본 대미지','');
        mechanics.push({kind:'no-base-'+(type==='외상'?'trauma':type==='몰락'?'wilt':'ignite'),value:0,sourceText,sourceUrl:record.sourceUrl});
      }
    }else if(active===1){
      const kind=type==='외상'?'trauma':type==='몰락'?'wilt':'ignite';
      if(kind==='ignite'&&theaCombatEnabled(build)&&build.ss14Inputs.theaEvents.igniteEnabled===1)
        api.block(UNVERIFIED_SUPPORT+'주력 점화와 별도 평균 점화의 중복 적용 미지원');
      else{
        let limit=1;
        const position=controls.length;
        if(record.sourceRecordKey==='Additional_Ignite'){
          // SS14 1002000320: one by default, increased only by a separate
          // source. The support changes applications, never this limit.
          limit=input('현재 점화 중첩 상한 (기본 1)',1e9,undefined,undefined,true,60);
          if(limit===0)api.block('점화 중첩 상한은 1 이상으로 입력하세요.','snapshot-1060');
          if(controls[0].value>limit)api.block('적중 직전 점화 수가 대상의 점화 중첩 상한을 넘었습니다.',0);
          mechanic('observed-ignite-limit',limit,'점화 중첩 상한','중첩');
        }
        readStatus(api,kind,position,limit);
        if(record.sourceRecordKey==='Blazing_Scorch'){
          const bonus=mechanics.find(m=>m.kind==='ablaze-effect')?.value;
          const covered=percent('점화 외 화염 대미지 중 화상 상태에 가한 비율 (%)',100);
          mechanic('ablaze-other-fire',15*(1+bonus/100)*covered/100,'점화 외 화염 대미지 추가 배율');
        }
      }
    }
  }
  const consumed=new Set(texts);
  return {controls,facts,effects,mechanics,unsupported,blockedControl,missing:pending?missing:null,
    handled:blockers.filter(b=>parts([b.sourceText]).every(line=>consumed.has(line))).map(b=>b.sourceText)};
}

function readStatus({mechanic,percent,state,block},kind,position,limit=1){
  // Keep a distinct slot for each status, even as the selected subset
  // changes. A measured uptime must never become a probability.
  const label={ignite:'점화',trauma:'외상',wilt:'몰락'}[kind];
  const base=percent('보정 전 기본 '+label+' 평균 대미지 (모든 출처 합계)',1e9,position);
  if(base===0)block('기본 '+label+' 대미지를 0보다 크게 입력하세요.','snapshot-'+(2000+position));
  mechanic('observed-base-'+kind,base,'기본 '+label+' 평균','');
  const model=state(label+' 유지량 기준',['실제 유지량',kind==='wilt'?'일정한 적중 간격 · 중첩 상한 미도달':'일정한 단발 적중 · 갱신 없음'],position+1);
  if(model===0){
    const stacks=kind==='wilt'?percent('추가 부여를 포함한 평균 몰락 중첩',30,position+2):
      limit>1?percent('추가 부여를 포함한 평균 점화 중첩',limit,61):percent('실제 '+label+' 유지율 (%)',100,position+2)/100;
    mechanic('observed-count-'+kind,stacks,'실제 유지한 '+label,'중첩');
    return stacks;
  }
  if(model===1)mechanic('prior-chance-'+kind,percent('모든 보조 적용 전 '+label+' 확률 (%)',100,position+50),
    '보조 적용 전 '+label+' 확률');
}

const rules = new Map();
rule("Frost_Impact_Ice_Cluster_Magnificent",[
  "@ generates # additional waves of Ice Spikes, but each wave of Ice Spikes no longer additionally increases damage",
],({mechanic},[waves])=>{
  mechanic('spike-waves',waves,'추가 웨이브','회');
  mechanic('flat-waves',1,'웨이브별 증폭 제외','');
});
rule("Frost_Impact_Chilling_Surge_Noble",[
  "Each wave of @'s Ice Spikes no longer additionally increases damage",
  "-# % additional Ice Spike Interval for @",
],({mechanic},[loss])=>{
  mechanic('flat-waves',1,'웨이브별 증폭 제외','');
  mechanic('spike-interval',-loss,'얼음 가시 간격');
});
rule("Hammer_of_Ash_Blast_Quake_Noble",[
  "@'s Projectiles always Penetrate their targets and cause # additional explosion(s)",
],({mechanic},[n])=>mechanic('hammer-extra',n,'추가 폭발','회'));
rule("Serpent_Beam_Twin_Blaze_Noble", [
  "When casting the Combo Finisher of @, creates a Fire Snake at your side that recasts the finisher once",
], ({flag,mechanic})=>{
  mechanic('finisher-recast',flag('재시전한 피니시도 같은 적에 적중'),'피니시 재시전 적중','회');
});

rule("Savage_Charge_Raid_Noble", [
  "Triggers Demolisher and removes all channeled stacks if you have Demolisher Charge when @ is at max channeled stacks. Otherwise, removes all channeled stacks",
  "-# % Movement Speed while channeling @",
], ({mechanic,fact},[loss])=>{
  mechanic('demolish-reset',1,'최대 중첩 시 충전 소모','회');
  fact('채널링 중 이동 속도',-loss);
});

rule("Charged_Pummel_Connected_Magnificent", [
  "The bonus to the max channeled stacks of @ is also applied to the min channeled stacks, but the skill's min channeled stacks will not be affected by other bonuses",
], ({mechanic})=>mechanic('pummel-minimum',1,'최대 중첩 보너스의 최소 중첩 반영', '배'));

rule("Focused_Slash_Behead_Noble", [
  "Removes the Area tag from @",
  "@ can now only hit # enemy",
], ({mechanic},[count])=>mechanic('force-steep',count,'슬래시 단일 대상','명'));

rule("Whirlwind_Endless_Wind_Magnificent", [
  "Steep Strikes of @ release Wind Blades at enemies within #m instead of dealing damage to enemies around you",
], ({mechanic,flag},[distance])=>{
  mechanic('wind-blade',distance,'칼날 발사 거리','m');
  mechanic('wind-blade-contacts',flag('슬래시 시 '+distance+'m 이내 대상에 칼날이 닿음'),'대상에 닿는 칼날','개');
});

rule("Whirlwind_Whirling_Blade_Noble", [
  "@ now has the Projectile tag. Wind Blade Quantity is not affected by Projectile Quantity bonuses",
], ({mechanic})=>mechanic('whirlwind-projectile',1,'투사체 태그 적용',''));

rule("Split_Shot_Diversion_Magnificent",[
  "@'s Projectiles will aim at different targets in front of you",
],({mechanic})=>mechanic('split-targets',1,'단일 대상에 적중하는 투사체 상한','발'));
rule("Split_Shot_Volley_Magnificent",[
  "@'s Projectiles will be fired as a volley",
],({flag,block,input,mechanic})=>{
  const several=flag('같은 적에게 여러 투사체 적중');
  if(several===1){
    const hits=input('일제 사격 한 번에 같은 적에게 닿는 투사체 수',100);
    if(hits<2)block('여러 투사체가 적중하면 2발 이상 입력하세요.',1);
    mechanic('split-volley',hits,'일제 사격 적중 수','발');
  }else if(several===0)mechanic('split-targets',1,'단일 적중 경로','발');
});
rule("Ice_Shot_Batter_Noble",[
  "@'s explosions can hit enemies hit by Projectiles",
],({mechanic})=>mechanic('ice-shot-overlap',1,'본타와 후속타 중복 적중 가능',''));
rule("Lightning_Beam_Salvo_Noble",[
  "@'s thunderbolts follow the character and do not actively attack. When you use @, @'s thunderbolt launches a Lightning Beam at the target for #s",
],({mechanic},[seconds])=>mechanic('beam-salvo',seconds,'시전 후 광선 지속 시간','초'));
rule("Bombard_Guided_Magnificent",[
  "@ can attack # additional time with its tracking radius increased to #m and tracking angle to #°",
],({input,mechanic},[n,radius,angle])=>{
  mechanic('guided-contact',input('추가 공격 중 대상에 닿은 횟수',n),'추가 공격 적중','회');
});
rule("Thunderbolt_Overload_Retribution_Magnificent",[
  "+# Jump(s) for @",
  "After @'s Projectiles land, they target an enemy with the highest rarity within #m and Jump at the target. Projectiles Jump on the spot after the target is defeated",
],({mechanic,flag,input,block},[jumps])=>{
  mechanic('projectile-jumps',jumps,'추가 점프','회');
  if(flag('같은 적에게 다시 적중')===1){
    const hits=input('첫 적중 뒤 같은 적에게 다시 닿은 점프 수 (분열 제외)',2+jumps);
    if(hits===0)block('같은 적에게 다시 닿은 점프 수를 1회 이상 입력하세요.',1);
    mechanic('overload-repeat',hits,'점프 후 추가 적중','회');
  }
});
function rule(key,patterns,apply,unsupported) {
  rules.set(key,{patterns,apply,unsupported});
}

rule("Tangle_Surge", [
  "+# % additional damage for @ for each active Tangle",
], ({effect,input},[rate])=>{
  effect(rate*input('현재 활성 부착 수'));
});

rule("Swiftstep_Spell", [
  "+# % additional damage for @ after moving for more than # s",
  "Loses this bonus if you stand still for more than # s, and -# % additional damage for @ for # s",
], ({effect,state},[bonus,seconds,stop,penalty,life])=>{
  const mode=state('이동 상태',['효과 없음',seconds+'초 초과 이동',stop+'초 초과 정지 후 '+life+'초 이내']);
  effect([0,bonus,-penalty][mode]);
});

rule("Elemental_Impact", [
  "+# % additional Elemental Damage for @ if it has dealt all types of Elemental Damage recently",
], ({effect,flag},[rate])=>{
  effect(rate*flag('최근 이 스킬로 모든 종류의 원소 대미지를 줌'),'supported-skill-elemental-damage');
});

rule("Willpower", [
  "While standing still, gains # stack of buff when using @. Stacks up to # time(s)",
  "The buff lasts for another # s after you start moving",
  "+# % additional damage for @ for every stack of buffs while standing still (multiplies)",
], ({effect,input,fact},[gain,max,linger,rate])=>{
  const stacks=input('정지 중 유효 중첩 수',max);
  effect(compound(rate,stacks));
  fact('이동 후 유지 시간',linger,'초');
});

rule("Empowered_Channeling", [
  "+# % additional damage for @ for every # s spent channeling, up to # time(s)",
  "This effect lasts up to # s longer when channeling stops",
], ({effect,input},[rate,seconds,max,linger])=>{
  effect(rate*input('채널링 '+seconds+'초당 유효 중첩 수 (중단 후 '+linger+'초간 유지)',max));
});

rule("Vigor_Restitution", [
  "# % additional damage (multiplies) for @ for every # % Max Life consumed recently, up to # time(s)",
], ({effect,percent},[rate,per,max])=>{
  const spent=percent('최근 소모한 HP (최대 HP 대비 %)');
  effect(compound(rate,Math.min(max,Math.floor(spent/per))));
});

rule("Ailment_Termination", [
  "@ deals # % additional damage for every type of Ailment on enemy (multiplies)",
  "@ -# % Ailment Duration",
], ({effect,mechanic,input,build,block},[rate,duration])=>{
  const types=input('대상에게 적용 중인 서로 다른 이상 상태 수',100);
  effect(compound(rate,types));
  mechanic('ailment-duration',-duration,'이상 상태 지속 시간');
  if (build && theaCombatEnabled(build)) block('이상 상태 지속 시간과 가동률의 복합 계산 미지원');
});

rule("Hunting_Tempo", [
  "# % additional damage and +# % Knockback Chance to the next # supported skill(s) for every # m moved",
], ({effect,mechanic,flag},[rate,knock,count,distance])=>{
  const active=flag(distance+'m 이동 후 '+count+'회 이내 공격');
  effect(rate*active);
  mechanic('knockback-chance',knock*active,'넉백 확률');
});

rule("Grudge", [
  "@ deals +# % additional damage to Cursed enemies",
  "When @ deals damage to a Cursed target, there is a +# % chance to Paralyze it",
], ({effect,mechanic,flag},[rate,paralyze])=>{
  const cursed=flag('저주받은 적');
  effect(rate*cursed);
  mechanic('paralysis-chance',paralyze*cursed,'저주 대상 마비 확률');
});

rule("Reckless_Aggression", [
  "While having Attack Aggression or Spell Aggression , # % additional damage for @ for each enemy within # m, up to +# %",
  "-# % Defense while having Attack Aggression or Spell Aggression",
], ({effect,mechanic,input,flag},[rate,distance,cap,defense])=>{
  const active=flag('공격 또는 주술 과격 적용 중');
  const count=input(distance+'m 내 적 수');
  effect(active*Math.min(cap,count*rate));
  mechanic('aggression-defense',-defense*active,'과격 상태 방어');
});

rule("Honed_Edge", [
  "While wielding a Two-Handed Weapon, +# % Critical Strike Rating for @ for every # Base Damage on the weapon, up to +# %",
], ({effect,input},[rate,per,max])=>{
  const base=input('양손 무기의 기본 대미지 (미사용 시 0)');
  effect(Math.min(max,Math.floor(base/per)*rate),crit,'add');
});

rule("Frostbloom", [
  "+# % Critical Strike Rating against enemies for @ for each point of enemy's Frostbite Rating exceeding #, up to +# %",
], ({effect,input},[rate,threshold,cap])=>{
  effect(Math.min(cap,rate*Math.max(0,input('적 빙결 수치')-threshold)),crit,'add');
});

rule("Critical_Strike_Damage_Increase", [
  "# % additional damage for @ when it lands a Critical Strike",
], ({mechanic},[rate])=>{
  mechanic('critical-hit-only',rate,'크리티컬 적중 시 추가 대미지');
});

rule("Electric_Overload", [
  "@ gains a buff on Critical Strike. The buff lasts # s.",
  "Buffs grant +# % additional Lightning Damage to this skill",
], ({effect,flag},[seconds,rate])=>{
  effect(rate*flag('크리티컬 후 '+seconds+'초 버프 적용 중'),'supported-skill-lightning-damage');
});

rule("Precise_Malleable", [
  "@ +# % Aura Effect if there is an Elite within # m. Otherwise, -# % additional Aura Effect",
], ({effect,flag},[bonus,distance,loss])=>{
  const elite=flag(distance+'m 내 강적 있음');
  effect(bonus*elite,aura,'add');
  effect(-loss*(1-elite),aura,'more');
});

rule("Precise_Safety_in_Numbers", [
  "+# % Aura Effect for each ally affected by @, stacking up to # time(s)",
], ({effect,input},[rate,max])=>{
  effect(rate*input('오라 영향을 받는 아군 수 (최대 '+max+'명 반영)',max),aura,'add');
});

rule("Precise_Stand_as_One", [
  "@ +# % Aura Effect for each Aura that affects you, stacking up to # time(s)",
], ({effect,input},[rate,max])=>{
  effect(rate*input('자신에게 적용 중인 오라 수 (최대 '+max+'개 반영)',max),aura,'add');
});

rule("Precise_Selfless", [
  "-# % additional Aura Effect received from @.",
], ({effect},[loss])=>{
  effect(-loss,aura,'more');
});

rule("Attack_Focus", [
  "Gains # Fervor Rating when @ hits an enemy",
], ({mechanic},[gain])=>{
  mechanic('fervor-on-hit',gain,'적중 시 전의 수치','');
});

rule("Phantom_Trace", [
  "Gains Blur when @ deals Damage Over Time",
], ({mechanic},[])=>{
  mechanic('blur-on-dot',1,'지속 대미지 부여 시 방황 획득','회');
});

rule("Thornfield_Retribution_Noble", [
  "You take True Damage equal to # % of Max Life and Energy Shield every second if you are inside @'s Terra",
  "+# % additional damage for @ every # s while within @'s Terra. Stacks up to # time(s)",
], ({effect,mechanic,input},[cost,rate,seconds,max])=>{
  const stacks=input('영역 안에서 '+seconds+'초당 중첩 수',max);
  effect(rate*stacks);
  mechanic('terra-self-loss',cost,'영역 안에서 초당 최대 HP·보호막 손실');
});

rule("Ice_Focus_Frigid_Wind_Noble", [
  "+#% additional Skill Area and +#% additional damage every second for @ while the Ice Storm lasts. Stacks up to # time(s)",
], ({effect,mechanic,input},[area,rate,max])=>{
  const count=input('얼음 폭풍 지속 중 1초당 중첩 수',max);
  effect(rate*count);
  mechanic('area-more',area*count,'추가 스킬 범위');
});

rule("Moons_Dawn_Resplendence_Magnificent", [
  "Enemies take +# % additional damage from @ each time they were hit by @ recently. Stacks up to # time(s)",
], ({effect,input},[rate,max])=>{
  const count=input('최근 이 스킬로 적중한 횟수',max);
  effect(rate*count);
});

rule("Lightning_Shot_Crossed_Lightning_Noble", [
  "+# Chain Lightning Quantity for @ for every # Dexterity, stacking up to # time(s)",
  "When having at least # Dexterity, +# % additional damage for @",
], ({mechanic},[chains,step,max,threshold,rate])=>{
  mechanic('chain-dex-step',step,'번개 사슬 1개당 민첩','');
  mechanic('chain-max',max*chains,'번개 사슬 증가 상한','개');
  mechanic('chain-dex',threshold,'대미지 증가에 필요한 민첩','');
  mechanic('chain-more',rate,'민첩 충족 시 추가 대미지');
});

rule("Lightning_Storm_Surging_Thunder_Magnificent", [
  "For every # s duration of @, # % additional damage and # % base radius. Stacks up to # time(s)",
], ({effect,mechanic,input},[interval,rate,radius,max])=>{
  const n=input('스킬 지속 시간 '+interval+'초당 중첩 수',max);
  effect(n*rate);
  mechanic('base-radius',n*radius,'기본 반경');
});

rule("Modularization_Resonance_Magnificent", [
  "+# % Command Return Speed per second",
], ({mechanic},[speed])=>{
  mechanic('command-return',speed,'초당 통솔 회복 속도');
});

rule("Modularization_Shared_Burden_Magnificent", [
  "When there is # or more Minions summoned by @, # % of damage taken is transferred to a Minion summoned by @",
], ({mechanic,flag},[threshold,amount])=>{
  mechanic('minion-transfer',amount*flag('이 스킬로 소환한 소환체 '+threshold+'기 이상'),'소환체에 전이하는 대미지');
});

rule("Modularization_Calibrate_Noble", [
  "For each hit the summoner landed in the last # s, +# % additional damage for Minions summoned by @. Stacks up to # time(s)",
], ({effect,input},[seconds,rate,max])=>{
  effect(input('최근 '+seconds+'초간 소환자가 적중한 횟수',max)*rate,minion);
});

rule("Focused_Shot_Aspire_Magnificent", [
  "While having # Fervor Rating , +# % additional damage for @ every time it is used. Stacks up to # time(s). The damage bonus is lost when Fervor Rating is lower than #",
], ({effect,input},[start,rate,max,reset])=>{
  effect(input('전의 '+start+'에서 획득한 중첩 ('+reset+' 미만 시 초기화)',max)*rate);
});

rule("Focused_Shot_Building_Momentum_Noble", [
  "If @ is not used within # s, lose # Fervor Rating every #s",
  "@ +# % additional damage every # s when you have at least # Fervor Rating , stacking up to # time(s)",
], ({effect,mechanic,input},[delay,loss,interval,rate,seconds,need,max])=>{
  effect(input('전의 '+need+' 이상에서 '+seconds+'초당 유효 중첩',max)*rate);
  mechanic('fervor-loss',-loss,delay+'초 미사용 시 '+interval+'초당 전의','');
});

rule("Summon_Rock_Magus_Stone_Refinement_Noble", [
  "# % of the bonus and additional bonus to the Summoner's Armor is also applied to Minions summoned by @",
  "+# % additional damage for Minions summoned by @ for every # Armor they have, up to # %",
], ({effect,mechanic,input},[armor,rate,per,cap])=>{
  const value=input('소환자 아머 보너스 반영 후 소환체 아머');
  effect(Math.min(cap,Math.floor(value/per)*rate),minion);
  mechanic('minion-armor-bonus',armor,'소환자 아머 보너스 반영 비율');
});

rule("Forking_Thunder_Swift_Bolt_Magnificent", [
  "+# % additional damage for @ for each time it was cast recently, up to # time(s)",
  "+# % additional Projectile Speed for @ for each time it was cast recently, up to # time(s)",
], ({effect,mechanic,input},[rate,max,speed,speedMax])=>{
  const count=input('최근 이 스킬 사용 횟수',Math.max(max,speedMax));
  effect(rate*Math.min(max,count));
  mechanic('projectile-speed',speed*Math.min(speedMax,count),'추가 투사체 속도');
});

rule("Haunting_Abomination_Misdeeds_Noble", [
  "Additionally increases this skill's damage when @'s Terra expands: +# % additional damage for every #s the expansion lasts",
], ({effect,input},[rate,interval])=>{
  effect(rate*input('영역 확장 '+interval+'초당 중첩'));
});

rule("Whirlwind_Blade_Sharpen_Noble", [
  "For every #s duration of @'s Projectiles, +# % additional Hit Damage, stacking up to # time(s)",
], ({effect,input},[interval,rate,max])=>{
  effect(rate*input('투사체 지속 시간 '+interval+'초당 중첩 수',max),hit);
});

rule("Nether_Grasp_Devour_Magnificent", [
  "+# % Skill Area for this skill for # s upon defeating an enemy inside the Nether Terra's central area. Stacks up to # time(s)",
  "+# % additional damage for this skill for each enemy inside the Nether Terra's central area, up to +# % additional damage",
], ({effect,mechanic,input},[area,seconds,max,rate,cap])=>{
  mechanic('area',input('최근 '+seconds+'초간 중앙 처치 중첩',max)*area,'스킬 범위');
  effect(Math.min(input('영역 중앙의 적 수')*rate,cap));
});

rule("Ice_Shot_Ice_Blast_Magnificent", [
  "When a Projectile of @ hits, for every # Frostbite Rating the enemy has, # % base radius for the generated explosion, stacking up to # time(s)",
  "When a Projectile of @ hits, for every # Frostbite Rating the enemy has, # % additional damage, up to +# %",
], ({effect,mechanic,input},[step,radius,max,per,rate,cap])=>{
  const rating=input('투사체 적중 시 적의 빙결 수치');
  mechanic('base-radius',Math.min(max,Math.floor(rating/step))*radius,'폭발 기본 반경');
  effect(Math.min(cap,Math.floor(rating/per)*rate));
});

rule("Shadow_Swamp_Overlapping_Waves_Noble", [
  "For every time the enemy has been hit by Shadow Shot recently, @ deals +# % additional damage to it. Stacks up to # times",
], ({effect,input},[rate,max])=>{
  effect(rate*input('최근 그림자 탄환 적중 횟수',max));
});

rule("Icebound_Beam_Frostbitten_Magnificent", [
  "@'s Beam inflicts # stack of debuff that lasts for #s on enemies on hit, with each stack of debuff additionally increasing the skill's damage by +# % . Stacks up to # times",
], ({effect,input},[gain,seconds,rate,max])=>{
  effect(rate*input('대상의 광선 디버프 중첩 ('+seconds+'초)',max));
});

rule("Inexhaustible_Barrage_Fatal_Pursuit_Noble", [
  "-# % Skill Area for @ when using a gun",
  "+# % additional damage for @ when using a gun",
], ({effect,mechanic,flag},[area,rate])=>{
  const active=flag('총 사용 중');
  effect(rate*active);
  mechanic('area',-area*active,'스킬 범위');
});

rule("Scorching_Beam_Shockwave_Magnificent", [
  "For every explosion generated by @ recently, +# % additional Skill Area and +# % additional damage for this skill, up to # time(s)",
], ({effect,mechanic,input},[area,rate,max])=>{
  const n=input('최근 이 스킬로 발생한 폭발 수',max);
  effect(rate*n);
  mechanic('area-more',area*n,'추가 스킬 범위');
});

rule("Scorching_Beam_Supercharge_Magnificent", [
  "+# % additional damage for @ for every channeled stack",
], ({effect,input},[rate])=>{
  effect(rate*input('현재 채널링 중첩 수'));
});

rule("Blazing_Bullet_Ignition_Point_Noble", [
  "-# % additional Explosion Area for @",
  "+# % additional damage for @ when the bonus and additional bonus to Skill Area reach at least # %",
], ({effect,mechanic,flag},[area,rate,threshold])=>{
  effect(rate*flag('스킬 범위 보너스 합계 '+threshold+'% 이상'));
  mechanic('explosion-area',-area,'추가 폭발 범위');
});

rule("Mind_Control_Enthrall_Noble", [
  "@ links to your own Minions whenever possible, removing #% of Minions' Life per second. This skill deals +# % additional damage to enemies for every Minion it is linked to, up to # Minions",
], ({effect,mechanic,input},[loss,rate,max])=>{
  const n=input('연결된 아군 소환체 수',max);
  effect(rate*n);
  mechanic('link-life-loss',loss,'연결된 소환체 초당 HP 소모');
});

rule("Mind_Control_Concentrate_Magnificent", [
  "+# % additional damage for this skill for every link less than maximum links",
], ({effect,input},[rate])=>{
  effect(rate*input('최대 연결 수에서 부족한 수'));
});

rule("Lightning_Beam_Relentless_Magnificent", [
  "For #s, +# % additional damage for @ every time it is used. Stacks up to # time(s)",
], ({effect,input},[seconds,rate,max])=>{
  effect(rate*input('최근 '+seconds+'초간 이 스킬 사용 중첩',max));
});

rule("Homing_Frost_Bolt_Frost_Barb_Magnificent", [
  "+# Penetration(s) for @ when having at least # unfired Frost Bolt(s)",
  "+# % additional damage for @ when having at least # unfired Frost Bolt(s)",
], ({effect,mechanic,input},[penetration,need,rate,threshold])=>{
  const n=input('아직 발사하지 않은 서리 화살 수');
  mechanic('projectile-penetrations',n>=need?penetration:0,'관통 횟수','회');
  effect(n>=threshold?rate:0);
});

rule("Bombard_Grenade_Noble", [
  "The max Split Quantity of @ is #",
  "For every +# Split Quantity, +# % additional damage for @",
], ({effect,input},[max,step,rate])=>{
  effect(rate*Math.floor(input('적용된 추가 분열 수량',max)/step));
});

rule("Frost_Terra_Cohesion_Noble", [
  "+# % additional damage and -# % Skill Area for the Terra created by @ every #s. Stacks up to # times",
], ({effect,mechanic,input},[rate,area,interval,max])=>{
  const n=input('영역 생성 후 '+interval+'초당 중첩 수',max);
  effect(rate*n);
  mechanic('area',-area*n,'스킬 범위');
});

rule("Path_of_Flames_Raging_Boil_Noble", [
  "+# % additional damage for @ for #s when passing by an Elite while channeling @. Stacks up to # times",
  "The effect has a # s interval against the same target. The interval refreshes immediately when you are # m away from the target",
], ({effect,input,fact},[rate,seconds,max,interval,distance])=>{
  effect(rate*input('강적 통과 후 '+seconds+'초간 유효 중첩 수',max));
  fact('동일 대상 간격',interval,'초');
  fact('간격 초기화 거리',distance,'m');
});

rule("Howling_Gale_Rapid_Sweep_Magnificent", [
  "+# % additional damage for every #s the Gale of the skill lasts. Stacks up to # time(s). For every channeled stack this skill loses, loses # stacks of this buff. All stacks of this buff are lost when all channeled stacks are lost",
], ({effect,input,fact},[rate,interval,max,loss])=>{
  effect(rate*input('채널링 감소 반영 후 돌풍 중첩 수',max));
  fact('채널링 중첩당 감소량',loss,'중첩');
});

rule("Split_Shot_Collaboration_Noble", [
  "+# % additional damage for @ for every +# Projectile Quantity",
], ({effect,input},[rate,step])=>{
  effect(rate*Math.floor(input('추가 투사체 수량')/step));
});

rule("Summon_Frost_Magus_Piercing_Cold_Magnificent", [
  "+# % additional damage dealt to Frozen enemies for Minions summoned by @",
], ({effect,flag},[rate])=>{
  effect(rate*flag('대상 동결 상태'),minion);
});

rule("Thunderbolt_Overload_Augmentation_Noble", [
  "+# % additional Skill Area for every time @ Jumps",
  "+# % additional damage for every time @ Jumps",
], ({effect,mechanic,input},[area,rate])=>{
  const n=input('적중 전 점프 횟수');
  mechanic('area-more',area*n,'추가 스킬 범위');
  effect(rate*n);
});

rule("Mind_Control_Entice_Noble", [
  "@ is affected by Skill Area Bonus",
  "@ deals -#% additional damage to enemies in proximity",
], ({effect,flag},[penalty])=>{
  effect(-penalty*flag('근거리의 적'));
});

rule("Vigilant_Guard", [
  "Gains Vigilance while holding a Shield",
  "+# % Vigilance Effect gained by @ if damage was taken in the last # s",
], ({mechanic,state,percent,effect},[rate,seconds])=>{
  const mode=state('방패와 피격 상태',['방패 없음','방패 장착','방패 장착 및 최근 '+seconds+'초 이내 피격']);
  if(mode>0){
    // SS14 help 774, buff 11940: 1.5 per complete 10%, capped before
    // scaling the buff. Ask for the qualifying block, not final damage.
    const chance=percent('경계에 적용되는 막기 확률 (%)',200);
    effect(Math.min(15,1.5*Math.floor(chance/10))*(1+(mode===2?rate:0)/100));
  }
  mechanic('vigilance-effect',mode===2?rate:0,'경계 효과 증가');
});

rule("Inspiring_Warcry", [
  "-# % additional damage taken for # s when casting @",
], ({mechanic,flag},[rate,seconds])=>{
  mechanic('damage-taken',-rate*flag('시전 후 '+seconds+'초 이내'),'추가 받는 대미지');
});

rule("Emergency_Aid", [
  "@ gains # Charging Progress when suffering a Severe Injury . Interval: #s",
], ({mechanic,fact},[rate,seconds])=>{
  mechanic('charge-progress',rate,'중상 시 충전 진행도','');
  fact('발동 간격',seconds,'초');
});

rule("Emergency_Avoidance", [
  "Gains a stack of buff when you use @: # % Evasion per stack of buffs",
  "The buff lasts #s, stacking up to # times.",
  "Gains # stack of buff when you use @.",
  "The buff lasts # s, stacking up to # times",
], ({mechanic,input},[rate,seconds,max])=>{
  mechanic('evasion',rate*input('최근 '+seconds+'초간 사용 중첩',max),'회피');
});

rule("Thunder_Spike_Numb_Magnificent", [
  "# % chance to inflict # stack of Numbed on enemies within a #m radius when @'s Shadows hit an enemy",
], ({mechanic},[chance,count,distance])=>{
  mechanic('shadow-numbed',chance,distance+'m 이내 마취 '+count+'중첩 확률');
});

rule("Friend_of_Spirit_Magi", [
  "When having at least # type(s) of Spirit Magus at the same time, Origin of Spirit Magus provided by @ +# % Effect",
], ({mechanic,flag},[threshold,rate])=>{
  mechanic('magus-origin',rate*flag('마령 '+threshold+'종 이상 보유'),'마령의 근원 효과');
});

rule("Modularization_Sever_Noble", [
  "Minions summoned by @ are immune to damage",
  "±# % additional damage for the summoner when there is at least # Minion summoned by @",
], ({mechanic},[rate,threshold])=>{
  mechanic('module-summoner-damage',rate,'소환체 '+threshold+'기 이상일 때 소환자 추가 대미지');
  mechanic('module-threshold',threshold,'필요 소환체 수','기');
});

rule("Modularization_Cluster_Magnificent", [
  "+# % additional Minion Damage for the summoner for every Minion summoned by @",
], ({mechanic},[rate])=>{
  mechanic('module-army-damage',rate,'이 스킬의 소환체 한 기당 전체 소환체 추가 대미지');
});

rule("Focused_Shot_Long_Shot_Magnificent", [
  "When there are no enemies nearby , Fervor 's effect on @ additionally +# % (does not apply to the basic effects of Fervor)",
], ({flag,mechanic},[rate])=>{
  mechanic('shot-fervor-more',rate*flag('주변에 적 없음'),'기본 효과를 제외한 전의 추가 효과');
});

rule("Dulled_Edge", [
  "+# % Critical Strike Damage Mitigation while @ lasts",
], ({mechanic,flag},[rate])=>{
  mechanic('critical-mitigation',rate*flag('보조 대상 스킬 지속 중'),'크리티컬 대미지 감면');
});

rule("Summon_Rock_Magus_Forging_Magnificent", [
  "+# % additional Cooldown Recovery Speed for the Ultimate of Minions summoned by @",
  "Every time Minions summoned by @ use Ultimate , +# % Skill Area for Ultimate . Lasts for # s. Stacks up to # time(s)",
  "For each time Minions summoned by @ use their Ultimate , +# % additional Hit Damage (multiplies) for their Ultimate . Lasts for # s. Stacks up to # time(s)",
], ({input,fact,block,mechanic,flag,percent},[cdr,area,seconds,cap,rate,duration,max])=>{
  const n=input('적중 시점의 궁극기 중첩 (최근 '+duration+'초)',max);
  if(n>0){
    const bloom=flag('궁극기 시전 시 만개 상태');
    if(bloom===0)block('궁극기를 사용할 때의 만개 상태를 확인하세요.',1);
    if(bloom===1){
      const count=input('궁극기 범위 안의 적 수 (8명 이상은 8)',8);
      if(count===0)block('궁극기 범위 안의 적을 1명 이상 입력하세요.',2);
      const frequency=percent('한 마리당 궁극기 사용 횟수 (초당)',1000);
      if(frequency===0)block('궁극기 사용 횟수를 입력하세요.',3);
      mechanic('rock-ultimate',frequency,'초당 궁극기 사용','회');
      mechanic('rock-ultimate-targets',count,'범위 안의 적','명');
      mechanic('rock-ultimate-speed',percent('마령 공격 속도 증가량 (%)'),'공격 속도 증가');
      mechanic('rock-ultimate-feed',input('궁극기 사용 직전 양분 중첩',10),'양분','회');
      mechanic('rock-ultimate-recovery',cdr,'궁극기 추가 쿨타임 회복 속도');
      mechanic('rock-ultimate-stacks',n,'궁극기 적중 시 중첩','회');
      mechanic('rock-ultimate-more',compound(rate,n),'궁극기 추가 적중 대미지');
    }
  }
  fact('궁극기 쿨타임 회복 속도',cdr);
  fact('궁극기 범위',area*Math.min(n,cap));
});

rule("Defense_Form", [
  "+# % chance to Weaken the enemy for every # Command when hit by a Minion summoned by @",
], ({mechanic,input},[rate,per])=>{
  mechanic('weaken-on-hit',rate*Math.floor(input('현재 통솔 수치')/per),'약화 확률 증가');
});

rule("Summon_Thunder_Magus_Heavy_Arrow_Noble", [
  "When Minions summoned by @ are at Stage # or higher and are Empowered, +# Base Projectile Quantity for their Enhanced Skill",
], ({flag,fact},[stage,n])=>{
  fact('강화 스킬 기본 투사체 수량',n*flag(stage+'단계 이상이며 강화 상태'),'개');
});

rule("Thunder_Focus_Tremor_Noble", [
  "For every # Focus Pts consumed by @, @ inflicts # additional stack(s) of Numbed on hit",
], ({mechanic},[step,gain])=>{
  mechanic('focus-numbed',gain,'주입 '+step+' 소모당 적중 후 마취','중첩');
});

rule("Corrosion_Focus_Splash_Noble", [
  "For every +# to Projectile Quantity, @ launches # additional Projectile(s), up to # additional Projectile(s)",
], ({input,mechanic,record,block},[step,rate,max])=>{
  const falloff=record.detail.match(/Corrosion Orb's Shotgun Effect falloff coefficient is ([\d.]+)%/u);
  if(!falloff)return block('침식 오브의 후속 적중 감쇠 미확인');
  mechanic('orb-falloff',+falloff[1],'후속 적중 감쇠');
  mechanic('orb-extra',Math.min(max,rate*Math.floor(input('추가 투사체 수량')/step)),'추가 투사체','개');
});

rule("Corrosion_Focus_Clustering_Magnificent", [
  "If the character is within # m of a Projectile launched by @, +# % additional damage for the Projectile",
], ({flag,mechanic},[distance,rate])=>{
  mechanic('orb-more',flag('적중한 오브가 모두 캐릭터와 '+distance+'m 이내')*rate,'오브 추가 대미지');
});

rule("Corrosion_Focus_Infection_Magnificent", [
  "-# % Elemental and Erosion Resistance for enemies when @ hits. Lasts for # s",
], ({flag,mechanic},[amount,duration])=>{
  mechanic('orb-resist',-amount*flag('적중 후 '+duration+'초 이내'),'대상 원소·부식 저항');
});

rule("Blizzard_Numbing_Cold_Noble", [
  "+# % Cold Penetration for @ for every Barrage wave",
], ({mechanic},[rate])=>{
  mechanic('wave-penetration',rate,'웨이브당 냉기 관통');
});

rule("Haunting_Abomination_Feud_Magnificent", [
  "+# % additional damage taken by the enemy selected by @",
  "+# % additional damage taken by the selected enemy for every enemy defeated by @. Stacks up to # time(s)",
], ({input,fact,flag,mechanic},[base,rate,max])=>{
  const n=input('선택한 적에게 적용할 처치 중첩 수',max);
  const active=flag('계산 대상이 이 스킬로 선택한 적');
  mechanic('target-all-more',base*active,'기본 추가 받는 대미지');
  mechanic('target-all-more',rate*n*active,'처치에 따른 추가 받는 대미지');
});

rule("Lions_Roars", [
  "Gains # stack of buff for # s when casting @. Stacks up to # times",
  "+# % Warcry Effect to @ per buff stack",
], ({effect,input},[gain,seconds,max,rate])=>{
  effect(rate*input('시전 후 '+seconds+'초 버프 중첩',max),'supported-skill-warcry-effect','add');
});

rule("Defense_Layers", [
  "When casting @, Energy Shield cannot be interrupted by damage for # s",
  "+# % Energy Shield Charge Speed while @ lasts",
], ({mechanic,flag,fact},[seconds,rate])=>{
  mechanic('shield-charge-speed',rate*flag('스킬 지속 중'),'보호막 충전 속도');
  fact('시전 후 충전 중단 방지',seconds,'초');
});

rule("Ring_of_Blades_Razor_Edge_Noble", [
  "+# % additional Projectile Speed for every channeled stack of @",
], ({mechanic,input},[rate])=>{
  mechanic('projectile-speed',rate*input('채널링 중첩 수'),'추가 투사체 속도');
});

rule("Ring_of_Blades_Blade_Formation_Magnificent", [
  "When casting @, creates all Projectiles at once",
  "+# Max Projectiles for @ for every +# Projectile Quantity, up to +#",
], ({input,fact},[gain,per,cap])=>{
  fact('최대 투사체 증가',Math.min(cap,gain*Math.floor(input('추가 투사체 수량')/per)),'개');
});

rule("Whirlwind_Blade_Circling_Noble", [
  "When the distance between @'s Projectile and the character is less than or equal to # m, -# % additional Projectile Speed",
], ({mechanic,flag},[distance,penalty])=>{
  mechanic('projectile-speed',-penalty*flag('투사체와 거리 '+distance+'m 이내'),'추가 투사체 속도');
});

rule("Guard", [
  "Every # time(s) @ is used, gains a Barrier if there's no Barrier . Interval: # s",
], ({mechanic},[per,seconds])=>{
  mechanic('barrier-interval',seconds,'장벽이 없을 때 '+per+'회 사용 시 장벽 획득 간격','초');
});

rule("Split_Firebolt_Focal_Point_Noble", [
  "+# % additional Hit Damage for large fireballs for every # forked small fireball(s) @ has",
], ({input,mechanic},[rate,step])=>{
  mechanic('large-fireball-more',Math.floor(input('분기된 소형 화염구 수 (기본 3개)')/step)*rate,'대형 화염구 추가 적중 대미지');
});

rule("Assault_Command", [
  "+# Critical Strike Rating for Minions summoned by @ when having at least # Command",
], ({mechanic,flag},[flat,need])=>{
  mechanic('minion-flat-crit',flat*flag('통솔 '+need+' 이상'),'소환체 기본 크리티컬 수치','');
});

rule("Blind", [
  "+# % chance to Blind the target when @ hits",
  "# % Blinding Duration caused by @",
], ({mechanic},[chance,duration])=>{
  mechanic('blind-chance',chance,'실명 확률');
  mechanic('blind-duration',duration,'실명 지속 시간');
});

rule("Thunder_Core_Electric_Field_Magnificent", [
  "For each Numbed enemy within #m of a Sentry generated by this skill, +# % additional Sentry Cast Frequency. Stacks up to # time(s)",
], ({input,mechanic},[range,rate,max])=>{
  mechanic('core-frequency',input('보초병으로부터 '+range+'m 이내 마취된 적 수',max)*rate,'보초병 추가 시전 빈도');
});

rule("Thunderbolt_Overload_Leap_Magnificent", [
  "+# Jump(s) for @",
  "+# % additional Projectile Speed for every time @ Jumps",
], ({mechanic,input},[extra,speed])=>{
  mechanic('projectile-jumps',extra,'추가 점프','회');
  mechanic('projectile-speed',speed*input('누적 점프 횟수'),'추가 투사체 속도');
});

rule("Iron_Fortification", [
  "+# % Armor Effective Rate against non-Physical Damage while @ lasts",
], ({mechanic,flag},[rate])=>{
  mechanic('non-physical-armor',rate*flag('스킬 지속 중'),'비물리 대미지에 대한 아머 적용률');
});

rule("Icy_Blade_Quick_Freeze_Magnificent", [
  "When @'s Steep Strike hits a Frozen enemy, explosions generated deal +# % additional Hit Damage",
], ({flag,mechanic},[rate])=>{
  mechanic('blade-burst-more',rate*flag('동결 대상에 슬래시 적중'),'폭발 추가 적중 대미지');
});

rule("Icy_Blade_Hidden_Edge_Noble", [
  "@ cannot obtain Steep Strike attempts with Steep Strike Chance",
  "For every +# % Steep Strike chance, +# % additional Hit Damage for this skill's Steep Strike form",
], ({percent,mechanic},[step,rate])=>{
  mechanic('blade-steep-more',rate*Math.floor(percent('슬래시 확률 (%)')/step),'슬래시 추가 적중 대미지');
});

rule("Shackles_of_Malice_Defile_Magnificent", [
  "When @ hits a target, +# % additional Curse Effect for the target for #s",
], ({flag,mechanic},[rate,duration])=>{
  mechanic('target-curse-more',rate*flag('적중 후 '+duration+'초 이내'),'대상의 추가 저주 효과');
});

rule("Shackles_of_Malice_Spite_Noble", [
  "When the chain hits and explodes, the explosion deals +# % additional Hit Damage (multiplies) for every Curse affecting you",
], ({input,mechanic},[rate])=>{
  mechanic('curse-explosion',compound(rate,input('자신에게 적용 중인 저주 수',100)),'폭발 추가 적중 대미지');
});

rule("Medicinal_Buildup", [
  "When casting @, gains # % of the skill's Charging Progress",
], ({mechanic},[gain])=>{
  mechanic('casting-charge',gain,'시전 시 충전 진행도');
});

rule("Weakness_Infiltration", [
  "+# % Infiltration Effect taken by enemies for # s when @ deals damage",
], ({flag,fact,state,mechanic},[effectRate,seconds])=>{
  const bonus=effectRate*flag('대미지를 준 뒤 '+seconds+'초 이내');
  fact('침투 효과',bonus);
  if(flag('대상에게 원소 침투 적용 중')===1){
    const types=state('대상에게 걸린 침투',['냉기','화염','번개','냉기·화염','냉기·번개','화염·번개','냉기·화염·번개']);
    const mask=[1,2,4,3,5,6,7][types];
    for(const [bit,type,label] of [[1,'cold','냉기'],[2,'fire','화염'],[4,'lightning','번개']])
      if(mask&bit)mechanic('infiltration-'+type,bonus,label+' 침투 효과 증가');
  }
});

rule("Burning_Shot_Ignition_Noble", [
  "When @'s Projectiles cause an explosion, spreads # stack of Ignite inflicted by the Projectiles this time to nearby targets",
  "When @'s explosions deal damage, +# % additional Ignite Damage taken by enemies for # s",
], ({flag,mechanic,fact},[count,rate,duration])=>{
  mechanic('burn-taken',rate*flag('폭발 대미지 후 '+duration+'초 이내'),'적이 받는 추가 점화 대미지');
  fact('주변으로 확산하는 점화',count,'중첩');
});

rule("Burning_Shot_Fiery_Blast_Magnificent", [
  "When a Projectile of @ hits, +# % additional damage for the explosion for every stack of Ignite the enemy has",
  "When a Projectile of @ hits, +# % base radius for the explosion for every stack of Ignite the enemy has",
], ({input,mechanic,fact},[rate,radius])=>{
  const n=input('폭발 직전 대상의 점화 중첩 수',100);
  mechanic('burn-explosion',n*rate,'폭발 추가 대미지');
  fact('폭발 기본 반경',n*radius);
});

rule("Sluggish", [
  "# % chance to inflict # stack(s) of Slow when @ deals damage",
], ({mechanic},[chance,gain])=>{
  mechanic('slow-on-hit',chance,'감속 '+gain+'중첩 확률');
});

rule("Gale_Slash_Brutality_Noble", [
  "Gains # Combo Point(s) after casting the Combo Starter # of @. Cooldown: # s",
  "+# % additional Critical Strike Damage for the Combo Finisher of @ for each Combo Point consumed, stacking up to # time(s)",
], ({mechanic,fact},[gain,starter,seconds,rate,max])=>{
  mechanic('gale-finisher-critical',rate,'포인트당 피니시 크리티컬 대미지');
  mechanic('gale-critical-cap',max,'피니시 적용 상한','중첩');
  fact('시작기 '+starter+' 사용 시 획득 ('+seconds+'초 간격)',gain,'포인트');
});

rule("Wilt_Spike_Wither_Magnificent", [
  "+# % chance for @ to inflict # additional stack(s) of Wilt for every stack of buff of @",
], ({mechanic},[rate])=>{
  mechanic('wilt-extra',rate,'버프당 추가 몰락 부여 확률');
});

rule("Wilt_Spike_Evanescence_Noble", [
  "For every stack of Wilt inflicted by @ recently, # % additional Deterioration Damage and -# % additional Deterioration Duration for @. Stacks up to # time(s)",
], ({input,mechanic},[rate,loss,max])=>{
  const n=input('최근 이 스킬이 부여한 몰락 중첩 수',max);
  mechanic('deterioration-more',n*rate,'추가 악화 대미지');
  mechanic('deterioration-time',-n*loss,'추가 악화 지속 시간');
});

rule("Scorching_Beam_Disintegrate_Noble", [
  "For each stack of Ignite additionally inflicted, +# % additional Ignite Damage for @",
], ({input,percent,mechanic},[rate])=>{
  const count=input('추가 부여한 점화 중첩',99);
  mechanic('ignite-extra-more',rate*count,'점화 중첩별 추가 대미지');
  mechanic('ailment-ignite',percent('추가 보정 전 기본 점화 대미지 평균',1e12),'기본 점화 대미지','');
  mechanic('status-count',percent('이 스킬로 유지한 평균 점화 중첩',Number.isFinite(count)?count+1:100),'평균 적용 중첩','회');
});

rule("Blazing_Meteor_Spark_Magnificent", [
  "+# to Ash generated when @'s Jump count is greater than or equal to #",
], ({flag,fact},[gain,threshold])=>{
  fact('추가 생성 수',gain*flag('점프 횟수 '+threshold+' 이상'),'개');
});

rule("Blazing_Meteor_Detonation_Noble", [
  "+# Ash explosion count for @ for every +# to Projectile Quantity it has, up to +#",
  "The Projectile Quantity of @ is fixed at #",
], ({input,fact},[gain,step,cap,fixed])=>{
  fact('폭발 횟수 증가',Math.min(cap,Math.floor(input('추가 투사체 수량')/step)*gain),'회');
  fact('고정 투사체 수',fixed,'개');
});

rule("Blazing_Bullet_Fiery_Blast_Magnificent", [
  "When @'s explosions hit, they inflict # stack of debuff that lasts for # s and stacks up to # time(s)",
  "For each stack of debuff, +# % base radius for explosions generated by @",
  "For every stack of debuff an enemy has, +# % additional Hit Damage dealt to that enemy by @'s explosions",
], ({input,fact,mechanic},[gain,seconds,max,radius,rate])=>{
  const n=input('폭발 직전 적의 디버프 중첩 ('+seconds+'초)',max);
  fact('폭발 기본 반경',n*radius);
  mechanic('blast-hit-more',rate*n,'폭발 추가 적중 대미지');
});

rule("Path_of_Flames_Heat_Wave_Noble", [
  "Gains up to # % Movement Speed based on the enemy's rarity when passing by an enemy while channeling @. This effect falls off to # within #s",
  "The effect has a #s interval against the same target. The interval refreshes immediately when #m away from the target",
], ({fact},[rate,,seconds,interval,range])=>{
  fact('이동 속도 상한',rate);fact('최대 효과 시간',seconds,'초');fact('같은 대상 재발동 간격',interval,'초');fact('간격 초기화 거리',range,'m');
});
rule("Frigid_Transmission_Thin_Ice_Noble", [
  "Reduces @'s movement distance to # m",
  "Refreshes @'s Cooldown upon inflicting Frost-Seal in any situation. Interval: # s",
], ({flag,fact,block,percent,mechanic},[range,interval])=>{
  fact('이동 거리',range,'m');fact('쿨타임 초기화 간격',interval,'초');
  if(flag('빙결 봉인으로 쿨타임 초기화')===1){
    const rate=percent('초기화 후 실제 시전 횟수 (기본 시전 포함, 초당)',1000);
    if(rate===0)block('초기화 후 실제 시전 횟수를 입력하세요.',1);
    mechanic('frigid-rate',rate,'초당 시전 횟수','회');
    mechanic('frigid-reset-limit',1/interval,'초당 초기화 상한','회');
  }
});
rule("Terrain_of_Malice",[
  "The supported Curse Skill becomes an instant-cast skill. Upon being cast, it inflicts its Curse Effect persistently on enemies within an area centered around the caster. The Duration of the area is equal to the Duration of the Curse Effect of @. CD of @ is changed to #s",
],({mechanic},[seconds])=>mechanic('curse-area-cooldown',seconds,'저주 영역 쿨타임','초'));
rule("Deepened_Curse", [
  "Enemies take +# % additional damage if affected by curses inflicted by @ for at least # s",
], ({flag,mechanic,build,rowIndex},[rate,duration])=>{
  const medium=build?.skills?.active?.[rowIndex]?.supports?.[0]?.supportId;
  if(['supports-ss14-current-activation-medium-perpetual-motion','supports-ss14-current-activation-medium-spell-burst'].includes(medium)){
    mechanic('timed-curse-delay',duration,'저주 심화 대기 시간','초');
    mechanic('timed-curse-more',rate,'저주 심화 중 받는 추가 대미지');
    return;
  }
  mechanic('curse-duration-more',rate*flag('저주 지속 '+duration+'초 이상'),'적이 받는 추가 대미지');
});

rule("Electrifying_Shot_Multishot_Noble", [
  "For every +#% Double Damage Chance @ has, +#% chance to double Projectile Quantity",
], ({percent,fact},[step,rate])=>{
  fact('투사체 수량 두 배 확률 증가',rate*Math.floor(percent('더블 대미지 확률 (%)',100)/step));
});

rule("Additional_Ignite", [
  "@ inflicts # additional stack(s) of Ignite",
  "For each stack of Ignite an enemy has, @ deals +# % additional Ignite Damage to the enemy, up to +# % .",
], ({input,mechanic},[gain,rate,max])=>{
  mechanic('ignite-stack-more',Math.min(max,rate*input('적중 직전 대상 점화 중첩 수')),'추가 점화 대미지');
  mechanic('ignite-grant',gain,'추가 부여하는 점화','중첩');
});

rule("Precise_Friend_of_Spirit_Magi", [
  "When having at least # type(s) of Spirit Magus at the same time, Origin of Spirit Magus provided by @ +# % Effect",
], ({flag,mechanic},[threshold,rate])=>{
  mechanic('magus-origin',rate*flag('마령 '+threshold+'종 이상 보유'),'마령의 근원 효과');
});

rule("Tidewell_Undertow_Noble", [
  "+# erupted Torrent(s) for @ for every # stacks of Terra Charge consumed, up to +#",
  "+# % chance to inflict Slow when @ hits for every # stack(s) of Terra Charge consumed",
], ({mechanic},[gain,step,max,chance,per])=>{
  mechanic('torrent-gain',gain,'추가 급류','개');
  mechanic('torrent-step',step,'추가 급류에 필요한 대지 충전','회');
  mechanic('torrent-limit',max,'추가 급류 상한','개');
  mechanic('slow-per-charge',chance/per,'대지 충전당 감속 확률');
});

rule("Focused_Slash_Tranquility_Magnificent", [
  "While standing still, Fervor's bonus to @ additionally +# % every #s, up to # time(s). When moving, loses this bonus",
], ({input,mechanic},[rate,seconds,max])=>{
  mechanic('fervor-standing',rate*input('정지 '+seconds+'초당 중첩 수',max),'전의 추가 효과');
});

rule("Storm_Field_Conduction_Noble", [
  "+# to the max targets hit by @'s electric current",
  "Changes @'s Currents to +# % additional Hit Damage for each enemy hit",
], ({mechanic},[extra,rate])=>{
  mechanic('extra-current-targets',extra,'전류 최대 적중 대상 수 증가','명');
  mechanic('current-more',rate,'대상당 전류 추가 적중 대미지');
});

rule("Ghost_Blade_Einherjar_Heroes_Noble", [
  "+# % additional Multistrike Damage Increment for every # Sentry(ies) deployed by @",
], ({mechanic},[rate,step])=>{
  mechanic('ghost-increment-more',rate/step,'배치당 연속 공격 대미지 증가량 추가');
});

rule("Ghost_Blade_Einherjar_Unbroken_Magnificent", [
  "+# Projectile Quantity for every # % Multistrike chance of the Sentry deployed by @",
], ({mechanic,flag,block,input,build,rowIndex},[gain,step])=>{
  mechanic('ghost-continuous',step,'추가 투사체당 연속 공격 확률');
  mechanic('ghost-quantity',gain,'연속 공격 확률 '+step+'%당 추가 수량','개');
  if(flag('추가 유령 칼날이 같은 대상에 중복 적중')===1){
    // Projectile quantity is a ceiling, never a guaranteed number of hits.
    const chance=build?.ss14Inputs?.dps?.skills?.[rowIndex]?.ghostChance;
    if(!Number.isFinite(chance))return block('보초병의 연속 공격 확률을 먼저 입력하세요.');
    const cap=Math.floor(chance/step)*gain;
    const contacts=input('한 번 던질 때 실제 중복 적중한 추가 유령 칼날 수',cap);
    if(!(contacts>0))return block('중복 적중한 추가 유령 칼날 수를 생성 수 안에서 선택하세요.',1);
    mechanic('ghost-contacts',contacts,'추가 유령 칼날 적중','회');
  }
});

rule("Ghost_Blade_Einherjar_Prestige_Magnificent", [
  "# % additional Detonation Skill Area for every # % Multistrike chance of the Sentry deployed by @",
  "# % additional Detonation Hit Damage for every # % Multistrike chance of the Sentry deployed by @. Stacks up to # time(s)",
], ({mechanic},[area,per,rate,step,max])=>{
  mechanic('ghost-area',area/per,'연속 공격 확률 1%당 추가 폭발 범위');
  mechanic('ghost-explosion',rate/step,'연속 공격 확률 1%당 폭발 추가 적중 대미지');
  mechanic('ghost-cap',max*step,'폭발 추가 적중 대미지 적용 상한');
});

rule("Well-Fought_Battle", [
  "@ +# % Effect every time it is cast, stacking up to # time(s)",
], ({input,mechanic},[rate,max])=>{
  mechanic('empower-effect',rate*input('시전 중첩 수',max),'스킬 효과');
});

rule("Exhaustion", [
  "There is a +# % chance to inflict Weaken when @ deals damage",
], ({mechanic},[rate])=>{
  mechanic('weaken-chance',rate,'약화 확률');
});

rule("Thrive_in_Adversity", [
  "+# % Effect for @ when there is an Elite within # m",
  "-# % Effect for @ when there are no Elites within # m",
], ({flag,mechanic},[buff,distance,loss])=>{
  const elite=flag(distance+'m 내 강적 있음');
  if(Number.isFinite(elite))mechanic('empower-effect',elite?buff:-loss,'스킬 효과');
});

rule("Blazing_Scorch", [
  "+# % additional Ablaze Effect for each enemy within # m Ignited by @, up to +# %",
], ({input,mechanic},[rate,distance,cap])=>{
  mechanic('ablaze-effect',Math.min(cap,input(distance+'m 이내 이 스킬로 점화한 적 수')*rate),'효과 증가');
});

rule('Fire_Burst_Violent_Blast_Magnificent',[
  'When @ lands a Critical Strike, triggers @ on the target once',
  "The skill triggered by this effect won't trigger this effect again",
],({percent,mechanic})=>{
  mechanic('fire-burst-repeat-hit',percent('단일 대상 폭열 재발동 적중률 (%)',100),'폭열 재발동 적중률');
});

rule("Fire_Burst_Prairie_Fire_Noble", [
  "+# % additional Skill Area for skills cast by Spell Burst when Spell Burst is activated by @. Stacks up to # time(s)",
  "+# % additional Hit Damage for skills cast by Spell Burst each time Spell Burst is activated by @. Stacks up to # time(s)",
], ({input,fact,mechanic},[area,cap,rate,max])=>{
  const n=input('이 스킬의 매직 버스트 발동 중첩',max);
  fact('매직 버스트 추가 스킬 범위',area*Math.min(n,cap));
  mechanic('burst-activation-hit',rate*n,'매직 버스트 추가 적중 대미지');
});

rule("Fire_Burst_Heart_of_Flame_Magnificent", [
  "When @ activates Spell Burst , skills cast by Spell Burst deal +# % additional Hit Damage to enemies at the center for every # stack(s) of Spell Burst Charge consumed. Stacks up to # time(s)",
], ({input,flag,mechanic},[rate,step,max])=>{
  const stacks=input('소모한 매직 버스트 충전 중첩',max*step);
  mechanic('burst-activation-hit',rate*Math.floor(stacks/step)*flag('대상이 중앙에 있음'),'중앙 대상의 매직 버스트 추가 적중 대미지');
});

rule("Marked_Rain_of_Arrows_Heartpiercer_Magnificent", [
  "For every time you used @ recently, +# % Mark Effect, stacking up to # time(s)",
], ({input,mechanic},[rate,max])=>{
  mechanic('rain-mark',rate*input('최근 이 스킬의 사용 중첩 수',max),'표식 효과');
});

rule("Frost_Terra_Snow_Shell_Magnificent", [
  "When you and your allies are on a Terra spawned by @, # % Max Energy Shield will be restored per second",
], ({mechanic,flag},[rate])=>{
  mechanic('shield-restoration',rate*flag('해당 영역 위에 있음'),'초당 최대 보호막 회복');
});

rule("Frost_Spike_Ice_Fission_Noble", [
  "+# % additional Phantom Damage when @ hits a Frozen enemy",
], ({flag,mechanic,input},[rate])=>{
  const frozen=flag('동결된 적에게 적중');
  mechanic('frozen-phantom',rate*frozen,'환영 추가 대미지');
  mechanic('phantom-hits',input('같은 적에 적중한 환영 수 (찌르기만)',100),'같은 적의 환영 적중 수','회');
});

rule("Frost_Impact_Chilling_Buildup_Noble", [
  "+# % additional Ice Spike Interval for @",
  "+# % additional Hit Damage for each wave of Ice Spikes launched by @",
], ({mechanic},[speed,rate])=>{
  // SS14 ko/cn: each wave gets this modifier once. This line does not
  // establish the host's separate stacking order on charged waves.
  mechanic('spike-wave-more',rate,'각 얼음 가시의 추가 적중 대미지');
  mechanic('spike-interval',speed,'얼음 가시 간격');
});

rule("Frost_Core_Puncture_Noble", [
  "+# % Projectile Flight Duration for Sentries deployed by @",
  "For every # time the Projectiles of a Sentry deployed by @ Penetrate, +# % additional Hit Damage",
], ({input,fact,effect},[duration,step,rate])=>{
  fact('투사체 비행 지속 시간',duration);
  effect(rate*Math.floor(input('대상 적중 전 보초병 투사체 관통 횟수',2)/step),hit);
});

rule("Summon_Grim_Phantom_Glare_Magnificent", [
  "For every # time(s) a Minion summoned by @ casts High Energy Beam, # % Skill Area for that cast for every # Command the character has, stacking up to # time(s)",
  "For every # time(s) a Minion summoned by @ casts High Energy Beam, +# % additional damage for that cast for every # Command the character has, stacking up to # time(s)",
], ({mechanic,input},[nth,area,step,max,every,rate,per,cap])=>{
  const start=input('한 마리당 직전 고성능 광속 사용 횟수 (강화 후)',every-1);
  const sample=input('한 마리당 이번 구간 광속 시전 수 (0은 연속 시전)');
  mechanic('phantom-share',sample===0?100/every:100*Math.floor((start+sample)/every)/sample,'강화 시전 비율');
  mechanic('phantom-nth',every,'소환체별 고성능 광속 강화 주기','회');
  mechanic('phantom-rate',rate/per,'강화 시 통솔당 추가 대미지');
  mechanic('phantom-cap',cap*per,'강화 통솔 상한','');
  mechanic('phantom-area',area/step,'강화 시 통솔당 범위');
});

rule("Summon_Grim_Phantom_Spur_Magnificent", [
  "+# % additional Cast Speed for the Destructive Light Cannon cast by Minions summoned by @ when having at least # Command",
  "+# % additional damage for the Destructive Light Cannon cast by Minions summoned by @ when having at least # Command",
], ({mechanic,state},[speed,need,rate,threshold])=>{
  mechanic('phantom-speed-threshold',need,'시전 속도 증가에 필요한 통솔','');
  mechanic('phantom-threshold',threshold,'파멸의 페이저 강화에 필요한 통솔','');
  mechanic('phantom-more',rate,'조건 충족 시 파멸의 페이저 추가 대미지');
  mechanic('phantom-speed',speed*speedBasis(state,'파멸의 페이저 시전'),'시전 횟수에 적용할 추가 속도');
});

rule("Serpent_Beam_Inferno_Magnificent", [
  "+# % Spread Radius for Combo Starter # for each time @ casts a Combo Finisher recently. Stacks up to # time(s)",
  "+# % additional Hit Damage for Combo Finishers for each time @ casts a Combo Finisher recently. Stacks up to # time(s) (multiplies)",
], ({input,fact,mechanic},[radius,starter,max,rate,cap])=>{
  const n=input('최근 콤보 피니시 사용 중첩',cap);
  fact('시작기 '+starter+' 확산 반경',radius*Math.min(n,max));
  mechanic('finisher-hit-more',compound(rate,n),'마무리 추가 적중 대미지');
});

rule("Arrow_Einherjar_Arrowstorm_Magnificent", [
  "+# Base Projectile Quantity when the Sentries deployed by @ reach max buffs",
], ({mechanic},[gain])=>{mechanic('arrow-full',gain,'최대 중첩일 때 추가 화살','개');});

rule("Fire_Explosion", [
  "+# Affliction Per Second if @ has dealt damage recently",
], ({flag,fact},[rate])=>{
  fact('초당 심화',rate*flag('최근 이 스킬로 대미지를 줌'),'');
});

rule("Summon_Fire_Magus_Engulfing_Flames_Noble", [
  "Minions summoned by @ Reap # s of Damage Over Time on Critical Strikes for every # % their Critical Strike Damage",
], ({percent,fact,flag,block,mechanic},[seconds,step])=>{
  const critical=percent('소환체 크리티컬 대미지 (%)');
  const duration=seconds*Math.floor(critical/step);
  fact('크리티컬 적중 시 수확 시간',duration,'초');
  if(flag('크리티컬 적중 시 수확할 지속 대미지 존재')===1){
    if(critical<step)block('수확에 필요한 소환체 크리티컬 대미지를 확인하세요.',0);
    const rate=percent('지속 대미지 적용 중 수확한 횟수 (전체 마령 합계, 초당)',1000);
    if(rate===0)block('수확이 성공한 횟수를 입력하세요.',2);
    mechanic('fire-reap-duration',duration,'1회 수확 시간','초');
    mechanic('fire-reap-rate',rate,'초당 수확 성공','회');
    mechanic('fire-reap-critical',critical,'수확 기준 크리티컬 대미지');
  }
});

rule("Flame_Focus_Blast_Noble", [
  "When the Melting Strike generated by @ lands a Critical Strike, additionally increases the Damage Over Time dealt by # % of Critical Strike Damage",
], ({mechanic},[rate])=>{
  mechanic('melting-critical',rate,'크리티컬 시 지속 대미지에 반영할 크리티컬 대미지 비율');
});

rule("Resurgence", [
  "+# % Life Regain and Shield Regain while @ lasts",
], ({mechanic,flag},[rate])=>{
  mechanic('life-shield-regain',rate*flag('스킬 지속 중'),'HP·보호막 반환');
});

rule("Mass_Effect", [
  "+# % effect for @ for every +# Charge, up to +# %",
], ({input,mechanic},[rate,step,cap])=>{
  mechanic('empower-effect',Math.min(cap,rate*Math.floor(input('추가 충전 수 (보조 포함)')/step)),'스킬 효과');
});

rule("Howling_Gale_Eye_of_the_Gale_Noble", [
  "@'s Gale follows the character instead of tracking enemies. +# % additional Attack and Cast Speed and +# % Projectile Speed when your character is within this skill's Gale",
], ({flag,mechanic,fact},[speed,projectile])=>{
  const active=flag('돌풍 안에 있음');
  mechanic('in-gale-speed',speed*active,'추가 공격·시전 속도');
  fact('투사체 속도',projectile*active);
});

rule("Howling_Gale_Furious_Sweep_Noble", [
  "+# % additional Attack Frequency for this skill's Gale for each channeled stack instead of increasing the Skill Area of this skill's Gale",
], ({input,mechanic},[rate])=>{
  mechanic('gale-frequency',rate*input('채널링 중첩 수'),'돌풍 추가 공격 빈도');
});

rule("Whirlwind_Wind_Barrier_Magnificent", [
  "When @ is channeled, +# % chance to avoid damage for every channeled stack, up to # time(s)",
], ({mechanic,input},[rate,max])=>{
  mechanic('no-steep',1,'슬래시 중지','');
  mechanic('avoid-damage',rate*input('채널링 중첩 수',max),'대미지 회피 확률');
});

rule("Haunting_Abomination_Ravage_Magnificent", [
  "When @ deals Area Damage, if Spell Burst is at max stacks, you can consume Spell Burst . +# % additional Hit Damage for this Area Damage for each stack consumed",
], ({input,effect,percent},[rate])=>{
  const consumed=input('최대 충전에서 한 번에 소모한 매직 버스트 중첩 수');
  effect(rate*consumed*percent('전체 적중 중 충전을 소모한 비율 (%)',100)/100,hit);
});

rule("Shadow_Swamp_Still_Water_Noble",[
  "The Swamp Terra generated by @ follows you and is unable to move",
  "When casting @, instantly increases the Swamp Terra's movement damage boost to the max",
],({mechanic})=>mechanic('stationary-swamp',1,'이동 보너스 최대 적용',''));
rule("Moons_Dawn_Illumination_Noble",[
  "Lucky Damage also affects the Projectile Quantity of @'s forks",
  "+# % additional Max Damage for @",
],({mechanic},[value])=>mechanic('moon-max-damage',value,'추가 최대 대미지'));
rule("Chromatic_Shot_Lightchaser_Magnificent",[
  "+# % additional damage ratio granted by @'s main attribute",
  "Enhances the tracking ability of @. Affected by Projectile Speed",
],({mechanic},[value])=>mechanic('attribute-ratio',value,'주 속성 대미지 보너스 추가 비율'));
rule("Summon_Rock_Magus_Clustering_Sand_Magnificent",[
  "When a Minion summoned by @ casts an Empower Skill, knocks back all enemies in the area to the caster",
],()=>{}); // Moving the enemy is not an additional strike.
rule("Bombard_Cannon_Magnificent",[
  "@ only attacks once and has a # s cooldown",
  "@'s Projectile and Explosion Area are larger and have a longer casting distance",
  "@ can now be triggered",
  "The landing points of @'s Projectiles are more focused after splitting",
],({mechanic},[cooldown])=>mechanic('single-shell',cooldown,'단발 쿨타임','초'));

// Known remaining SS14 clauses stay blocked. This only explains a failure,
// and is never consulted to approve a calculation.
rule("Split_Firebolt_Split_Magnificent",[
  "+# to the Quantity of forked small fireballs for @",
],({mechanic},[n])=>mechanic('forked-fireballs',n,'추가 소형 화염구','개'));
rule("Blazing_Meteor_Aftershock_Noble",[
  "Ash can be detonated # additional time(s)",
],({mechanic},[n])=>mechanic('ash-extra',n,'잔재당 추가 폭발 상한','회'));
rule("Rain_of_Arrows_Payback_Noble",[
  "@'s Projectiles will return to the sky after landing",
],({flag,block})=>{
  if(flag('돌아오는 화살도 대상에 적중'))block('귀환 화살과 착지 적중의 중복 감쇠 미지원');
});
rule("Summon_Erosion_Magus_Plague_Source_Magnificent",[
  "Origin of Spirit Magus provided by @ gains an additional effect: +# % additional Erosion Damage",
],({mechanic},[rate])=>mechanic('erosion-origin',rate,'근원 적용 중 캐릭터 추가 부식 대미지'));
rule("Summon_Erosion_Magus_Malady_Noble",[
  "While the Empower Skill of Minions summoned by @ lasts, the interval of automatically triggered skills is affected by their Cast Speed",
  "-# % additional Cast Speed for the Enhanced Skill of Minions summoned by @",
],({mechanic,state},[loss])=>{
  const before=speedBasis(state,'시든 풀무리 직접 시전');
  mechanic('erosion-speed',-loss,'강화 스킬 추가 시전 속도');
  mechanic('enhanced-direct-speed',-loss*before,'직접 시전 횟수에 적용할 추가 속도');
});

rule("Thunder_Slash_Keen_Edge_Magnificent",[
  "-# to the number of Multistrikes required for @'s Steep Strike attempts",
  "+# % additional Attack Speed when @ launches Multistrikes",
], ({mechanic},[reduction,speed])=>{
  mechanic('slash-reduction',reduction,'슬래시 시도에 필요한 연속 공격 횟수 감소','회');
  mechanic('slash-speed',speed,'연속 공격 중 추가 공격 속도');
});
rule("Corrosive_Throw_Blitz_Strike_Noble",[
  "Every # s, the next time @ is cast, Blinks forward by up to # m or to the highest rarity enemy within # m, then gains a buff that lasts for # s",
], ({mechanic,flag,input,record,block},[cooldown,distance,radius,duration])=>{
  if(!record.detail.includes("While the buff is active, the supported skill has Shotgun Effect"))
    return block('점멸 공격의 산탄 효과 근거 미확인');
  mechanic('throw-blink',flag('점멸 후 '+duration+'초 동안 버프 적용 중'),'점멸 버프','');
  mechanic('throw-contacts',input('한 번 투척할 때 대상에 닿는 투사체 수',100),'실제 적중 투사체','개');
});
rule("Homing_Frost_Bolt_Deep_Chill_Noble",[
  "+# Critical Strike Rating against Frozen enemies for @",
  "There is a # % chance for @ to release a nova of secondary Icy Blades centered around the target that always Penetrate upon defeating Frost-Sealed enemies or hitting Frost-Sealed Elites",
  "Secondary Icy Blades cannot return or be Recalled",
  "@ deals +# % additional damage to Frozen enemies",
], ({effect,flag,state,mechanic,percent,input,block,fact},[rating,chance,rate])=>{
  const frozen=flag('현재 동결된 적');
  const nova=state('냉동 상태의 적 처치 또는 냉동 상태의 강적 적중',['조건 미충족','발생했지만 후속 공격 미적중','후속 공격이 대상에 적중']);
  effect(rating*frozen,crit,'add','flat');
  effect(rate*frozen);
  fact('조건 충족 시 후속 공격 발생 확률',chance);
  if(nova===2){
    const triggers=percent('대상에 적중한 추가 고드름 발동 횟수 (초당 실측)',1000);
    const count=input('발동 한 번에 대상에 닿은 추가 고드름 수',100);
    const shared=flag('첫 추가 고드름도 본타와 같은 산탄 묶음에 포함');
    if(!triggers||!count)block('추가 고드름이 적중했다면 발동 횟수와 적중 수를 입력하세요.',!triggers?2:3);
    mechanic('nova-rate',triggers,'추가 고드름 발동','회/초');
    mechanic('nova-contacts',count,'발동당 추가 고드름','회');
    mechanic('nova-shared',shared,'본타와 산탄 묶음 공유','');
  }
});

rule("Marked_Rain_of_Arrows_Hyper_Blast_Noble",[
  "While a Fixate Skill is active, Critical Strikes landed by @ will trigger the Marks after # s",
], ({record,percent,mechanic,state,block},[seconds])=>{
  const text=record.detail.match(/True Damage equal to ([\d.]+) % of the supported skill's Hit Damage dealt within ([\d.]+) s/u);
  const mode=state('포커스 중 크리티컬 표식 폭파',['해당 없음','1초씩 겹치지 않는 구간','구간 중복']);
  const share=percent('전체 적중 대미지 중 폭파 직전 1초 구간에 들어간 비율 (%)',100);
  if(!text||+text[2]!==seconds)block('표식 폭파의 기준 시간과 배율 미확인');
  else if(mode===2){
    // The one-second damage collector does not expose a refresh rule.
    // Require actual settlements, not a guess based on critical chance.
    const repeat=state('겹친 구간의 같은 적중이 실제로 정산된 방식',['한 번만 정산','여러 번 정산','확인하지 못함']);
    if(repeat===2)return block(UNVERIFIED_SUPPORT+'표식 폭파 구간의 중복 정산 횟수 미확인',2);
    if(!(share>0))return block('폭파 직전 적중 대미지 비율을 입력하세요.',1);
    if(repeat===0)mechanic('rain-true',share*Number(text[1])/100,'적중 대미지 대비 표식 폭파 트루 대미지');
    if(repeat===1){
      const overlap=percent('전체 적중 대미지 중 실제 중복 정산된 부분 (%)',share);
      const times=percent('중복 부분의 평균 정산 횟수 (첫 정산 포함)',1000);
      if(!(overlap>0&&times>1))block('중복 정산된 비율과 1회를 넘는 정산 횟수를 입력하세요.',!overlap?3:4);
      mechanic('rain-true',(share+overlap*(times-1))*Number(text[1])/100,'중복 정산 포함 표식 폭파 트루 대미지');
    }
  }
  else if(mode===0&&share>0)block('표식 폭파가 없으면 폭파 직전 적중 대미지 비율을 0%로 입력하세요.',1);
  else mechanic('rain-true',share*Number(text[1])/100,'적중 대미지 대비 표식 폭파 트루 대미지');
});
rule("Marked_Rain_of_Arrows_Rainfall_Noble",[
  "@ becomes a Channeled Skill and no longer launches Marked Arrows.",
  "When @ is at max channeled stacks, it loses all channeled stacks, marking you and enemies within # m (affected by Skill Area), and casting Marked Rain of Arrows centered around you. Max Channeled Stacks: #",
  "Marked Rain of Arrows' explosion deals a small amount of Attack Fire Damage to you. Each skill can only hit once",
  "@'s Attack Speed is fixed at #",
  "# % of the bonus and additional bonus to @'s Attack Speed is also applied to additional Hit Damage",
  "-# % Movement Speed while channeling @",
], ({mechanic,percent},[range,max,speed,ratio,loss])=>{
  mechanic('rain-channel',speed/max,'최대 중첩 도달 횟수 (초당)','회');
  mechanic('rain-speed',percent('고정 전 공격 속도 보너스 합계 (추가 배율 포함, %)',10000)*ratio/100,'공격 속도에서 전환한 추가 적중 대미지');
});
rule("Marked_Rain_of_Arrows_Chain_Reaction_Magnificent",[
  "While a Fixate Skill is active, fires an additional Marked Arrow at Marked enemies when casting @, up to # Arrow(s)",
], ({input,mechanic,state,block},[max])=>{
  const extra=input('포커스 중 이 대상에 닿는 추가 표식 화살 수',max);
  const mode=state('추가 표식 화살을 발사할 때',['이 대상에는 추가 적중 없음','원래 화살은 다른 적에게 적중','두 화살비가 겹치지 않고 차례로 적중','동시에 적중']);
  if(extra&&mode===0||mode>0&&extra===0)block('추가 표식 화살 수와 적중 조건을 함께 확인하세요.',extra?1:0);
  else if(extra>1||extra&&mode===3){
    // 2600071 is a target ceiling. Two marked enemies are not proof of two
    // hits on this target. Only use hits observed on this enemy.
    const first=input('이 대상의 폭발 화살 중 산탄 감쇠 전 첫 적중 수 (실측)',extra+(mode===1?0:1));
    if(!(first>0))block('폭발 화살의 첫 적중 수를 확인하세요.',2);
    else mechanic('rain-first',first,'폭발 화살 중 첫 적중','회');
  }
  mechanic('rain-extra',extra,'추가 표식 화살 적중','개');
  mechanic('rain-original',mode===1?0:1,'원래 표식 화살 적중','개');
});

rule("Crescent_Slash_Vile_Magnificent",[
  "Immediately settles the Deterioration Damage on enemies after the Combo Finisher of @ deals damage",
], ({mechanic,percent,flag,block})=>{
  mechanic('deterioration-count',percent('이 스킬의 적중당 평균 악화 부여 수',99),'즉시 정산할 평균 악화','회');
  if(flag('다른 출처의 미정산 악화도 남아 있음')===1){
    const count=percent('피니시 직전 남은 다른 출처의 평균 악화 중첩 (이미 정산한 중첩 제외)',99);
    const base=percent('해당 중첩을 부여한 적중의 평균 부식 대미지 (중첩당)');
    const modified=flag('다른 출처에 별도 악화 대미지 보정이 있음');
    if(modified===1)return block(UNVERIFIED_SUPPORT+'다른 출처의 별도 악화 보정은 해당 스킬에서 확인해야 합니다.',4);
    if(!(count>0&&base>0))block('다른 출처의 미정산 중첩과 부식 적중 대미지를 입력하세요.',!count?2:3);
    mechanic('other-deterioration-count',count,'외부 미정산 악화','중첩');
    mechanic('other-deterioration-base',base,'외부 중첩당 부식 적중 대미지','');
  }
});
rule("Wilt_Spike_Mirage_Noble",[
  "Triggers @ every #s. Skills triggered by this effect can only generate Shadows that attack enemies. The number of Shadows generated is equal to the Shadow Quantity of this skill.",
  "The Attack Speed and additional Attack Speed of @ is also applied to the reduction of this effect's Interval",
], ({mechanic,percent,input},[interval])=>{
  const speed=percent('공격 속도 보정 합계 (추가 배율 포함, %)',10000);
  mechanic('wilt-shadow-rate',(1+speed/100)/interval,'초당 환영 발동','회');
  mechanic('wilt-extra-shadows',input('발동당 대상에 닿은 환영 수',100),'발동당 환영 적중 수','회');
});
rule("Wilt_Spike_Languish_Magnificent",[
  "Changes the buff effect of @ to: +# % additional Deterioration Damage",
], ({mechanic},[rate])=>mechanic('wilt-replace',rate,'버프당 추가 악화 대미지'));

rule("Shadow_Shot_Eradicate_Magnificent",[
  "@ becomes an Empower Skill",
  "@ inflicts a debuff on hit for # s",
  "+# s to the cooldown of @",
  "+# % additional Empower Effect for @",
], ({record,mechanic,flag,block},[duration,cooldown,empower])=>{
  const bonus=record.detail.match(/\+([\d.]+) % additional Erosion Hit Damage taken while the debuff is active/u);
  if(!bonus)return block('디버프의 부식 적중 대미지 배율 미확인');
  mechanic('shadow-cooldown',cooldown,'쿨타임 증가','초');
  mechanic('shadow-debuff',flag('이전 적중의 디버프 유지 중 ('+duration+'초)')*Number(bonus[1])*(1+empower/100),'대상이 받는 추가 부식 적중 대미지');
});

rule("Icebound_Beam_Ring_Blade_Noble",[
  "At max channeled stacks, @ fires a circular Icy Blade projectile at the location where the skill's Beam hits an enemy; this blade always Penetrates",
  "When @'s Beam hits a Frozen enemy, # projectile is fired immediately with a #s cooldown per enemy",
], ({mechanic,input,percent,flag,record,block},[quantity,cooldown])=>{
  if(!record.detail.includes('Projectile Quantity of the supported skill +1'))return block('고드름 추가 수량 미확인');
  mechanic('ring-blade',input('최대 중첩마다 대상에 닿은 고드름 수 (기본 2개와 보조 1개)',3),'최대 중첩 적중 수','개');
  const n=percent('동결된 적에게 별도 발사한 고드름 적중 횟수 (초당)',quantity/cooldown);
  mechanic('ring-frozen',n,'동결 시 추가 적중','회/초');
  if(flag('동결로 추가한 고드름이 최대 중첩 투사체와 같은 산탄 묶음에 적중')===1){
    if(!(n>0))return block('동시 적중을 선택하려면 동결 시 추가 적중 횟수를 입력하세요.',1);
    const shared=percent('동결 시 추가 적중 중 같은 산탄 묶음에 닿은 횟수 (초당)',n);
    if(!(shared>0))block('동시 적중한 고드름 횟수를 추가 적중 횟수 안에서 입력하세요.',3);
    mechanic('ring-shared',shared,'같은 묶음의 후속 적중','회/초');
  }
});
rule("Sparkle_Magnetic_Field_Magnificent",[
  "@'s Projectiles release # Chain Lightning every # s, hitting the farthest enemy within # m and knocking them back by a certain distance toward the Projectile. The area range is affected by Skill Area",
  "-# % base damage coefficient for subsequent Projectiles of Shotgun Effect for @",
], ({mechanic,input,flag,record,block},[amount,interval,distance,loss])=>{
  const pool=record.detail.match(/Chain Lightning deals (\d+)-(\d+) Spell Lightning Damage/u);
  if(!pool)return block('추가 번개 사슬의 기본 대미지 미확인');
  mechanic('spark-chain-base',(+pool[1]+ +pool[2])/2,'번개 사슬의 평균 기본 대미지','');
  mechanic('spark-chain-rate',amount/interval,'초당 번개 사슬','회');
  mechanic('spark-chain',input('첫 투사체에서 '+distance+'m 안의 대상에 닿는 번개 사슬 수',100),'번개 사슬 적중 수','회');
  if(flag('후속 투사체도 같은 대상에 적중')===1){
    const extra=input('시전당 같은 대상에 적중한 후속 투사체 수',100);
    if(!(extra>0))block('같은 대상에 적중한 후속 투사체 수를 입력하세요.',2);
    mechanic('spark-follow',extra,'후속 투사체 수','개');
    mechanic('spark-loss',loss,'후속 투사체의 기본 계수 감소','%p');
    if(extra>0)mechanic('spark-extra-chain',input('후속 투사체에서 따로 적중한 번개 사슬 수 (합계)',100*extra),'추가 번개 사슬 적중','회');
  }
});

rule("Flame_Focus_Flint_Magnificent",[
  "No longer consumes Focus Pts or triggers @ upon defeating an enemy",
  "@ no longer causes explosions, but will cast Melting Strike on enemies instead",
  "When @'s Focus Pts reach # , other skills consume # Focus Pts on hit and trigger @",
  "Damage Over Time statuses inflicted by @ can't spread (excludes Ailments)",
], ({mechanic},[required,cost])=>{
  mechanic('melting-full',required,'발동에 필요한 주입 수치','');
  mechanic('melting-cost',cost,'다른 스킬 적중 시 소모량','');
});

const pending = new Map([
  ['Terrain_of_Malice','저주 영역 안에서의 지속 적용 시간 계산 미지원'],
  ['Haunt','추가 그림자의 대상별 적중 횟수 미지원'],
  ['Path_of_Flames_Heat_Wave_Noble','적 등급별 이동 속도와 시간에 따른 감소량 미지원'],
]);
for(const key of [

  "Frigid_Transmission_Thin_Ice_Noble",
  "Split_Shot_Diversion_Magnificent",
]) pending.set(key,"위치·이동에 따른 효과 적용 시점 미지원");
rule("Frost_Core_Chase_Magnificent", [
  "Projectiles fired by Sentries deployed by @ will prioritize tracking the same target, only searching for a new target after the existing target is defeated",
], ({mechanic})=>mechanic('core-tracking',1,'우선 추적 대상','명'));
for(const key of [
  "Split_Shot_Volley_Magnificent",

  "Charged_Pummel_Connected_Magnificent",
  "Gale_Slash_Soaring_Noble",
  "Focused_Slash_Behead_Noble",
  "Bombard_Guided_Magnificent",

  "Whirlwind_Endless_Wind_Magnificent",
  "Whirlwind_Whirling_Blade_Noble",
]) pending.set(key,"스킬 형태와 공격 범위 변경 후 적중 계산 미지원");
for(const key of [

]) pending.set(key,"소환체·보초병별 발동 순서와 대상 계산 미지원");
for(const key of [

  "Lightning_Beam_Salvo_Noble",

  "Thunderbolt_Overload_Retribution_Magnificent",
  "Ice_Shot_Batter_Noble",
  "Hammer_of_Ash_Blast_Quake_Noble",
  "Frost_Impact_Ice_Cluster_Magnificent",
]) pending.set(key,"투사체 수와 실제 대상 적중 수의 관계 미지원");

for(const key of [
  "Serpent_Beam_Twin_Blaze_Noble",

]) pending.set(key,"연속 공격·콤보의 단계별 발동 순서 미지원");
for(const key of [
  "Crescent_Slash_Vile_Magnificent",
  "Wilt_Spike_Languish_Magnificent",
]) pending.set(key,"지속 대미지와 상태 이상의 부여 순서 미지원");
for(const key of [

  "Savage_Charge_Raid_Noble",
  "Wilt_Spike_Mirage_Noble",


]) pending.set(key,"추가 발동의 재발동 제한과 대상 계산 미지원");
for(const key of [
  "Frost_Impact_Chilling_Surge_Noble",
]) pending.set(key,"공격 주기와 후속 타격 수의 관계 미지원");
export const pendingSupportReason = key => pending.get(key);

// A scoped coefficient is useful even when shot count, timing, conversion
// or targeting cannot be evaluated. Never emit executable effects here.
const isolatedLines = [
  [/^([+-]?[\d.]+) % additional Max Damage for @$/u,'추가 최대 대미지'],
  [/^([+-]?[\d.]+) % additional Hit Damage for @$/u,'추가 적중 대미지'],
  [/^([+-]?[\d.]+) % additional Projectile Speed for @$/u,'추가 투사체 속도'],
  [/^([+-]?[\d.]+) % additional Cast Speed for @$/u,'추가 시전 속도'],
  [/^([+-]?[\d.]+) % additional Skill Area for @$/u,'추가 스킬 범위'],
  [/^([+-]?[\d.]+) % additional Empower Effect for @$/u,'추가 자극 효과'],
  [/^([+-]?[\d.]+) % additional Attack Speed when @ launches Multistrikes$/u,'연속 공격 시 추가 공격 속도'],
  [/^([+-]?[\d.]+) % additional damage while the Empower Skill of Minions summoned by @ lasts$/u,'소환체 자극 스킬 지속 중 추가 대미지'],
  [/^([+-]?[\d.]+) % additional Sealed Mana Compensation for @$/u,'추가 MP 봉인 보상'],
  [/^([+-]?[\d.]+) % Sealed Mana Compensation for @$/u,'MP 봉인 보상'],
  [/^@ deals ([+-]?[\d.]+) % additional damage to Frozen enemies$/u,'동결 대상 추가 대미지'],
  [/^Projectile Quantity of @ ([+-]?\d+)$/u,'투사체 수량 변화','개'],
  [/^([+-]?\d+) Shadow Quantity for @$/u,'그림자 수량 변화','개'],
  [/^([+-]?\d+) Jump\(s\) for @$/u,'추가 바운스','회'],
  [/^Changes the buff effect of @ to: ([+-]?[\d.]+) % additional Deterioration Damage$/u,'변경된 버프의 추가 몰락 대미지'],
  [/^Origin of Spirit Magus provided by @ gains an additional effect: ([+-]?[\d.]+) % additional Erosion Damage$/u,'마령의 근원 추가 부식 대미지'],
  [/^Refreshes @'s Cooldown upon inflicting Frost-Seal in any situation\. Interval: ([\d.]+) s$/u,'쿨타임 초기화 간격','초'],
  [/^Gains up to ([\d.]+) % Movement Speed based on the enemy's rarity when passing by an enemy while channeling @\. This effect falls off to 0 within [\d.]+s$/u,'이동 속도 보너스 상한'],
];
export function isolatedSupportFacts(record,level,detail,unrolled){
  const facts=[];
  const add=(sourceText,label,value,unit='%')=>{
    if(Number.isFinite(value))facts.push({sourceText:sourceText.replaceAll('@','the supported skill'),label,value,unit});
  };
  const lines=parts([detail]);
  const original=parts([record.detail]), before=parts([unrolled]);
  for(const [scope,label] of [['@','스킬'],['Minions summoned by @','소환체']]){
    const suffix=' % additional damage for '+scope;
    const fixed='+20'+suffix;
    const bonuses=lines.filter(s=>s.endsWith(suffix)&&/^[+-]?\d+(?:\.\d+)?$/u.test(s.slice(0,-suffix.length)));
    // A rolled 20 and an independently stated level-five 20 are distinct.
    if(level===5&&original.includes(fixed)&&!before.includes(fixed))bonuses.push(fixed);
    if(bonuses.length){
      const multiplier=bonuses.reduce((m,line)=>m*(1+Number(line.slice(0,-suffix.length))/100),1);
      add(bonuses.join('\n'),label+' 대미지 배율 (추가 동작 제외)',multiplier,'배');
    }
  }
  for(const line of lines)for(const [re,label,unit] of isolatedLines){
    const match=line.match(re);
    if(match)add(line,label,Number(match[1]),unit);
  }
  return facts;
}

// Show independently bound tier modifiers, never a synthetic activation rate.
export function activationFacts(detail) {
  const facts=[];
  for(const sourceText of new Set(detail.split('\n'))) {
    const add=(label,value,unit='%')=>{
      if(Number.isFinite(Number(value)))facts.push({sourceText,label,value:Number(value),unit});
    };
    // Several T0 texts omit an entire interval or penalty line. Never
    // borrow it from an adjacent tier, even when other lines are shared.
    const distance=sourceText.match(/^Triggers the supported skill on the closest enemy within ([\d.]+)m every ([\d.]+) s\.$/u);
    if(distance){add('대상 거리 상한',distance[1],'m');add('발동 간격',distance[2],'초');}
    const count=sourceText.match(/^([+-]?\d+) Sentries that can be deployed at a time by the supported skill$/u);
    if(count)add('동시 배치 수량 변화',count[1],'기');
    const slow=sourceText.match(/^(-[\d.]+) % Movement Speed$/u);
    if(slow)add('이동 속도',slow[1]);
    const range=sourceText.match(/^Always attempts to trigger the supported skill when there is (?:an Elite|a boss) within ([\d.]+) m\. Interval: ([\d.]+) ?s$/u);
    if(range){add('대상 확인 거리',range[1],'m');add('시도 간격',range[2],'초');}
    const shield=sourceText.match(/^Always attempts to trigger the supported skill when Energy Shield is lower than ([\d.]+) % \. Interval: ([\d.]+) ?s$/u);
    if(shield){add('보호막 기준 (미만)',shield[1]);add('시도 간격',shield[2],'초');}
    const hp=sourceText.match(/^Always attempts to trigger the Supported Skill when HP is lower than ([\d.]+) % \. Disabled while any Restoration Skill is active$/u);
    if(hp)add('HP 기준 (미만)',hp[1]);
    const interval=sourceText.match(/^(?:Triggers the supported skill (?:upon (?:stopping moving|starting to move|gaining Demolisher Charge |reaching the max Multistrike Count )|when activating Spell Burst )|Always attempts to trigger the supported skill)\. Interval: ([\d.]+) ?s$/u);
    if(interval)add('원문 간격',interval[1],'초');
    const prepare=sourceText.match(/^Prepares the supported skill every ([\d.]+) s$/u);
    if(prepare)add('준비 간격',prepare[1],'초');
    const autoCast=sourceText.match(/^Auto-used supported skills ([+-]?[\d.]+) % additional damage$/u);
    if(autoCast&&Number.isFinite(Number(autoCast[1])))
      facts.push({sourceText,value:Number(autoCast[1]),unit:'%',label:'자동 사용 시 추가 대미지'});
    const match=sourceText.match(/^The supported skill ([+-]?[\d.]+) % additional Cooldown Recovery Speed$/u)
      ??sourceText.match(/^([+-]?[\d.]+) % additional Duration for the supported skill$/u);
    if(match&&Number.isFinite(Number(match[1])))facts.push({sourceText,value:Number(match[1]),unit:'%',
      label:sourceText.includes('Duration')?'추가 지속 시간':'추가 쿨타임 회복 속도'});
  }
  return facts;
}

// Activation media expose only the measured inputs and independently known
// figures of a single event. Only validated host flows can consume them.
rule('Activation_Medium_Lock_On',[
  'Locks On enemies within # m when you use @',
],({fact},[distance])=>fact('고정 거리',distance,'m'));

rule('Activation_Medium_Burst_Activation',[
  '±# % additional Hit Damage for @s cast by Spell Burst',
  "When Spell Burst is fully charged, triggers @ on the nearest enemy within #m and attempts to trigger @'s Spell Burst",
  '-# % Movement Speed for # s when @ activates Spell Burst',
],({fact},[bonus,distance,slow,duration])=>{
  fact('매직 버스트 적중 대미지',bonus);
  fact('대상 거리 상한',distance,'m');
  fact('활성화 후 이동 속도',-slow);
  fact('이동 속도 감소 시간',duration,'초');
});

rule('Activation_Medium_Sentry',[
  '+# % additional damage for @',
  'Always attempts to trigger @ if no Sentries are within # m. Interval: # s',
],({fact},[bonus,distance,interval])=>{
  fact('추가 대미지',bonus);
  fact('보초병 확인 거리',distance,'m');
  fact('시도 간격',interval,'초');
});

rule('Activation_Medium_Tangle',[
  '+# % additional damage for @',
  'When the number of Tangles within # m is below the upper limit, triggers @, creating it in the form of a Tangle . Interval: # s',
  'Creates # additional Tangle',
  '+# % Tangle Attach Range',
],({fact},[bonus,distance,interval,count,range])=>{
  fact('추가 대미지',bonus);
  fact('부착 확인 거리',distance,'m');
  fact('발동 간격',interval,'초');
  fact('추가 부착 수',count,'개');
  fact('부착 거리',range);
});

rule('Activation_Medium_Minion',[
  '+# % additional damage for Minions summoned by @',
],({fact},[rate])=>fact('소환체 추가 대미지',rate));

const manualCast='-# % additional damage for manually used Supported Skill';
rule('Activation_Medium_Rhythm',[
  'The next skill triggered by @ +# % additional damage for every #m of movement made during the trigger interval, up to +# %.',
  manualCast,
],(api,[bonus,step,cap,manual])=>{
  api.fact('직접 사용 시 추가 대미지',-manual);
  const moved=api.input('발동 간격 동안 이동한 거리 (m 단위)');
  api.fact('다음 발동 대미지 보너스',Math.min(cap,Math.floor(moved/step)*bonus));
});

rule('Activation_Medium_Root_Attack',[
  'Automatically attempts to use a supported Attack Skill on the closest enemy when stopping moving. Interval: # s',
  'Every #m moved adds +# % damage to the next auto used supported skill, up to +# % . During Multistrike, the bonus persists until the multistrike ends',
],({fact,input},[interval,step,rate,cap])=>{
  fact('시도 간격',interval,'초');
  const moved=input('정지 전 이동한 거리 (m 단위)');
  fact('다음 자동 사용 대미지 보너스',Math.min(cap,Math.floor(moved/step)*rate));
});

rule('Activation_Medium_Still_Attack',[
  '@ is supported by Lv. # Willpower',
  'Automatically use the Supported Attack Skill to continuously attack the nearest enemy within #m while standing still',
],({fact},[level,distance])=>{
  fact('의지력 레벨',level,'');
  fact('대상 거리 상한',distance,'m');
});

rule('Activation_Medium_Instruction',[
  'During the trigger interval, each Instruction adds +# % damage to the next skill triggered by @, up to +# % additional damage',
  manualCast,
],(api,[rate,cap,manual])=>{
  api.fact('직접 사용 시 추가 대미지',-manual);
  api.fact('다음 발동 대미지 보너스',Math.min(cap,rate*api.input('발동 간격 동안 받은 지령 수')));
});

rule('Activation_Medium_Wind_Rhythm',[
  'Always attempts to trigger @ on the closest enemy within #m. Cooldown: # s',
  '# % of the bonuses and additional bonuses for Cast Speed is also applied to the Cooldown Recovery Speed of this Support Skill and @',
  manualCast,
],({fact},[distance,cooldown,rate,manual])=>{
  fact('대상 거리 상한',distance,'m');
  fact('기본 쿨타임',cooldown,'초');
  fact('시전 속도 보너스 반영 비율',rate);
  fact('직접 사용 시 추가 대미지',-manual);
});

rule('Activation_Medium_Channel',[
  'When channeling @, sends # Instruction for every # stack(s) channeled',
],({fact,input},[count,step])=>{
  fact('지령 발송에 필요한 중첩',step,'회');
  fact('지령 발송 수',count*Math.floor(input('이번 채널링에서 쌓은 중첩 수')/step),'회');
});

rule('Activation_Medium_Track',[
  'Triggers @ once on up to # Locked-On enemy(ies) within # m every # s',
],({fact},[limit,distance,interval])=>{
  fact('고정 대상 상한',limit,'명');
  fact('대상 거리 상한',distance,'m');
  fact('발동 간격',interval,'초');
});

rule('Activation_Medium_Critical_Strike',[
  'When @ lands a Critical Strike, sends # Instruction(s) . Interval: # s.',
],({fact},[count,interval])=>{
  fact('크리티컬 시 지령 수',count,'회');
  fact('지령 발송 간격',interval,'초');
});

rule("Corrosive_Shot_Burst_of_Agony_Noble", [
  "When @'s Terra inflicts damage, it inflicts # Affliction to enemies. Bonuses and additional bonuses to Attack Speed affect the Affliction inflicted each time. Interval for each enemy: # s",
], ({mechanic,input,percent},[affliction,interval])=>{
  const n=input('현재 남아 있는 '+interval+'초 간격 심화 부여 횟수 (적 심화 입력에서 제외)',100);
  const speed=percent('공격 속도 보너스 합계 (추가 배율 포함, %)',10000);
  mechanic('corrosion-affliction',n*affliction*(1+speed/100),'침식 지면이 추가한 심화','');
});

rule("Blizzard_Freezing_Point_Magnificent", [
  "@ becomes an Empower Skill and no longer has a casting action",
  "Debuffs inflicted when @ hits are now affected by Empower Effect",
  "The cooldown of @ becomes # s, and the duration of inflicted debuffs becomes # s",
  "@'s Barrage wave bonus is fixed at #",
  "+# % additional Empower Effect for @",
], ({mechanic},[cooldown,duration,waves,rate])=>{
  mechanic('blizzard-cooldown',cooldown,'변경된 쿨타임','초');
  mechanic('blizzard-time',duration,'디버프 지속 시간','초');
  mechanic('blizzard-empower',rate,'자극 효과 증가');
});

rule("Hounds_Fangs_Bone_Piercer_Magnificent", [
  "Inflicts # stack of Impale when @ hits an enemy",
], ({fact,input,mechanic},[stacks])=>{
  fact('적중당 중첩 수',stacks,'회');
  // https://tlidb.com/en/Impale — use the state before this hit.
  mechanic('fang-impale',input('이번 적중 직전 대상의 중첩 수',5),'기존 중첩','중첩');
});

rule("Summon_Frost_Magus_Ice_Crusher_Magnificent", [
  "The Enhanced Skill of Minions summoned by @ will generate # additional explosion(s)",
  "+# % base radius for each explosion",
], ({fact,input,mechanic},[n,radius])=>{
  mechanic('frost-explosions',input('강화 스킬의 추가 폭발 중 대상에 닿은 수',n),'적중한 추가 폭발','회');
  fact('강화 스킬 추가 폭발',n,'회');
  fact('폭발당 기본 반경 증가',radius);
});

rule("Carpet_Bombardment", [
  "@ +# % damage increase per wave",
  "-# % Wave Interval for @",
], ({mechanic,input,fact,build,rowIndex,percent},[rate,interval])=>{
  mechanic('carpet-rate',rate,'웨이브당 대미지 증가');
  if(build?.skills?.active?.[rowIndex]?.skillId==='skills-tlidb-com-cn-inexhaustible-barrage')
    mechanic('carpet-average',percent('대상에 닿은 탄막 1회당 평균 웨이브 증가 횟수',6),'평균 증가 횟수','회');
  else mechanic('carpet-first',input('첫 적중에 적용된 웨이브 증가 횟수',100),'첫 적중 증가 횟수','회');
  mechanic('carpet-spacing',1-interval/100,'웨이브 간격 배율','배');
  fact('웨이브 간격',-interval);
});

rule("Lightning_Beam_Reverberation_Noble", [
  "Thunderbolts generated after @'s initial thunderbolts vanish do not count toward the Base Max Thunderbolt Quantity. This effect can only generate up to # thunderbolts, and additionally -#% to their Duration",
], ({fact},[cap,loss])=>{
  fact('후속 생성 상한',cap,'개');
  fact('후속 개체 추가 지속 시간',-loss);
});

rule("All_In", [
  "# % additional Evasion. It drops to # gradually within #s.",
], ({fact,state,percent,block,mechanic},[start,end,seconds])=>{
  const mode=state('회피 버프 상태',['종료','시전 직후','감쇠 중']);
  if(mode===2){
    const known=state('현재 회피 보너스',['수치 확인','확인하지 못함']);
    if(known===1)block(UNVERIFIED_SUPPORT+'회피의 시간별 감쇠 곡선 미확인');
    if(known===0)mechanic('all-in-evasion',percent('남은 추가 회피 (%)',start),'회피 증가');
  }else if(mode===0||mode===1)mechanic('all-in-evasion',mode===1?start:end,'회피 증가');
  fact('감쇠 시간',seconds,'초');
});

rule("Whirlwind_Blade_Swift_Slash_Magnificent", [
  "# s Damage Interval for @'s Projectiles",
  "Bonuses and additional bonuses to Cast Speed are also applied to the Damage Interval of @'s Projectiles",
], ({fact},[interval])=>{
  fact('기본 대미지 간격',interval,'초');
});

rule("Thunder_Slash_Flurry_Noble", [
  "Multistrikes of @ are always deemed to have the Max Multistrike Count, but the Max Multistrike Count for @ is #",
], ({mechanic},[limit])=>{
  mechanic('slash-max',limit,'연속 공격 중 판정하는 카운팅','회');
});

rule("Thunder_Core_Lone_Vanguard_Magnificent", [
  "@ can only deploy # Sentry(ies)",
], ({mechanic},[limit])=>{
  mechanic('core-limit',limit,'보초병 배치 상한','기');
});

rule("Shackles_of_Malice_Vendetta_Magnificent", [
  "@'s explosions no longer remove Curse and @ has the Shotgun Effect with a coefficient of #%",
], ({mechanic},[rate])=>{
  mechanic('curse-falloff',rate,'샷건 계수');
});

rule("Burning_Shot_Through_Fire_Noble", [
  "@ now has a # s cooldown",
  "@ no longer causes explosions on hit",
  "@'s Projectiles leave behind them a trail of fire that Ignites enemies in the trail once every # s",
  "Projectiles from @ always Penetrate",
], ({mechanic},[cooldown,interval])=>{
  mechanic('burn-no-explosion',cooldown,'변경된 쿨타임','초');
  mechanic('burn-trail',interval,'화염 경로 점화 간격','초');
});

rule("Sparkle_Strobe_Noble", [
  "-# s Damage Interval for @'s Projectiles",
  "-# s Chain Lightning Release Interval for @'s Projectiles",
], ({fact,mechanic},[damage,release])=>{
  mechanic('spark-interval',damage,'투사체 적중 간격 단축','초');
  fact('번개 사슬 발사 간격 변화',-release,'초');
});

rule("Electrifying_Shot_Close-Range_Magnificent", [
  "@ has Shotgun Effect . The Shotgun Effect falloff coefficient is #%, but it has a shorter range",
], ({mechanic},[rate])=>{
  mechanic('shot-falloff',rate,'샷건 감쇠 계수');
});

rule("Corrosive_Throw_Augmentation_Magnificent", [
  "+# initial Multistrike Count for @",
  "+# buff stack upper limit for @",
], ({mechanic},[n,cap])=>{
  mechanic('throw-start',n,'초기 연속 공격 카운팅 증가','회');
  mechanic('throw-cap',cap,'버프 중첩 상한 증가','회');
});

rule("Rain_of_Arrows_Tracking_Noble", [
  "@'s Projectiles are guaranteed to aim at enemies",
  "-# % base damage coefficient for subsequent effects of Shotgun Effect for @",
], ({mechanic},[amount])=>{
  mechanic('rain-tracking',-amount,'후속 샷건 기본 계수 변화');
});

rule("Groundshaker_Frequent_Quake_Magnificent", [
  "When @ consumes Demolisher Charge, -# Fissure Spread Time",
  "When the fissure created by @ has spread to the max, it lasts for # s instead of causing explosions",
  "The fissure will be activated after it has spread to the max and deals fissure damage to enemies once. The fissure will be triggered once every # s after that, dealing damage to enemies within range",
], ({fact,mechanic},[reduction,duration,interval])=>{
  fact('충전 소모 시 균열 확산 시간 감소',reduction,'초');
  fact('최대 확산 후 지속 시간',duration,'초');
  fact('후속 발동 간격',interval,'초');
  mechanic('fissure-pulses',1+Math.floor(duration/interval),'최대 확산 후 타격 상한','회');
});

rule("Fire_Burst_Converge_Noble", [
  "When @ is triggered by its own Critical Strike, explodes # additional time(s)",
], ({fact,input,mechanic},[count])=>{
  const n=input('크리티컬 발동 시 적중한 추가 폭발 수',count);
  if(n>0)mechanic('converge-explosions',n,'재발동 1회당 추가 적중','회');
  fact('자체 크리티컬로 발동 시 폭발',count,'회');
});

rule("Lightning_Shot_Offshoot_Magnificent", [
  "When @'s Chain Lightning hits, generates # secondary Chain Lightnings that aren't affected by quantity bonuses",
  "@'s Chain Lightning Jumps are fixed at #",
  "+# % Jump radius and tracking radius for @'s Chain Lightnings",
], ({fact,flag,block,input,mechanic,state},[count,jumps,range])=>{
  if(flag('추가 번개 사슬도 같은 대상에 적중')===1){
    const n=input('한 번에 같은 적에 닿은 추가 번개 사슬 수',count);
    if(n===0)block('대상에 닿은 추가 번개 사슬 수를 1개 이상 입력하세요.',1);
    const mode=state('추가 번개 사슬의 적중 방식',['서로 다른 발동에서 각각 첫 적중','같은 발동에서 중첩 또는 확인하지 못함']);
    if(mode===1)block(UNVERIFIED_SUPPORT+'같은 발동에서 겹친 추가 번개 사슬의 감쇠 계수 미확인');
    if(mode===0)mechanic('offshoot-hits',n,'독립 발동의 추가 번개 적중','회');
  }
  fact('적중당 추가 번개 사슬',count,'개');
  fact('고정 점프 횟수',jumps,'회');
  fact('점프·추적 반경',range);
});

rule("Savage_Charge_Bulldoze_Magnificent", [
  "Gains # % Movement Speed when starting to channel @. The effect gradually falls off to # within # s",
], ({fact},[start,end,seconds])=>{
  fact('채널링 시작 시 이동 속도',start);
  fact('감쇠 시간',seconds,'초');
});

rule("Hounds_Fangs_Sharp_Teeth_Magnificent", [
  "No longer fires Massive Fangs when Bite Charge reaches # stacks or higher",
  "For the next #s, casting this skill fires a Massive Fang instead. -#% additional Cast Speed and cannot gain Bite Charge during this period",
], ({flag,mechanic,effect},[threshold,seconds,loss])=>{
  const active=flag('충전 '+threshold+' 이상 달성 후 '+seconds+'초 이내');
  mechanic('fang-window',active,'대형 송곳니 전환','');
  effect(-loss*active,'supported-skill-cast-speed');
});

rule("Hounds_Fangs_Volley_Noble", [
  "No longer fires Massive Fangs when Bite Charge reaches # stacks or higher, and instead continuously fires a total of # Small Fangs at nearby enemies",
  "Small Fangs fired this way can hit the same enemy",
], ({flag,mechanic,input},[need,qty])=>{
  const charged=flag('충전 '+need+' 이상');
  const hits=input('연속 발사 중 같은 적에 닿은 작은 송곳니 수',qty);
  mechanic('fang-volley',charged===1?hits:1,'작은 송곳니 적중 수','회');
});

rule("Haunting_Abomination_Hail_Mary_Noble", [
  "@ no longer deals damage once at intervals. Instead, it launches # additional high-damage Batter for every stack of Terra Charge consumed when cast. Batter deals +# % additional Hit Damage. Batter Interval: #s",
], ({mechanic},[qty,rate,delay])=>{
  mechanic('batter-count',qty,'소모한 대지 충전당 추가 공격','회');
  mechanic('batter-more',rate,'추가 적중 대미지');
  mechanic('batter-delay',delay,'공격 간격','초');
});

rule("Summon_Spider_Tank_Spider_Egg_Noble", [
  "After Minions summoned by @ activate Self-Destruct Protocol and self-destruct, they will split into # part(s) and explode again upon landing. The Quantity is affected by Split Quantity",
  "Self-Destruct now has the Parabolic and Projectile tags",
  "After Projectiles generated from the Self-Destruction split, -# % additional damage for the effects of these Projectiles",
], ({mechanic,fact,percent,flag,block,state,record},[qty,penalty])=>{
  fact('기본 분열 수',qty,'개');
  mechanic('destruct-rate',percent('한 마리당 최초 자폭이 대상에 닿는 횟수 (초당)',1000),'초당 자폭','회');
  const landed=percent('한 마리당 분열 착지 적중 합계 (동시 적중 포함, 초당)',1000);
  mechanic('landing-rate',landed,'초당 착지','회');
  mechanic('landing-more',-penalty,'분열 후 추가 대미지');
  if(flag('같은 자폭의 분열탄 여러 발이 대상에 동시 적중')===1){
    // Both explosions reference 90030. The landing node in 392519 has
    // no further shotgun field. The observation already sums all impacts.
    if(!(landed>0))block('동시 적중 시 분열 착지 적중 합계를 입력하세요.',1);
    else fact('분열 착지 1회당 기본 배율',100-penalty);
  }
  const speed=record.detail.match(/\+([\d.]+) % additional Attack and Cast Speed for Minions summoned by the supported skill/u);
  if(!speed)block('블레이드 샷 공격 속도 원문 미확인');
  else mechanic('tank-egg-speed',Number(speed[1])*speedBasis(state,'블레이드 샷 공격'),'공격 횟수에 적용할 추가 속도');
});

rule("Thunder_Slash_Blade_Cluster_Magnificent", [
  "Generates # additional Steep Strikes when @ launches a Steep Strike",
], ({input,mechanic},[n])=>{
  mechanic('slash-extra',n,'슬래시 발동당 추가 횟수','회');
  const landed=input('한 번의 슬래시에서 같은 적에 닿는 횟수 (본타 포함)',1+n);
  // 352391: normal, extra1 and extra2 all use row 821 without shotgun.
  mechanic('slash-contacts',landed,'대상에 닿은 슬래시','회');
});

rule("Charged_Pummel_Charge_Reduction_Noble", [
  "Gains a buff when @ is at max channeled stacks: Demolisher Charge is instantly restored the next # times the skill consumes it.",
], ({input,fact},[count])=>{
  fact('즉시 회복 잔여 횟수',count-input('최대 중첩 후 충전 소모 횟수',count),'회');
});

rule("Fallen_Star_Starfall_Noble", [
  "Gains # stack of Charge when @ hits. At # Charge stack(s), @ casts an additional wave of Starfall",
  "+# % additional Hit Damage for this skill when casting Starfall",
], ({input,fact,mechanic,percent},[gain,threshold,rate])=>{
  const stacks=input('현재 충전 중첩 수',threshold);
  fact('다음 발동까지 적중 수',Math.ceil((threshold-stacks)/gain),'회');
  mechanic('starfall-more',rate,'발동 시 추가 적중 대미지');
  mechanic('starfall-waves',percent('대상에 닿은 추가 유성 웨이브 / 초',100),'추가 웨이브','회/초');
});

rule("Blazing_Bullet_Dual_Resonance_Noble", [
  "The Projectile Quantity of @ is fixed at #",
  "+# % Projectile Size for @ for every +# Projectile Quantity",
  "+# % to the ratio of @'s Projectile Size that is applied to additional Skill Area",
  "When an explosion of @ hits, there is a # % chance to generate a smaller secondary explosion at the enemy's location, which deals the same damage as the original explosion",
  "Multiple secondary explosions can hit the same enemy, and the Shotgun Effect falloff coefficient is # %",
], ({input,fact,mechanic},[fixed,size,step,area,chance,falloff])=>{
  fact('투사체 크기',size*Math.floor(input('추가 투사체 수량')/step));
  fact('추가 폭발 확률',chance);
  mechanic('small-explosion-falloff',falloff,'샷건 감쇠 계수');
  mechanic('small-explosions',input('동일 대상의 실제 2차 폭발 적중 수 (동일 발동 묶음)',100),'2차 폭발 적중','회');
});

rule("Deep_Wounds", [
  "# % additional Trauma Damage for @",
  "+# % chance for @ to inflict Trauma",
], ({mechanic},[rate,chance])=>{
  mechanic('trauma-more',rate,'추가 외상 대미지');
  mechanic('trauma-chance',chance,'외상 확률 증가');
});

rule("Summon_Machine_Guard_Pummel_Magnificent", [
  "+# % additional damage for the Overpower of Minions summoned by @",
  "+# % additional Skill Area for the Overpower of Minions summoned by @",
  "+# % Physique for Minions summoned by @",
], ({fact,mechanic,percent},[rate,area,size])=>{
  mechanic('overpower-damage',rate*percent('돌진 후 2초 내에 사용한 기본기 비율 (%)',100)/100,'기본기 평균 추가 대미지');
  fact('해당 기술 추가 범위',area);
  fact('소환체 크기',size);
});

rule("Chromatic_Shot_Condensed_Erosion_Noble", [
  "Adds # - # Base Wilt Damage to @",
], ({mechanic,percent},[low,high])=>{
  mechanic('ailment-wilt',(low+high)/2,'카드 기본 몰락 평균 대미지','');
  mechanic('status-count',percent('이 스킬로 유지한 평균 몰락 중첩',30),'평균 적용 중첩','회');
});

rule("Chromatic_Shot_Condensed_Fire_Noble", [
  "Adds # - # Base Ignite Damage to @",
], ({mechanic,percent},[low,high])=>{
  mechanic('ailment-ignite',(low+high)/2,'카드 기본 점화 평균 대미지','');
  mechanic('status-count',percent('실제 점화 유지율 (%)',100)/100,'평균 적용 중첩','회');
});

rule("Hammer_of_Ash_Rekindle_Magnificent", [
  "Adds # - # Base Ignite Damage to @",
], ({mechanic,percent},[low,high])=>{
  mechanic('ailment-ignite',(low+high)/2,'카드 기본 점화 평균 대미지','');
  mechanic('status-count',percent('실제 점화 유지율 (%)',100)/100,'평균 적용 중첩','회');
});

rule("Fragile_Resurrection", [
  "+# % Restoration effect for @",
  "-# % Restoration Duration for @",
  "+# % additional damage taken during @'s restoration effect",
], ({flag,fact,mechanic},[rate,duration,taken])=>{
  mechanic('tonic-effect',rate,'회복 효과');
  mechanic('tonic-duration',-duration,'회복 지속 시간');
  fact('추가 받는 대미지',taken*flag('회복 효과 지속 중'));
});

rule("Chain_Lightning_Merge_Noble", [
  "Multiple Chain Lightnings released by @ can target the same enemy, but will prioritize different enemies. The Shotgun Effect falloff coefficient of @ is # %",
], ({fact,input,mechanic},[falloff])=>{
  fact('샷건 감쇠 계수',falloff);
  const count=input('시전당 같은 대상에 닿은 추가 번개 사슬 수 (점프 제외, 실측)');
  if(count>0){
    mechanic('merge-chains',count,'동일 대상 추가 사슬','개');
    mechanic('merge-falloff',falloff,'추가 사슬 감쇠');
  }
});

rule("Psionic_Missile_Emission_Noble", [
  "Projectiles fired by @ always land dispersed",
  "Generates a pulse after all projectiles fired by @ land, dealing additional damage once",
  "Pulse Damage is equal to # % of Explosion Damage",
], ({mechanic,flag},[rate])=>{
  mechanic('landing-pulse',rate*flag('모든 투사체 착지 후 파동이 같은 대상에 적중'),'파동 대미지 비율');
});

rule("Psychic_Surge", [
  "+# % additional Hit Damage for skills cast by Spell Burst during the next # Spell Burst(s) activated after casting @",
], ({flag,mechanic},[rate,qty])=>{
  mechanic('next-burst-hit',rate*flag('이동 스킬 시전 후 다음 '+qty+'회 매직 버스트에 해당'),'매직 버스트 추가 적중 대미지');
});

rule("Nether_Grasp_Extermination_Noble", [
  "@ creates a fan-shaped Nether Grasp. + # % additional damage taken by enemies inside the Nether Terra's central area",
], ({flag,mechanic},[rate])=>{
  mechanic('target-all-more',rate*flag('대상이 영역 중앙에 있음'),'적이 받는 추가 대미지');
});

rule("Thunder_Slash_Big_Stride_Noble", [
  "After moving # m, @ is guaranteed to launch a Steep Strike over the next #s",
], ({state,mechanic},[distance,seconds])=>{
  const mode=state(distance+'m 이동 후 '+seconds+'초 이내의 슬래시 발생 구간',['효과 없음','이번 첫 공격에서만','이번 연속 공격 전체']);
  mechanic('slash-guarantee',mode,'슬래시 보장 구간','');
});

rule("Thundercloud_Alarmed_Awakening_Magnificent", [
  "@ consumes # stack of Numbed on the enemy on hit, dealing # % additional damage to the enemy over the next #s. Interval: #s",
], ({flag,fact,effect},[count,rate,duration,interval])=>{
  const active=flag('이번 공격 전 마취 '+count+'중첩 소모 후 '+duration+'초 이내');
  effect(rate*active);
  fact('소모 간격',interval,'초');
});

rule("Thundercloud_Billowing_Cloud_Magnificent", [
  "When @ defeats an enemy, refreshes @'s channeled stacks",
], ({mechanic})=>mechanic('cloud-refresh',1,'처치 시 채널링 중첩 갱신','회'));

rule("Thundercloud_Heavy_Cloud_Noble", [
  "@ generates # additional Thunderclouds, but -#% additional duration",
], ({fact},[count,loss])=>{
  fact('추가 구름 수',count,'개');
  fact('지속 시간 변화',-loss);
});

rule("Shadow_Swamp_Gushing_Spring_Magnificent", [
  "# s Movement Interval for the Swamp Terra generated by @",
  "Whenever the Swamp Terra generated by @ moves, +# % additional Damage Over Time (does not apply to Ailment Damage). This effect stacks with the Base Movement Bonus",
], ({input,fact,mechanic},[interval,rate])=>{
  mechanic('swamp-dot-increment',rate*input('대미지에 적용된 이동 횟수'),'이동에 따른 추가 지속 대미지 (상태 이상 제외)');
  fact('이동 간격',interval,'초');
});

rule("Shadow_Swamp_Splatter_Magnificent", [
  "Every #s, the Swamp Terra generated by @ fires a massive amount of Shadow Shots at the # nearest targets. Shadow Shots generated by this effect additionally deal -#% damage and Ailment Damage",
], ({input,fact,flag,block,mechanic,percent},[seconds,cap,penalty])=>{
  const nearby=input('주변 적 수');
  fact('발사 1회당 대상 상한 (스킬 설명)',Math.min(cap,nearby),'명');
  fact('추가 대미지·상태 이상 대미지',-penalty);
  if(flag('습지 지면에서 발사한 어둠의 탄환이 대상에 적중')===1){
    if(!nearby)return block('어둠의 탄환이 적중한 대상이 주변에 있어야 합니다.',0);
    const hits=percent('이 대상에 닿은 어둠의 탄환 수 (늪 이동 폭발 제외, 초당 실측)',1/seconds);
    if(!(hits>0))return block('어둠의 탄환 적중 수를 발사 간격 안에서 입력하세요.',2);
    const critical=percent('그중 크리티컬 적중 수 (초당)',hits);
    if(critical>0){
      const damage=percent('어둠의 탄환의 크리티컬 대미지 (%)');
      if(!(damage>0))block('어둠의 탄환에 적용된 크리티컬 대미지를 입력하세요.',4);
      mechanic('swamp-crit-damage',damage,'탄환 크리티컬 대미지');
    }
    mechanic('swamp-critical',critical,'탄환 크리티컬 적중','회/초');
    mechanic('swamp-projectile',hits,'어둠의 탄환 적중','회/초');
    mechanic('swamp-interval',seconds,'발사 간격','초');
  }
});

rule("Icebound_Beam_Chilling_Spike_Noble", [
  "At max channeled stacks, generates # additional large Icy Blade Projectiles that always Penetrate and deal #% of Base Icy Blade Projectile Damage",
], ({flag,fact,input,state,mechanic,block},[count,coefficient])=>{
  if(flag('추가 대형 투사체가 대상에 적중')===1){
    const big=input('최대 중첩 한 번에 닿는 대형 고드름 수',count);
    const small=input('함께 닿는 기본 고드름 수',2);
    if(big===0)block('대형 고드름이 닿으면 1개 이상 입력하세요.',1);
    const first=small>0?state('먼저 닿은 고드름',['기본','대형','확인하지 못함']):1;
    if(first===2)block(UNVERIFIED_SUPPORT+'기본·대형 고드름의 첫 적중이 불명확합니다.');
    mechanic('chilling-large',big,'대형 고드름 적중','개');
    mechanic('chilling-small',small,'기본 고드름 적중','개');
    mechanic('chilling-first',first,'첫 적중이 대형 고드름','');
    mechanic('chilling-coefficient',coefficient,'대형 고드름의 기본 대미지');
  }
  fact('최대 중첩에서 생성되는 투사체',count,'개');
  fact('개별 투사체 기본 대미지 비율',coefficient);
});

rule("Spectral_Slash_Synchrony_Noble", [
  "The Combo Finisher of @ is changed to generate # Clone(s) around you. These Clones slam the ground in place and create a series of # Explosions forward.",
  "+# % additional Hit Damage for the Combo Finisher of @",
], ({mechanic,input},[clones,count,rate])=>{
  mechanic('spectral-replace',clones,'피니시 분신 수','기');
  mechanic('finisher-hit-more',rate,'피니시 추가 적중 대미지');
  mechanic('spectral-forward',input('강타를 제외하고 전방 폭발로 실제 적중한 횟수',clones*count),'전방 폭발 적중','회');
});

rule("Frost_Spike_Glaciate_Noble", [
  "Icy Blades launched by @ also deal damage to enemies hit by Thrust, and the Icy Blades have a #% Shotgun Effect",
  "+# Horizontal Projectile Penetration(s) of @",
], ({fact},[falloff,penetration])=>{
  fact('샷건 계수',falloff);
  fact('추가 관통 수',penetration,'회');
});

rule("Flame_Jet_Scorched_Earth_Magnificent", [
  "@'s Fire Bombs leave a small Flame Terra on the ground after landing, dealing a small amount of Damage Over Time. The small Flame Terra lasts for #s",
  "@'s Eruption Interval is no longer affected by Cast Speed",
  "Projectiles from @ cannot Split",
  "-# % Eruption Interval for @",
  "+# % additional Fire Damage taken for enemies standing in @'s Burning Terra",
], ({flag,mechanic,block,percent},[duration,interval,rate])=>{
  mechanic('jet-taken',rate*flag('대상이 이 스킬의 화염 지면 위에 있음'),'적이 받는 추가 화염 대미지');
  mechanic('bomb-interval',-interval,'추가 분출 간격');
  if(flag('작은 연소 지면도 대상에 닿음 ('+duration+'초)')===1){
    const uptime=percent('작은 연소 지면의 지속 대미지가 실제로 적용되는 비율 (%)',100);
    if(!(uptime>0))block('작은 연소 지면의 지속 대미지 적용 비율을 입력하세요.',2);
    mechanic('jet-small-uptime',uptime,'작은 연소 지면 유지율');
  }
});

rule("Path_of_Flames_Spontaneous_Combustion_Magnificent", [
  "After Reaping an enemy on a Fire Terra, +# % additional damage taken by this enemy until it leaves the Fire Terra",
], ({mechanic,flag},[rate])=>{
  mechanic('reaped-target-more',rate*flag('수확한 대상이 화염 지면 안에 남아 있음'),'적이 받는 추가 대미지');
});

rule("Rain_of_Arrows_Swift_Flight_Magnificent", [
  "Increases the Projectile Speed additional damage bonus for @ to # %",
], ({mechanic},[rate])=>{
  mechanic('rain-speed-ratio',rate,'투사체 속도 반영 비율');
});

rule("Arrow_Einherjar_Advancement_Noble", [
  "+# buff stack upper limit for Sentries deployed by @",
  "-# s to the Interval for Sentries deployed by @ to gain buffs",
  "+# % tracking distance for Sentries deployed by @",
], ({mechanic,fact},[cap,interval,tracking])=>{
  mechanic('arrow-cap',cap,'버프 중첩 상한 증가','회');
  mechanic('arrow-interval',-interval,'획득 간격 변화','초');
  fact('추적 거리 증가',tracking);
});

rule("Thunder_Focus_Overflow_Noble", [
  "+# Focus Pts required to trigger @",
  "+# Max Focus Pts for @",
  "After a Thunderstrike generated by @ hits the enemy, it hits the enemy again after # s",
], ({fact,mechanic,flag},[cost,max,delay])=>{
  fact('최대 주입 수치 증가',max,'');
  mechanic('focus-threshold',cost,'발동에 필요한 주입 수치 변화','');
  mechanic('focus-repeat',flag(delay+'초 뒤 같은 적에게 다시 적중'),'추가 적중','회');
});

rule("Summon_Erosion_Magus_Frequent_Quake_Magnificent", [
  "While the Empower Skill of Minions summoned by @ lasts, triggers a Base or Enhanced Skill on the enemy with the highest Rarity within # m every # s. This is determined by the Enhanced Skill chance",
  "-# % additional duration for the Empower Skill of Minions summoned by @",
], ({mechanic,flag},[distance,interval,loss])=>{
  const nearby=flag('대상이 '+distance+'m 이내의 최고 희귀도 적');
  mechanic('erosion-quake',nearby/interval,'자극 중 대상에게 초당 추가 발동','회');
  mechanic('erosion-time',-loss,'자극 추가 지속 시간');
});

rule("Summon_Erosion_Magus_Malignant_Noble", [
  "While the Empower Skill of Minions summoned by @ lasts, triggers the Ultimate instead of a Base or Enhanced Skill",
  "This effect affects the Empower Skill's base effects. The interval of the Triggered Skill is no longer calculated separately for each enemy",
  "While the Empower Skill of Minions summoned by @ lasts, +# s to the Triggered Skill's Interval",
], ({mechanic},[delay])=>{
  mechanic('erosion-replace',delay,'궁극기 대체 발동 간격 증가','초');
});

rule("Summon_Frost_Magus_Vengeance_Noble", [
  "# % of the bonus and additional bonus to Cooldown Recovery Speed is also applied to the Cooldown Recovery Speed of Minions summoned by @",
  "When a Minion summoned by @ takes damage, triggers its Empower Skill. Cooldown: # s",
], ({percent,fact},[rate,seconds])=>{
  fact('소환체에 반영되는 쿨타임 회복 속도 보너스',percent('소환자 쿨타임 회복 속도 보너스 (%)')*rate/100);
  fact('피격 시 발동 쿨타임',seconds,'초');
});

rule("Acuteness_Focus_Dull_Pain_Noble", [
  "+# Max Focus Pts for @",
  "+# Focus Pts required to trigger @",
  "@ no longer casts Acute Strike. Instead it casts Acute Smash on up to # enemy. +# % additional Hit Damage dealt by Smash.",
], ({fact,effect},[cap,cost,targets,rate])=>{
  fact('최대 주입 수치 증가',cap,'');
  fact('발동 소모량 증가',cost,'');
  fact('예리한 스매시 대상 수',targets,'명');
  // SS14 graph 704651 uses damage row 601 for both attacks. 6101347
  // identifies only the replacement. Frequency stays an observed input.
  effect(rate,hit);
});

rule("Summon_Spider_Tank_Steamroll_Magnificent", [
  "After an enemy is hit # time(s) by Minions summoned by @, the next hit from a Minion triggers a Pulse centered on the enemy, dealing Physical Attack Damage to enemies within a # m radius. Hits from the Pulse will not trigger this effect",
  "Pulse Damage is # % of Projectile Damage",
], ({mechanic,input,fact},[hits,range,rate])=>{
  const start=input('누적 소환체 적중 수',hits);
  const sample=input('이번 구간의 파동 제외 적중 수 (0은 연속 공격)');
  fact('다음 발동까지 필요한 적중 수',hits+1-start,'회');
  mechanic('spider-pulse-share',sample===0?100/(hits+1):100*Math.floor((start+sample)/(hits+1))/sample,'적중당 파동 발생 비율');
  mechanic('spider-pulse-period',hits+1,'파동 제외 발동 주기','적중');
  mechanic('spider-pulse',rate,'투사체 대비 파동 대미지');
});

rule("Gale_Slash_Soaring_Noble", [
  "The movement distance of @'s Combo Starter # is increased to # m",
  "The max jump distance of @'s Combo Finisher is increased to # m",
  "@'s Combo Finisher now deals an instance of damage again after a brief delay",
  "The Attack Speed bonus provided by @ no longer falls off",
  "@ no longer deals additional damage based on Attack Speed bonus",
], ({flag,mechanic})=>{
  mechanic('gale-recast',flag('피니시의 지연 타격이 같은 대상에 적중'),'피니시 추가 타격','회');
});
rule("Gale_Slash_Dominance_Magnificent", [
  "Gains # Combo Point(s) on Critical Strikes from the Combo Starter of @. Each skill cast can only trigger this effect once",
], ({flag,fact},[gain])=>{
  fact('해당 시전에서 획득하는 콤보 포인트',gain*flag('시작기 크리티컬 발생'),'');
});

rule("Sparkle_Static_Electricity_Noble", [
  "-# % Projectile Flight Duration for @",
  "When a Projectile of @ vanishes, +# % chance to generate a stationary Projectile where the Projectile vanished. The new Projectile will not trigger this effect again",
], ({input,mechanic},[duration,chance])=>{
  mechanic('spark-duration-loss',duration,'투사체 비행 시간 감소');
  mechanic('spark-chance',chance,'소멸 시 새 투사체 생성 확률');
  mechanic('spark-repeat-hits',input('재생성에 성공한 투사체 한 발이 대상에 닿는 횟수',100),'재생성 시 접촉 수','회');
});

rule("Summon_Fire_Magus_Aflame_Magnificent", [
  "When a Minion summoned by @ casts an Enhanced Skill, +# % chance to trigger double casting, which makes the skill generate # consecutive explosions",
  "When triggering double casting, +# % chance to trigger triple casting",
  "When a Minion summoned by @ triggers double casting, the skill +# % base radius for each casting",
], ({input,fact,block,mechanic,percent,flag},[doubleChance,doubleCount,tripleChance,radius])=>{
  fact('이중 발동 후 삼중 발동까지 이어질 확률',doubleChance*tripleChance/100);
  const casts=input('이중 시전 시 닿는 폭발 수 (강화 스킬 미사용 시 0)',doubleCount);
  if(casts>0){
    const triple=input('삼중 시전 시 닿는 폭발 수',3);
    const rate=percent('한 마리당 강화 스킬 시전 횟수 (초당, 재시전 제외)',1000);
    if(rate===0)block('강화 스킬을 사용하는 횟수를 입력하세요.',2);
    const recent=flag('강화 스킬이 최근 크리티컬 적중');
    const p=doubleChance/100,q=tripleChance/100;
    mechanic('fire-enhanced-rate',rate,'초당 강화 스킬 시전','회');
    mechanic('fire-enhanced-hits',(1-p)+p*((1-q)*casts+q*triple),'강화 스킬 시전당 평균 폭발 적중','회');
    mechanic('fire-enhanced-recent',recent,'최근 강화 스킬 크리티컬','');
  }
  fact('이중 시전 시 폭발 기본 반경 증가',radius*casts);
});

rule("Thornfield_Sacrifice_Magnificent", [
  "Gains # stack(s) of buff for every # % of Max Life lost to damage",
  "When Reaping Elites inside @'s Terra, there's a # % chance to grant # stack(s) of buff",
  "Buff lasts # s. Stacks up to # time(s)",
], ({percent,fact},[gain,step,chance,extra,seconds,max])=>{
  const n=percent('누적 대미지 (최대 HP 대비 %)');
  fact('대미지로 획득 가능한 중첩',Math.min(max,gain*Math.floor(n/step)),'회');
  fact('강적 수확 시 '+extra+'중첩 확률',chance);
});

rule("Gladiators_Roar", [
  "Reverse Knocks Back enemies Nearby by # m when casting @",
  "+# % additional damage for # s if there are Elites within the area",
  "The effective area of this effect is affected by Skill Area bonuses",
], ({flag,fact,mechanic},[distance,rate,seconds])=>{
  mechanic('warcry-summoner-more',rate*flag('영역 내 강적 확인 후 '+seconds+'초 이내'),'추가 대미지');
  fact('끌어당기는 거리',distance,'m');
});

rule("Ice_Focus_Permafrost_Magnificent", [
  "The bonus and additional bonus to Cast Speed are also applied to the Interval of Glacial Spikes generated by @, up to # %",
], ({percent,mechanic},[cap])=>{
  mechanic('glacial-interval',Math.min(cap,percent('시전 속도 보너스 (%)')),'간격에 반영하는 보너스');
});

rule("Manifold_Entanglement", [
  "Creates Tangles equal to Max Tangle Quantity when you use @",
], ({input,percent,mechanic,block,flag},[])=>{
  const max=input('최대 부착 수량 (기본 2)',4);
  const count=input('대상에 동시에 부착된 수',4);
  const uptime=percent('부착 유지율 (%)',100);
  if(!max||count>max||!count&&uptime>0)block('최대 부착 수량과 대상에 부착된 수·유지율을 확인하세요.');
  mechanic('tangle-active',count,'활성 부착','개');
  mechanic('manual-tangles',max,'시전당 생성 수','개');
  mechanic('tangle-direct',flag('부착 외에 직접 시전도 대상에 적중'),'직접 적중','회');
  mechanic('tangle-uptime',uptime,'부착 유지율');
});

rule("Groundshaker_Cripple_Noble", [
  "When the fissure created by @ spreads, inflicts Paralysis on enemies on hit",
  "When the cast of @ consumes Demolisher Charge , +# % additional damage for that cast",
], ({flag,effect},[rate])=>{
  effect(rate*flag('이번 시전으로 충전 소모'));
});

rule("Groundshaker_Epicenter_Magnificent", [
  "When the fissure created by @ spreads, knocks back enemies hit toward the center of the fissure by # m",
  "@ deals up to +# % additional damage to enemies at the Center",
], ({fact,flag,effect,block,state,percent},[distance,cap])=>{
  const center=flag('대상이 최대 배율인 중심부에 있음');
  if(center===1)effect(cap);
  if(center===0){
    // Attribute 5901 identifies the cap, not a distance interpolation.
    const known=state('중심부 밖에서의 보너스',['적용 없음','실제 수치 확인','확인하지 못함']);
    if(known===0)effect(0);
    if(known===1)effect(percent('확인한 추가 대미지 (%)',cap));
    if(known===2)block(UNVERIFIED_SUPPORT+'중심부 이외의 거리별 배율 미확인');
  }
  fact('넉백 거리',distance,'m');
});

rule("Groundshaker_Collapse_Noble", [
  "When @ consumes Demolisher Charge, activates the fissures that have spread to the maximum once. +# % additional Hit Damage for fissures activated in this way. Interval: # s",
], ({fact,mechanic,percent},[rate,interval])=>{
  fact('충전으로 활성화된 균열 추가 적중 대미지',rate);
  fact('최소 간격',interval,'초');
  mechanic('charged-fissure',rate,'충전 소모로 활성화한 균열의 추가 적중 대미지');
  mechanic('charged-fissure-rate',percent('충전 소모로 추가 활성화해 적중한 균열 횟수 / 초',1/interval),'추가 균열 적중','회/초');
});

rule("Double_Thrusts_Cutthroat_Noble", [
  "Reaps # s of Damage Over Time when @ hits. Only Reaps Trauma Damage dealt by @",
], ({mechanic},[seconds])=>{
  mechanic('thrust-reap',seconds,'적중당 외상 수확 시간','초');
});

rule("Double_Thrusts_Restless_Magnificent",[
  "+# % additional Attack Speed, up to +# % , for @ for every enemy with Trauma nearby",
],({input,effect,fact},[rate,cap])=>{
  const speed=Math.min(cap,input('주변의 외상 상태인 적 수')*rate);
  effect(speed,'supported-skill-attack-speed');
  fact('추가 공격 속도 상한',cap);
});
rule("Double_Thrusts_Recourse_Noble",[
  "Inflicts # stack of debuff when @ hits. +# % additional hit damage for this hit and removes all debuff stacks when @'s Shadows hit an enemy with # or more stacks of debuffs",
],({build,rowIndex,percent,mechanic,fact},[stacks,rate,threshold])=>{
  fact('적중당 디버프 중첩',stacks,'회');
  fact('그림자 강화 적중 · '+threshold+'중첩 소모',rate);
  // An observed weighted share, after falloff but before the debuff multiplier.
  // The source does not guarantee one proc for every 33 hits.
  const shadows=build?.ss14Inputs?.dps?.skills?.[rowIndex]?.thrustShadow;
  const share=shadows===1?percent('강화 전 그림자 적중 대미지 중 '+threshold+'중첩 이상에서 소모한 비율 (%)',100):0;
  mechanic('thrust-shadow-more',rate*share/100,'그림자 평균 추가 적중 대미지');
});
rule("Synthetic_Troop_Force_Field_Magnificent",[
  "+# % Max Life as Energy Shield for Minions summoned by @ when having at least # Command",
],({mechanic},[rate,threshold])=>{
  mechanic('force-field-command',threshold,'보호막에 필요한 통솔','');
  mechanic('force-field-rate',rate,'통솔 충족 시 최대 HP 대비 보호막');
});

rule("Passivation", [
  "@ deals more damage to enemies with more Life, up to +# % additional Erosion Damage",
], ({flag,effect,percent,mechanic},[cap])=>{
  // 201178 / 632 transfers each point of enemy Life percentage to
  // 54021 (more Erosion Damage) at P1/100. No Wilt is produced.
  const full=flag('대상 HP에 따른 최대 배율 적용');
  const hp=full===0?percent('적중 직전 대상의 남은 HP (%)',100):full*100;
  effect(cap*hp/100,'supported-skill-erosion-damage');
  mechanic('passivation',1,'몰락 부여 불가','');
});

rule("Thunder_Spike_Rumbling_Thunder_Noble", [
  "This skill gains the Mobility tag. Charges forward when casting this skill",
  "# % of the bonuses for Movement Speed is also applied to the additional Attack Speed of the skill, up to +# % additional Attack Speed",
  "When @'s Shadow Strike True Body hits an enemy, +# % additional Lightning Damage dealt by the skill to the enemy for # s",
], ({percent,flag,mechanic,effect},[transfer,cap,rate,duration])=>{
  mechanic('spike-mobility',1,'이동 태그','');
  effect(Math.min(cap,percent('이동 속도 보너스 (%)')*transfer/100),'supported-skill-attack-speed');
  effect(rate*flag('본체 적중 후 '+duration+'초 이내'),'supported-skill-lightning-damage');
});

rule("Summon_Machine_Guard_Dead_Silence_Noble", [
  "When a Minion summoned by @ activates Self-Destruct Protocol , it no longer charges",
  "+# % additional Skill Area for the Self-Destruct Protocol activated by Minions summoned by @",
  "+# % additional damage dealt to enemies in the center of Self-Destruct Protocol activated by Minions summoned by @",
], ({flag,fact,block,mechanic,percent,state},[area,rate])=>{
  fact('자폭 추가 범위',area);
  const center=flag('폭발 중심의 적');
  if(flag('자폭 프로토콜 발동')===1){
    const per=percent('한 마리당 자폭 횟수 (활동 중 초당)',1);
    if(per===0)block('한 마리당 자폭 횟수를 입력하세요.',2);
    let bonus=rate*center;
    if(center===0){
      const known=state('중심부 밖에서의 보너스',['적용 없음','실제 수치 확인','확인하지 못함']);
      if(known===1)bonus=percent('확인한 자폭 추가 대미지 (%)',rate);
      if(known===2)block(UNVERIFIED_SUPPORT+'중심부 밖의 자폭 거리별 배율 미확인');
    }
    mechanic('guard-destruct',per,'한 마리당 초당 자폭','회');
    mechanic('guard-center',bonus,'자폭 추가 대미지');
  }else fact('자폭 추가 대미지',rate*center);
});

rule("Summon_Machine_Guard_Iron_Fist_Magnificent", [
  "+# % additional Skill Area for the Onslaught Punch cast by Minions summoned by @",
  "When a Minion summoned by @ defeats an enemy, its next skill is guaranteed to cast an Onslaught Punch. Cooldown: # s",
  "+# % additional damage for the Onslaught Punch cast by Minions summoned by @",
], ({fact,mechanic},[area,seconds,rate])=>{
  fact('해당 기술 추가 범위',area);
  mechanic('onslaught-damage',rate,'돌진 스킬 추가 대미지');
  fact('처치 발동 쿨타임',seconds,'초');
});

rule("Summon_Machine_Guard_Crushing_Blow_Noble", [
  "When casting Dark Gate , Minions summoned by @ gain a buff: +# % additional damage for the next Onslaught Punch",
], ({percent,mechanic},[rate])=>{
  mechanic('onslaught-damage',rate*percent('어둠의 문 직후 첫 돌진 비율 (%)',100)/100,'돌진 평균 추가 대미지');
});

rule("Chromatic_Shot_Condensed_Lightning_Noble", [
  "Inflicts Numbed when @ deals Hit Lightning Damage",
], ({mechanic},[])=>{
  mechanic('support-numbed-on-hit',1,'번개 적중 시 마취 부여','회');
});

rule("Chromatic_Shot_Condensed_Cold_Noble", [
  "Inflicts Frostbite when @ deals Hit Cold Damage",
], ({mechanic},[])=>{
  mechanic('frostbite-on-cold',1,'냉기 적중 시 빙결 부여','회');
});

rule("Glacial_Freeze", [
  "Inflicts Frostbite when @ deals Hit Cold Damage",
], ({mechanic},[])=>{
  mechanic('frostbite-on-cold',1,'냉기 적중 시 빙결 부여','회');
});

rule("Focused_Shot_Snipe_Noble", [
  "While an Aiming Skill is active, increases the Critical Strike Rating of @ based on the distance between the character and the enemy, up to +# % Critical Strike Rating against distant enemies",
], ({flag,mechanic},[cap])=>{
  mechanic('shot-aim-crit',cap*flag('조준 스킬 사용 중'),'원거리 크리티컬 수치 상한');
});

rule("Focused_Shot_Power_Bow_Noble", [
  "While having Fervor , +# % Knockback Chance and +# % additional damage on Critical Strike for @. This effect is affected by Fervor Effect",
], ({mechanic},[chance,rate])=>{
  mechanic('fervor-knockback',chance,'전의 보유 시 넉백 확률 증가');
  mechanic('fervor-critical-more',rate,'전의 보유 시 크리티컬 추가 대미지');
});

rule("Crescent_Slash_Flash_Noble", [
  "The Combo Finisher of @ deals damage # additional time(s) for every +# % Attack Speed. Stacks up to # time(s)",
], ({mechanic},[extra,step,max])=>{
  mechanic('combo-extra',extra,'피니시 추가 적중','회');
  mechanic('combo-speed-step',step,'추가 적중당 공격 속도');
  mechanic('combo-extra-cap',max,'추가 적중 상한','회');
});

rule("Crescent_Slash_Rising_Noble", [
  "Changes the Combo Finisher of @ to a massive sword slash that only deals damage once",
  "+# % additional damage for the Combo Finisher of @ for every # Combo Point consumed, stacking up to # time(s)",
  "+# % additional Deterioration Damage for the Combo Finisher of @",
  "When @ casts a Combo Finisher, if it consumes at least # Combo Point(s), that finisher has a # % chance to additionally inflict # stacks of Deterioration",
], ({mechanic,fact},[rate,step,max,deterioration,threshold,chance,extra])=>{
  mechanic('finisher-single',rate/step,'포인트당 피니시 추가 대미지');
  mechanic('finisher-max',max,'피니시 보너스 상한','중첩');
  mechanic('combo-deterioration',threshold,'악화 발생에 필요한 포인트','개');
  fact('피니시 추가 악화 대미지',deterioration);
  fact('조건 충족 시 악화 '+extra+'중첩 부여 확률',chance);
});

rule("Chain_Lightning_Web_of_Lightning_Magnificent", [
  "For every # Jump , @ releases # additional Chain Lightning (does not target the same enemy). Each Chain Lightning can only Jump # time(s)",
], ({mechanic,input,fact},[step,quantity,limit])=>{
  mechanic('secondary-chain',quantity*Math.floor(input('해당 번개 사슬의 점프 횟수')/step),'다른 대상에게 발사하는 번개 사슬','개');
  fact('추가 사슬의 점프 상한',limit,'회');
});

rule("Chain_Lightning_Lucky_Noble", [
  "+# Jump(s) for the skill when @ defeats an enemy",
  "@ deals Lucky Damage",
], ({mechanic,flag},[extra])=>{
  mechanic('projectile-jumps',extra*flag('이 스킬로 적 처치'),'추가 점프','회');
  mechanic('skill-lucky',1,'대미지 행운','단계');
});

rule("Wilting_Beam_Dispirit_Magnificent", [
  "When @ deals damage, inflict Weaken on the enemy and +# % additional Erosion Damage taken by the enemy",
], ({flag,mechanic},[rate])=>{
  mechanic('target-erosion-more',rate*flag('대상이 이 스킬의 약화 효과를 받는 중'),'적이 받는 추가 부식 대미지');
});

rule("Corrosive_Shot_Swift_Action_Magnificent", [
  "When casting @, there is # % chance to gain # charge stack(s)",
], ({mechanic,fact},[chance,qty])=>{
  fact('시전 시 충전 '+qty+'중첩 획득 확률',chance);
  mechanic('corrosion-gain',qty*chance/100,'시전 시 에너지 축적 획득','회');
});

rule("Corrosive_Shot_Degeneration_Noble", [
  "Each Terra generated by @ gives this skill a +# % chance to inflict # additional stack(s) when inflicting Wilt on enemies",
], ({input,mechanic,percent,fact,build,rowIndex},[rate,qty])=>{
  const n=input('생성된 영역 수');
  if(n*rate<=100)mechanic('corrosion-extra-wilt',n*rate*qty,'추가 몰락 확률');
  else if(Number.isFinite(n)){
    fact('영역별 추가 몰락 확률의 합계',n*rate);
    // 351 provides the probability and layer count separately. It does not
    // specify whether excess probability rolls over. Use observed layers.
    const base=build?.ss14Inputs?.dps?.skills?.[rowIndex]?.wiltStacks;
    const actual=base===0?0:percent('이 보조로 늘어난 평균 몰락 중첩 (기본 중첩 제외, 실측)',30);
    mechanic('corrosion-observed-wilt',actual,'실측한 추가 몰락','중첩');
    mechanic('corrosion-limit-wilt',n*qty,'부여 한 번당 추가 몰락 상한','중첩');
  }
});

rule("Summon_Erosion_Magus_Wicked_Magnificent", [
  "Origin of Spirit Magus provided by @ gains an additional effect: Converts # % of Physical and Elemental Damage to Erosion Damage for all Spirit Magi",
  "+# to Max Spirit Magi In Map when a Minion summoned by @ exists",
  "The number of Max Summonable Minions of @ is fixed at #",
  "Origin of Spirit Magus provided by @ gains an additional effect: +# % additional Erosion Damage for all Spirit Magi for each Minion you have",
], ({input,mechanic,fact},[convert,max,fixed,rate])=>{
  const n=input('현재 전체 소환체 수');
  mechanic('wicked-count',n,'현재 전체 소환체 수','기');
  mechanic('magus-erosion',n*rate,'마령의 추가 부식 대미지');
  mechanic('magus-convert',convert,'마령의 물리·원소 부식 전환율');
  mechanic('magus-map',max,'마령 최대 수량 증가','기');
  mechanic('magus-basic-only',fixed,'해당 스킬 소환 수량','기');
});

rule("Split_Shot_Rapid_Advance_Noble", [
  "@ becomes a Channeled Skill, which continuously fires Projectiles at enemies within a certain area, with the number of Projectiles fired each time equal to the skill's Projectile Quantity. Max channeled stacks: #",
  "+# % additional damage for @ for every +# to additional Max Channeled Stacks, stacking up to # time(s)",
  "-# % Movement Speed while channeling @",
], ({input,mechanic,effect},[max,rate,step,cap])=>{
  const bonus=input('최대 채널링 중첩 증가량',100);
  effect(rate*Math.min(cap,Math.floor(bonus/step)));
  mechanic('split-channel',max+bonus,'최대 채널링 중첩','회');
  mechanic('split-volleys',input('채널링 중 초당 발사 횟수 (보정 후)',1000,undefined,undefined,false),'초당 발사','회');
});

rule("Haunt",[
  "+# Shadow Quantity for @",
],({mechanic},[quantity])=>{
  mechanic('extra-shadows',quantity,'추가 그림자 수','개');
});
rule("Projectile_Split", [
  "When casting @, +# % chance to +# Split Quantity for that cast",
], ({fact,mechanic},[chance,qty])=>{
  fact('시전당 추가 분열 수 기댓값',chance*qty/100,'개');
  mechanic('split-proc-chance',chance,'분열 확률');
});

rule("Turmoil_Burst", [
  "Inflicts Turmoil on enemies within a certain area around the target when @ cast by Spell Burst hits. Interval: # s",
  "+# % Turmoil Effect for each stack of Spell Burst consumed recently",
  "+# % Turmoil Radius for each stack of Spell Burst consumed recently",
  "Max stacks: #",
], ({input,fact,flag,mechanic},[interval,rate,radius,max])=>{
  const n=input('약화에 적용된 매직 버스트 중첩 (미적용 시 0)',max);
  mechanic('turmoil-interval',interval,'재발동 간격','초');
  if(n>0){
    // 11920 is the skill-specific debuff. 11921 changes its effect.
    const on=flag('매직 버스트 적중으로 대상에게 6초 약화 적용 중');
    mechanic('turmoil-taken',on*17*(1+n*rate/100),'이 스킬로 받는 추가 대미지');
  }
  fact('효과 증가',n*rate);
  fact('반경 증가',n*radius);
});

rule("Psionic_Missile_Convergence_Noble", [
  "Projectiles fired by @ always land together",
  "+# % additional damage for subsequent projectile explosions in the same skill cast for each projectile fired by @, up to # time(s)",
], ({mechanic},[rate,cap])=>{
  mechanic('subsequent-more',rate,'발사한 투사체당 후속 폭발 추가 대미지');
  mechanic('subsequent-cap',cap,'적용 상한','개');
});

rule("Psionic_Missile_Shockwave_Magnificent", [
  "+# % Skill Area for subsequent projectile explosions in the same skill cast for each projectile fired by @",
], ({fact},[rate])=>{
  fact('투사체당 후속 폭발 추가 범위',rate);
});

rule("Ring_of_Blades_Strength_in_Numbers_Noble", [
  "When @ generates a Projectile, it generates additional Projectiles for up to # Minions, but each Minion can only have up to # Projectiles",
], ({input,fact},[count,cap])=>{
  fact('생성 가능한 투사체 상한',Math.min(count,input('적용 소환체 수'))*cap,'개');
});

rule("Summon_Spider_Tank_Focus_Fire_Noble", [
  "When casting Dark Gate , makes Minions summoned by @ prioritize attacking an enemy with the highest rarity within # m",
  "When casting Dark Gate , Minions summoned by @ gain a buff for # s",
  "While the buff is active, # % additional Attack Speed for Minions summoned by @ for every # Command the summoner has, stacking up to # time(s)",
  "While the buff is active, # % additional damage for Minions summoned by @ for every # Command the summoner has, stacking up to # time(s)",
], ({mechanic,input,state},[distance,duration,speed,step,speedCap,rate,per,cap])=>{
  const active=input('어둠의 문 시전 후 '+duration+'초 이내',1,yesNo);
  mechanic('tank-attack-speed',speed*active*speedBasis(state,'블레이드 샷 공격')/step,'공격 횟수에 적용할 통솔당 추가 속도');
  mechanic('tank-speed-cap',speedCap*step,'공격 속도에 반영할 통솔 상한','');
  mechanic('tank-damage',rate*active/per,'버프 중 통솔당 추가 대미지');
  mechanic('tank-cap',cap*per,'버프 적용 통솔 상한','');
});

rule("Cataclysm", [
  "When @ deals Damage Over Time, it inflicts # Affliction on the enemy. Effect Cooldown: # s",
  "Affliction grants an additional +# % effect to @",
], ({effect,mechanic,fact,build,block},[gain,seconds,rate])=>{
  mechanic('support-affliction-effect',rate,'해당 스킬 추가 심화 효과');
  fact(seconds+'초 간격 심화 부여',gain,'');
  if(theaCombatEnabled(build))block('시간에 따른 심화 부여 간격 미지원');
});

rule("Dual_Onslaught", [
  "+# % Attack and Cast Speed for every #st cast of @",
  "+# % additional damage and +# % Skill Area for every #nd cast of @",
  "While Dual Wielding :",
], ({state,effect,fact,mechanic},[speed,first,rate,area,second])=>{
  const mode=state('쌍수 시전 순서',['쌍수 아님','첫 번째','두 번째']);
  mechanic('dual-step',mode,'선택한 시전 순서','');
  mechanic('dual-step-speed',mode===first?speed:0,'공격·시전 속도');
  effect(mode===second?rate:0);
  fact('스킬 범위',mode===second?area:0);
});

rule("Thunder_Core_Lightning_Lasso_Noble", [
  "@ cannot Jump, launches # bolt(s) of lightning in its base state, and launches # additional bolt of lightning at Numbed enemies within #m nearby, up to # bolts of lightning",
], ({input,mechanic},[base,qty,distance,cap])=>{
  mechanic('no-jump-bolts',base+Math.min(cap,input(distance+'m 이내 마취된 적 수')*qty),'번개 발사 수','개');
});

rule("Thundercloud_Thunderous_Blow_Noble", [
  "All units within @'s area gains a buff: Inflicts # stacks of Numbed on hit. The effect has a #s Interval for each target",
], ({fact,mechanic},[count,seconds])=>{
  mechanic('cloud-numbed',count,'대상별 '+seconds+'초 간격 마취','중첩');
});

rule("Rising_Evil", [
  "# % additional Deterioration Damage for @",
  "There is a # % chance for @ to inflict # additional stack(s) of Deterioration while having Profane",
], ({flag,mechanic,percent},[rate,chance,qty])=>{
  mechanic('deterioration-more',rate,'추가 악화 대미지');
  const count=percent('적중당 평균 악화 부여 수 (이 보조 제외)',99);
  mechanic('deterioration-count',count,'평균 악화 부여','회');
  const active=flag('악령 보유 중');
  mechanic('profane',active,'악령 적용','');
  mechanic('deterioration-extra',qty*chance*active/100,'적중당 추가 악화 기댓값','회');
});

rule("Savage_Growth", [
  "Gains a buff when Minions summoned by @ cast skills # time(s). Lasts # s. You will not receive another buff while the buff is active",
  "While a buff is active, Spirit Magi +# initial Growth . The buff will reduce to +# in #s",
  "# % additional damage for every # point(s) of Growth Minions summoned by @ have",
], ({mechanic,fact},[uses,seconds,initial,end,decay,rate,step])=>{
  mechanic('magus-growth',rate/step,'현재 성장치당 소환체 추가 대미지');
  fact('버프 시작 성장치',initial,'');
  fact('버프 종료 직전 성장치',end,'');
});

rule("Charged_Pummel_Drastic_Shift_Magnificent", [
  "+# % additional damage and +#% additional Skill Area for the Electric Field per channeled stack when @ consumes Demolisher Charge, but Pummel Damage no longer additionally increases",
], ({mechanic,fact},[rate,area])=>{
  mechanic('field-transfer',rate,'중첩당 전기장 추가 대미지');
  fact('중첩당 전기장 범위 증가',area);
});

rule("Inexhaustible_Barrage_Bombard_Magnificent", [
  "For every Barrage wave, +# Projectile Quantity for @ when using a gun",
  "+# % Projectile Size for @ when using a cannon",
  "+# % damage increase per wave for @ when using a cannon",
  "+# % additional damage for @ when using a cannon",
], ({fact,build,block},[extra,size,rate,more])=>{
  const type=seasonFirearmType(build);
  if(type==='gun'){
    fact('총 사용 시 웨이브당 투사체 증가',extra,'개');
  }else{
    fact('화포 사용 시 투사체 크기',size);
    fact('화포 웨이브당 대미지 증가',rate);
    fact('화포 사용 시 추가 대미지',more);
    block(type==='cannon'?'화포의 웨이브별 적중 대미지 미지원':'장착 무기의 종류를 확인하세요.');
  }
});

rule("Resilient", [
  "Restores # % Max Life when taking a severe injury while @ lasts. Interval: # s",
], ({mechanic,fact},[rate,seconds])=>{
  mechanic('on-injury-recovery',rate,'중상 시 최대 HP 회복');
  fact('회복 간격',seconds,'초');
});

rule("Spectral_Slash_Detonation_Magnificent", [
  "When @'s Clones defeat an enemy, there is a # % chance to cause an Explosion, dealing # % Hit Damage",
], ({flag,fact,mechanic,input,block},[chance,rate])=>{
  fact('분신 처치 시 폭발 확률',chance);
  fact('폭발 적중 대미지 비율',rate);
  if(flag('다른 적을 처치한 분신의 폭발도 대상에 닿음')===1){
    const count=input('피니시 한 번에 대상에 닿은 처치 폭발 수 (발동 후 실측)',1000);
    const groups=count>1?input('그중 산탄 감쇠를 받지 않은 첫 적중 수',count):count;
    if(!(count>0&&groups>0))block('처치 폭발 수와 그중 첫 적중 수를 확인하세요.',!count?1:2);
    mechanic('spectral-bombs',count,'처치 폭발 적중','회');
    mechanic('spectral-groups',groups,'처치 폭발 첫 적중','회');
  }
});

rule("Spectral_Slash_Legion_Noble", [
  "@'s Combo Finisher generates # additional Clone for each enemy within # m, up to #",
], ({input,mechanic},[gain,distance,limit])=>{
  mechanic('spectral-extra',Math.min(limit,input(distance+'m 내 적 수')*gain),'생성 가능한 추가 분신','기');
});

rule("Scorching_Beam_Immolate_Noble", [
  "+# Max Channeled Stacks for @",
  "No explosions will be generated at max channeled stacks. Instead, the skill generates # explosion for every # channeled stack(s) it gains. The explosions generated by this skill cause Self-Destruct",
], ({input,mechanic,state,block},[extra,count,step])=>{
  const max=5+extra;
  mechanic('immolate-max',max,'최대 채널링 중첩','회');
  const n=input('한 번에 획득한 채널링 중첩 수',max);
  if(n===0)block('자폭 횟수를 계산할 채널링 중첩을 1 이상으로 선택하세요.',0);
  const generated=count*Math.floor(n/step);
  mechanic('immolate-stacks',n,'채널링 중첩','회');
  mechanic('immolate-explosions',generated,'폭발과 자폭 횟수','회');
  mechanic('immolate-order',state('광선과 폭발이 함께 닿을 때 첫 적중',['광선','폭발']),'폭발 선적중','');
});

rule("Still_Charge", [
  "+# % additional damage for the next supported skill after standing still",
  "After standing still, gains Still Momentum when casting @",
  "Loses Still Momentum upon moving if active, and +# % Movement Speed",
  "This effect lasts until @'s Demolisher Charge is fully restored",
], ({effect,mechanic,flag},[rate,speed])=>{
  effect(rate*flag('정지 후 다음 공격 보너스 적용 중'));
  mechanic('movement-speed',speed*flag('이동 후 속도 버프 적용 중'),'이동 속도');
});

rule("Charge", [
  "When casting @, gains a buff",
  "Buffs grant +# % Warcry Cast Speed for the next Warcry",
], ({flag,mechanic},[speed])=>{
  mechanic('next-warcry-speed',speed*flag('다음 함성 버프 적용 중'),'다음 함성 시전 속도 증가');
});

rule("Ghost_Blade_Einherjar_Eruption_Noble", [
  "When a Sentry deployed by @ casts a skill, +# % chance for that cast's Multistrike Count to reach the max",
], ({mechanic},[rate])=>{
  mechanic('ghost-maximum',rate,'시전별 최대 카운팅 도달 확률');
});

rule("Tendonslicer", [
  "When @ deals damage, there is a # % chance to inflict a debuff: +# % damage taken by the enemy from @ for # s",
], ({flag,fact,mechanic},[chance,rate,seconds])=>{
  mechanic('local-damage-taken',rate*flag(seconds+'초 디버프 적용 중'),'해당 스킬로 받는 대미지 증가');
  fact('부여 확률',chance);
});

rule("Berserking_Blade_Decimate_Noble", [
  "When @ hits, a target that has less than # % Life is considered to have Low Life",
], ({fact},[hp])=>{
  fact('낮은 HP 판정 기준 미만',hp);
});

rule("Marked_Rain_of_Arrows_Threads_of_Arrows_Noble", [
  "When using @, there is a chance to double the Projectile Quantity. This chance is equal to the Critical Strike Chance of @",
], ({mechanic,input})=>{
  mechanic('rain-double',input('투사체 수량이 두 배가 됐을 때 대상에 닿는 폭발 화살 수',10),'두 배일 때 폭발 화살 적중 수','개');
});

rule("Harvest_Time", [
  "Minions summoned by @ prepare the Empower Skill every # s",
  "When Minions summoned by @ are at Stage # or higher, +# % chance to use an Enhanced Skill",
  "When Minions summoned by @ are at Stage # or higher, +# % additional Empower Duration for them",
  "When Minions summoned by @ are at Stage # or higher and Empowered, # % additional damage for them",
], ({input,flag,fact,effect},[seconds,stage,prob,threshold,duration,minStage,rate])=>{
  const n=input('마령 단계',5);
  const empowered=flag('강화 상태');
  fact('강화 스킬 확률 증가',n>=stage?prob:0);
  fact('강화 지속 시간 증가',n>=threshold?duration:0);
  effect(n>=minStage?rate*empowered:0,minion);
  fact('자극 스킬 준비 간격',seconds,'초');
});

rule("Frost_Terra_Winters_Bite_Noble", [
  "The Terra spawned by @ inflicts a debuff on enemies on it, making them take +#% additional Cold Damage. When casting this skill, each stack of Terra Charge makes the debuff effect additionally +# % , stacking up to # stacks, but no longer additionally increases this skill's damage",
], ({mechanic,flag},[base,rate,max])=>{
  mechanic('winter-bite',base*flag('대상이 이 스킬의 대지 위에 있음'),'대지 위 적이 받는 추가 냉기 대미지');
  mechanic('winter-increment',rate,'대지 충전당 효과 증가');
  mechanic('winter-limit',max,'대지 충전 효과 상한','중첩');
});

rule("Summon_Grim_Phantom_Shriek_Noble", [
  "When casting Dark Gate , Minions summoned by @ gain a buff for # s",
  "While the buff is active, +# base damage coefficient for subsequent effects of Shotgun Effect for High Energy Beam of Minions summoned by @",
  "While the buff is active, +# additional damage for Minions summoned by @",
], ({flag,input,effect,mechanic},[seconds,coeff,damageValue])=>{
  const active=flag('어둠의 문 시전 후 '+seconds+'초 이내');
  if(active===1){
    // Buff 11120: 5719 is additional damage. 2006262 changes only the
    // retained shotgun percentage, not the first hit or the light cannon.
    effect(damageValue,minion);
    mechanic('phantom-volley',coeff,'후속 산탄 기본 계수 증가','%p');
    mechanic('phantom-rays',input('일제 사격 한 번에 같은 대상에 닿는 광선 수',100),'일제 사격 적중 수','회');
  }
});

rule("Summon_Grim_Phantom_Flicker_Noble", [
  "The Interval for @ to automatically summon Minions is affected by Cooldown Recovery Speed",
  "When a Minion summoned by @ activates Self-Destruct Protocol , it Blinks to the enemy instead of charging",
  "For every #m that Minions summoned by @ Blink, +# % additional damage for the activated Self-Destruct Protocol",
], ({input,mechanic,percent},[step,rate])=>{
  mechanic('destruct-more',rate*Math.floor(input('점멸한 거리 (m)')/step),'자폭 추가 대미지');
  mechanic('destruct-rate',percent('한 마리당 점멸 자폭이 대상에 닿는 횟수 (초당)',1000),'초당 자폭','회');
});

rule("Serpent_Beam_Barrage_Magnificent", [
  "+# % chance for the Combo Finisher of @ to fire an additional beam per +# Beam(s) (guaranteed to fire multiple beams when above #%)",
], ({input,mechanic,fact},[rate,step])=>{
  const chance=Math.floor(input('추가 광선 수')/step)*rate;
  fact('추가 광선 확률',chance);
  // Only confirmed same-target hits are counted. No automatic shotgun estimate.
  const contacts=input('피니시마다 같은 대상에 적중한 추가 광선 수',Math.ceil(chance/100)||0);
  mechanic('beam-contacts',contacts,'피니시 추가 광선 적중','회');
});

rule("Flame_Slash_Immediate_Threat_Magnificent", [
  "@ deals more damage to enemies that are closer within # m, dealing up to +# % additional damage to enemies within # m",
], ({fact,state,effect,percent,block},[max,rate,threshold])=>{
  const distance=state('적중 대상과의 거리',[threshold+'m 이내',threshold+'m 초과 '+max+'m 미만',max+'m 이상']);
  if(distance===1){
    const meters=percent('적중 시 적과의 거리 (m)',max);
    if(meters<=threshold||meters>=max)block(threshold+'m 초과 '+max+'m 미만의 거리를 입력하세요.',1);
    // SS14 affix 754814272, action 136. Start at the edge, cap at the inner radius.
    else effect(rate*(max-meters)/(max-threshold));
  }
  if(distance===0)effect(rate);
  fact(threshold+'m 이내 최대 추가 대미지',rate);
});

rule("Flame_Core_Lone_Vanguard_Magnificent", [
  "@ can only deploy # Sentry(ies)",
  "For every +# Max Sentry Quantity, +# % additional Hit Damage for @ (Sentry Skills have +# Max Sentry Quantity by default)",
  "+# % Physique for Sentries deployed by @",
  "Damage dealt by Sentries deployed by @ is additionally increased based on the distance between them and the enemy, up to +# % additional damage to enemies in proximity",
], ({input,flag,block,effect},[qty,step,rate,base,size,cap])=>{
  effect(rate*Math.floor(input('기본 수량 외 최대 보초병 수 증가량')/step),hit);
  if(flag('근거리 최대 배율 적용'))effect(cap);
  else block('근거리 최대 배율에 이르기 전 거리 보간은 미지원입니다.');
});

rule("Flame_Focus_Kindling_Magnificent", [
  "@ gains # Focus Pts upon defeating an enemy. Interval: # s",
], ({record,mechanic,block},[gain,interval])=>{
  const extra=record.detail.match(/\+([\d.]+) % additional damage for the explosions generated when the supported skill defeats an enemy/u);
  if(!extra)return block('주입으로 처치한 적의 폭발 배율 미확인');
  mechanic('flame-kill-bonus',+extra[1],'이 스킬로 처치한 적의 폭발 추가 대미지');
  mechanic('flame-kill-gain',gain,'처치 시 주입 수치','');
  mechanic('flame-kill-interval',interval,'처치 시 획득 간격','초');
});

rule("Electric_Punishment", [
  "@ deals +# % additional damage to Numbed enemies. For every stack of Numbed the enemy has, @ deals +# % additional damage",
], ({effect,input,build,block},[base,per])=>{
  const n=input('대상 마취 중첩 수',SS14_THEA_COMBAT.numbed.maxStacks,undefined,fixedNumbedStacks(build));
  if(theaCombatEnabled(build))block('실시간 마취 중첩별 전기 충격 배율 계산 미지원');
  else if(n>0){effect(base);effect(per*n);}
  else if(n===0)effect(0);
});

rule("Target_Projection", [
  "Inflicts Enhanced Mark when @ hits",
  "@ deals # % additional damage to Marked enemies",
], ({mechanic,effect,state},[rate])=>{
  const status=state('적중 직전 대상의 표식',['없음','일반 표식','강화 표식 (3초)']);
  effect(status>0?rate:0);
  mechanic('enhanced-mark',status,'적중 직전 표식 단계','');
});

rule("Recklessness", [
  "# % of current Life will be consumed when @ is cast",
  "# % additional damage for @ for every # % Life lost, up to +# %",
], ({effect,mechanic,percent},[cost,rate,step,cap])=>{
  effect(Math.min(cap,rate*Math.floor(percent('시전 시점 잃은 HP (%)',100)/step)));
  mechanic('current-hp-cost',cost*percent('소모 직전 현재 HP 비율 (%)',100)/100,'시전당 최대 HP 대비 소모');
});

rule("Magic_Dash", [
  "Gains a # s buff after casting @",
], ({mechanic},[seconds])=>{
  mechanic('mobility-buff',seconds,'시전 후 버프 지속 시간','초');
});

rule("Scattershot_Beam", [
  "+# additional Beams for the supported Beam Skill",
], (api,[n])=>{
  const {mechanic,input}=api;
  if(input('같은 대상에 닿는 추가 광선 수',n)>0)confirmBeamOverlap(api);
  mechanic('wilting-extra-beam',n,'추가 광선 수','개');
});

rule("Refracted_Prism", [
  "+# additional refractions for the supported Beam Skill",
], (api,[n])=>{
  const {mechanic,input}=api;
  if(input('같은 대상에 닿는 추가 굴절 수',n)>0)confirmBeamOverlap(api);
  mechanic('refractions',n,'추가 굴절 횟수','회');
});

function confirmBeamOverlap({state,build,rowIndex,block,mechanic}){
  if(build?.skills?.active?.[rowIndex]?.skillId!=='skills-tlidb-com-cn-wilting-beam'){
    block(UNVERIFIED_SUPPORT+'이 광선의 재적중 감쇠 미확인');
    return;
  }
  const single=state('겹친 시간의 지속 대미지',['한 번만 적용된 유지율 입력','중첩 또는 확인하지 못함']);
  if(single===1)block(UNVERIFIED_SUPPORT+'여러 광선의 지속 대미지 중첩 미확인');
  if(single===0)mechanic('wilting-shared-dot',1,'같은 대상의 지속 대미지','회');
}

rule("Melee_Knockback", [
  "+# % Knockback distance for @",
], ({mechanic},[rate])=>{
  mechanic('knockback-distance',rate,'넉백 거리');
});

rule("Ice_Focus_Shattered_Ice_Magnificent", [
  "+# % additional Focus Pts consumed for @",
], ({mechanic},[rate])=>{
  mechanic('focus-consumption',rate,'추가 주입 수치 소모량');
});

rule("Thunder_Spike_Tremble_Noble", [
  "@ gains a buff on Critical Strike: +# % Numbed Effect for # s",
], ({flag,mechanic},[rate,duration])=>{
  mechanic('spike-numbed',rate*flag('크리티컬 후 '+duration+'초 이내'),'마취 효과');
});

rule("Multifaceted_Guard", [
  "+# Max Sentries that can be deployed at the same time by @",
  "-# % additional Sentry Start Time for @",
], ({fact,mechanic},[n,rate])=>{
  mechanic('sentry-limit',n,'최대 보초병 수 증가','기');
  fact('추가 기동 시간',-rate);
});

rule("Modularization_Compress_Noble", [
  "-# % Physique for Minions summoned by @",
  "+# % Aggressiveness for Minions summoned by @",
], ({mechanic},[size,aggression])=>{
  mechanic('minion-size',-size,'소환체 크기');
  mechanic('minion-aggression',aggression,'소환체 공격성');
});

rule("Savage_Charge_Infuriate_Magnificent", [
  "# % of the bonus to @'s Attack Speed is also applied to Demolisher Charge Restoration Speed",
], ({percent,fact},[rate])=>{
  fact('충전 회복 속도 보너스',percent('공격 속도 증가량 (%)')*rate/100);
});

rule("Crescent_Slash_Raid_Magnificent", [
  "+# % additional Attack Speed for the Combo Starter of @",
  "-# % additional Attack Speed for the Combo Finisher of @",
  "+# % additional Hit Damage for the Combo Finisher of @",
], ({mechanic},[s,f,v])=>{
  mechanic('starter-speed-more',s,'콤보 시작기 추가 공격 속도');
  mechanic('finisher-speed-more',-f,'콤보 피니시 추가 공격 속도');
  mechanic('finisher-hit-more',v,'피니시 추가 적중 대미지');
});

rule("Summon_Rock_Magus_Unyielding_Magnificent", [
  "Origin of Spirit Magus provided by @ gains an additional effect: +# % Armor Effective Rate against non-Physical Damage",
], ({mechanic},[rate])=>{
  mechanic('origin-armor',rate,'근원의 비물리 대미지 아머 적용률');
});

rule("Summon_Thunder_Magus_Agility_Noble", [
  "-# s to the Strike Interval for the Ultimate of Minions summoned by @",
], ({fact},[interval])=>{
  fact('궁극기 공격 간격',-interval,'초');
});

rule("Summon_Thunder_Magus_Lightning_Ward_Magnificent", [
  "Origin of Spirit Magus provided by @ gains an additional effect: +# % Max Lightning Resistance",
], ({mechanic},[rate])=>{
  mechanic('origin-resistance',rate,'근원 최대 번개 저항');
});

rule("Summon_Thunder_Magus_Continuation_Magnificent", [
  "+# % Projectile Flight Duration for Minions summoned by @",
], ({mechanic},[rate])=>{
  mechanic('minion-projectile-duration',rate,'소환체 투사체 비행 지속 시간');
});

rule("Sentry_Modification", [
  "+# Sentries that can be deployed at a time by @",
  "+# % additional Cast Frequency for Sentries deployed by @",
], ({fact,mechanic},[n,speed])=>{
  fact('동시 설치 수 증가',n,'명');
  mechanic('sentry-frequency',speed,'추가 시전 빈도');
});

rule("Improved_Corrosion", [
  "# % chance for @ to inflict # additional stacks of Wilt",
], ({mechanic},[rate,n])=>{
  mechanic('wilt-extra-chance',rate,'몰락 '+n+'회 추가 부여 확률');
  mechanic('wilt-extra-stacks',n,'추가 몰락','중첩');
});

rule("Blizzard_Hail_Magnificent", [
  "+# total waves for @",
], ({mechanic},[n])=>{
  mechanic('extra-waves',n,'추가 웨이브','회');
});

rule("Channel_Preparation", [
  "+# to the Min Channeled Stacks for @",
], ({mechanic},[n])=>{
  mechanic('min-channel',n,'최소 채널링 중첩 증가','회');
});

rule("Quick_Return", [
  "+# % Demolisher Charge Restoration Speed for @",
], ({mechanic},[rate])=>{
  mechanic('demolisher-recovery',rate,'충전 회복 속도');
});

rule("Hounds_Fangs_Pounce_Noble", [
  "+# % additional Damage for Massive Fangs against Elites",
], ({flag,mechanic},[rate])=>{
  mechanic('fang-elite',rate*flag('강적 대상'),'대형 송곳니 추가 대미지');
});

rule("Summon_Frost_Magus_Cold_Ward_Magnificent", [
  "Origin of Spirit Magus provided by @ gains an additional effect: +# % Max Cold Resistance",
], ({mechanic},[rate])=>{
  mechanic('origin-resistance',rate,'근원 최대 냉기 저항');
});

rule("Acuteness_Focus_Sharpening_Magnificent", [
  "+# % additional Focus Speed for @",
], ({fact},[rate])=>{
  fact('주입 속도',rate);
});

rule("Protection_Field", [
  "Transfers # % of damage taken to the Minions summoned by @",
], ({mechanic},[rate])=>{
  mechanic('minion-transfer',rate,'소환체에 전이하는 대미지');
});

rule("Instant_restoration", [
  "-# % additional Restoration Effect from @",
], ({effect,mechanic},[loss])=>{
  mechanic('instant-restoration',-loss,'추가 회복 효과');
});

rule("Preparation", [
  "Prepares @ every # s",
], ({mechanic},[seconds])=>{
  mechanic('prepare-cast',seconds,'준비 주기','초');
});

rule("Hyper_Metabolism", [
  "@ gains # Charging Progress every second.",
], ({fact},[gain])=>{
  fact('초당 충전 진행도',gain,'');
});

rule("Channeled_Depths", [
  "+# Max Channeled Stacks for @",
], ({mechanic},[n])=>{
  mechanic('max-channel',n,'최대 채널링 중첩 증가','회');
});

rule("Shackles_of_Malice_Mutual_Destruction_Noble", [
  "# % of the Elemental Resistance Penetration of @ is also applied to Erosion Resistance Penetration",
], ({mechanic},[rate])=>{
  mechanic('curse-penetration',rate,'부식 저항 관통에 반영할 원소 관통 비율');
});

rule("Charged_Pummel_Electric_Charge_Noble", [
  "+# Max Electric Field Quantity for @",
], ({fact},[n])=>{
  fact('최대 개수 증가',n,'개');
});

rule("Hammer_of_Ash_Upheaval_Magnificent", [
  "+# % base radius for the explosions of @'s Projectiles",
  "+# % additional Hit Damage for the explosions of @'s Projectiles",
], ({fact,mechanic},[radius,rate])=>{
  fact('폭발 기본 반경',radius);
  mechanic('hammer-more',rate,'폭발 추가 적중 대미지');
});

rule("Hammer_of_Ash_Quickfire_Noble", [
  "Ember Projectiles leave a burning Terra on the ground after exploding. The effective speed of Ignite increases by # % for enemies on the burning Terra",
], (api,[rate])=>{
  const {state,mechanic,fact,block,build,rowIndex}=api;
  // Retain the original outside/inside and no/yes values. The field sets
  // effective speed on the target. It grants neither a base nor a chance.
  const area=state('적의 연소 영역 위치',['영역 밖','영역 안 유지','점화 도중 진입·이탈',
    '같은 시전자의 동일한 영역 중첩 유지','서로 다른 출처의 영역 중첩']);
  const linked=build?.skills?.active?.[rowIndex]?.supports?.some((s,index)=>{
    if(s?.supportId==='supports-tlidb-com-cn-enhanced-ailment'){
      const c=build.ss14Inputs?.supports?.[rowIndex+':'+index]?.conditions;
      return c?.['snapshot-1000']===1||c?.['snapshot-1000']===2&&[2,4,5,6].includes(c['snapshot-1001']);
    }
    return ['supports-ss14-current-hammer-of-ash-rekindle-magnificent',
      'supports-tlidb-com-cn-additional-ignite','supports-ss14-current-blazing-scorch'].includes(s?.supportId);
  });
  const ignited=state('대상이 점화 상태',['아니요',linked?'예 · 연결된 점화 사용':'예 · 엠버 해머에서 입력','예 · 다른 스킬의 점화 사용']);
  if(!Number.isFinite(area)||!Number.isFinite(ignited))return;
  if(!ignited){
    mechanic('quickfire-no-ignite',0,'점화 적용 속도');
    return;
  }
  if(area===2){
    block(UNVERIFIED_SUPPORT+'점화 도중 연소 영역을 드나들 때 남은 시간의 변경 순서 미확인',0);
    return;
  }
  if(area===4){
    block(UNVERIFIED_SUPPORT+'서로 다른 출처의 급화 영역 적용 순서 미확인',0);
    return;
  }
  // SS14 buff 11060_0, layer 1, per-source limit 1, rule 4 retains
  // the active effect. This only covers uninterrupted, identical areas.
  if(area===3)fact('중첩 시 적용되는 급화 영역',1,'개');
  const speed=area===1||area===3?rate:0;
  mechanic('quickfire-speed',speed,'점화 적용 속도');
  const seconds=cardHelp(710).seconds;
  fact('점화 시간 (기본 '+seconds+'초)',seconds/(1+speed/100),'초');
  if(ignited===1&&!linked&&readStatus(api,'ignite',2)===0)
    block('점화 상태일 때는 실제 점화 유지율을 0보다 크게 입력하세요.','snapshot-2004');
});

rule("Burning_Shot_Combustion_Magnificent", [
  "+# % Projectile Size for @",
  "+# % additional Ignite Duration for @",
], ({mechanic,fact},[size,duration])=>{
  fact('투사체 크기',size);
  mechanic('burn-duration',duration,'점화 추가 지속 시간');
});

rule("Elemental_Duo", [
  "+# to Max Summonable Minions for @",
], ({mechanic},[gain])=>{
  mechanic('summon-limit',gain,'최대 소환 수 증가','기');
});

rule("Emergency_restoration", [
  "+# % Restoration effect at Low Life for @",
  "+# % Restoration Effect for @ at Low Mana",
], ({input,mechanic},[life,mana])=>{
  const low=input('현재 자원 상태',3,[[0,'일반'],[1,'낮은 HP'],[2,'낮은 MP'],[3,'낮은 HP와 MP']]);
  mechanic('tonic-effect',((low&1)?life:0)+((low&2)?mana:0),'회복 효과');
});

rule("Enhanced_Ailment", [
  "+# % chance for @ to inflict Damaging Ailments",
], (api,[rate])=>{
  const {mechanic,state,block,build}=api;
  const scope=state('대미지형 상태 이상 구성',['기본 대미지 없음','주력 점화만 적용','상태 이상 선택']);
  const ignite=theaCombatEnabled(build)&&build.ss14Inputs.theaEvents.igniteEnabled===1;
  if(scope===2){
    const selected=state('적용한 상태 이상',['외상','몰락','점화','외상·몰락','외상·점화','몰락·점화','외상·몰락·점화']);
    const mask=[1,2,4,3,5,6,7][selected];
    for(const [bit,kind,pos] of [[1,'trauma',2],[2,'wilt',5],[4,'ignite',8]])if(mask&bit)readStatus(api,kind,pos);
  }
  if(scope===1&&!ignite)readStatus(api,'ignite',1);
  if(scope!==1&&ignite)block('점화 계산 중에는 주력 점화만 적용을 선택하세요.',0);
  mechanic('damaging-ailment-chance',rate,'대미지형 상태 이상 확률 증가');
});

rule("Precise_Harmony", [
  "Gains immunity to Elemental Ailment for # s after casting @",
], ({mechanic},[duration])=>{
  mechanic('elemental-immunity',duration,'시전 후 원소 상태 이상 면역','초');
});

rule("Precise_Protection_Field", [
  "Transfers # % of damage taken to the Minions summoned by @",
  "Minions summoned by @ Taunt nearby enemies every # s.",
], ({mechanic},[rate,delay])=>{
  mechanic('minion-transfer',rate,'소환체에 전이하는 대미지');
  mechanic('taunt-interval',delay,'도발 간격','초');
});

rule("Precise_Superpower", [
  "+# % Origin of Spirit Magus effect for @",
], ({mechanic},[rate])=>{
  mechanic('magus-origin',rate,'마령의 근원 효과 증가');
});

rule("Precise_Purify", [
  "Gains immunity to Wilt and Trauma for # s after casting @",
], ({mechanic},[duration])=>{
  mechanic('ailment-immunity',duration,'시전 후 몰락·외상 면역','초');
});

rule("Precise_Focus_Buff", [
  "+# % buff effect for @",
], ({mechanic},[rate])=>{
  mechanic('focus-buff',rate,'버프 효과 증가');
});

rule("Focus_Acceleration", [
  "+# % Focus Speed for @",
], ({mechanic},[rate])=>{
  mechanic('focus-speed',rate,'주입 속도 증가');
});

rule("Focus_Buff", [
  "+# % buff effect for @",
], ({mechanic},[rate])=>{
  mechanic('focus-buff',rate,'버프 효과 증가');
});

rule("Ground_Divide", [
  "+# Max Terra Charge stacks for @",
  "+# % Terra Charge Restoration Speed for @",
], ({fact,mechanic},[n,rate])=>{
  mechanic('terra-charge-limit',n,'최대 영역 충전 증가','중첩');
  fact('영역 충전 회복 속도',rate);
});

rule("Focused_Slash_Fervor_Noble", [
  "@'s Steep Strike consumes # Fervor Rating to make the skill deal +# % additional damage",
], ({flag,mechanic},[cost,rate])=>{
  mechanic('consume-fervor',rate*flag('전의 '+cost+' 소모'),'슬래시 추가 대미지');
});

rule("Corrosive_Throw_Swift_Strike_Noble", [
  "Buffs gained from Multistrikes of @ also +# % additional Attack Speed for @",
  "Buffs gained from Multistrikes of @ also +# % additional damage for @",
], ({mechanic},[speed,rate])=>{
  mechanic('throw-speed',speed,'중첩당 추가 공격 속도');
  mechanic('throw-damage',rate,'중첩당 추가 대미지');
});

rule("Bombard_Fission_Noble", [
  "Enhances the next supported skill, doubling its Split Quantity. Cooldown: # s",
], ({input,fact},[cooldown])=>{
  const count=input('기본 분열 수');
  fact('강화된 다음 공격의 분열 수',count*2,'개');
  fact('쿨타임',cooldown,'초');
});

rule("Bombard_Smokescreen_Noble", [
  "After landing, @'s Projectiles create an area that lasts for # s",
  "Blinds all enemies within the area and inflicts a debuff on them",
  "@ deals +# % additional damage to debuffed enemies",
], ({effect,flag},[seconds,rate])=>{
  effect(rate*flag('대상에게 착지 후 '+seconds+'초 영역 디버프가 적용 중'));
});

rule("Berserking_Blade_Sweep_Magnificent", [
  "Doubles the skills buff stack upper limit. Each buff grants # % additional Skill Area for the skill",
], ({input,fact},[rate])=>{
  fact('스킬 범위',input('현재 버프 중첩 수',40)*rate);
});

rule("Berserking_Blade_Rampage_Noble", [
  "# % of the bonuses and additional bonuses to Skill Area is also applied to the skill's additional Steep Strike Damage",
], ({percent,mechanic},[rate])=>{
  mechanic('blade-area-more',percent('스킬 범위 증가량 (%)')*rate/100,'슬래시 대미지 증가');
});

rule("Frost_Spike_Offshoot_Magnificent", [
  "+# Max Frostbite Rating for # s after using @",
], ({mechanic,flag},[rating,seconds])=>{
  mechanic('max-frostbite',rating*flag('사용 후 '+seconds+'초 이내'),'최대 빙결 수치 증가','');
});

rule("Summon_Grim_Phantom_Undercurrent_Noble", [
  "+# Spell Burst upper limit for Minions summoned by @",
], ({mechanic,percent},[qty])=>{
  mechanic('phantom-burst-cap',qty,'소환체 매직 버스트 상한 증가','회');
  mechanic('phantom-burst',percent('한 마리당 매직 버스트로 추가 시전한 파멸의 페이저 (초당)',1000),'초당 추가 시전','회');
});

rule("Serpent_Beam_Torrent_Noble", [
  "-# % additional Hit Damage for the Combo Finisher of @",
], ({mechanic,flag,block,percent,state},[loss])=>{
  mechanic('finisher-hit-more',-loss,'콤보 피니시 추가 적중 대미지');
  if(flag('이번 피니시로 매직 버스트 발동')===1){
    const n=percent('피니시로 매직 버스트를 발동한 횟수 (초당)',1000);
    if(n===0)block('피니시로 발동한 매직 버스트 횟수를 입력하세요.',1);
    const points=state('재시전된 피니시의 콤보 포인트 보너스',['미적용 확인','동일하게 적용 확인','확인하지 못함']);
    if(points===2)block(UNVERIFIED_SUPPORT+'재시전 피니시의 콤보 포인트 계승 여부 미확인');
    mechanic('serpent-burst',n,'초당 매직 버스트 발동','회');
    mechanic('serpent-inherit',points,'재시전 시 콤보 포인트 적용','');
  }
});

rule("Flame_Jet_Furnace_Noble", [
  "+# erupted Fire Bomb(s) for @",
  "+# % Eruption Interval for @",
], ({mechanic},[n,rate])=>{
  mechanic('bomb-count',n,'추가 분출 수','개');
  mechanic('bomb-interval',rate,'추가 분출 간격');
});

rule("Flame_Core_Engage_Noble", [
  "Sentries deployed by @ can move, with their Movement Speed being equal to your Movement Speed",
  "Sentries deployed by @ gain -# % additional Movement Speed",
], ({mechanic},[loss])=>{
  mechanic('sentry-movement',-loss,'보초병 이동 속도');
});

rule("Finisher_Combo", [
  "-# % Attack Speed for @'s Combo Starter",
  "+# % additional Hit Damage for the Combo Finisher of @",
], ({mechanic},[loss,rate])=>{
  mechanic('starter-speed',-loss,'콤보 시작기 공격 속도');
  mechanic('finisher-hit-more',rate,'콤보 피니시 추가 적중 대미지');
});

rule("Recuperation", [
  "+# Combo Points gained from Combo Starters for @",
  "+# % Combo Finisher Amplification for @",
], ({mechanic},[points,rate])=>{
  mechanic('starter-points',points,'콤보 시작기 획득량 증가','포인트');
  mechanic('finisher-amplification',rate,'콤보 피니시 증폭');
});

rule("Arrow_Einherjar_Fellowship_Noble", [
  "-# % additional Cast Frequency for Sentries deployed by @",
], ({mechanic},[loss])=>{mechanic('arrow-frequency',-loss,'보초병 추가 시전 빈도');});

rule("Summon_Fire_Magus_Fire_Ward_Magnificent", [
  "Origin of Spirit Magus provided by @ gains an additional effect: +# % Max Fire Resistance",
], ({mechanic},[rate])=>{
  mechanic('origin-resistance',rate,'근원 최대 화염 저항');
});

rule("Howling_Gale_Headwind_Magnificent", [
  "+# % Knockback Chance for this skill. +# % additional damage taken by enemies recently knocked back by this skill",
], ({flag,fact,mechanic},[chance,rate])=>{
  fact('넉백 확률 증가',chance);
  mechanic('target-all-more',rate*flag('최근 이 스킬로 밀려난 대상'),'받는 추가 대미지');
});

rule("Groundshaker_Wrathful_Vault_Noble", [
  "@ is now cast when jumping forward and creates fissures upon landing. @ can no longer be triggered",
  "When there are no enemies within # m, @ cannot consume Demolisher Charge",
  "# % of the bonuses for Movement Speed is also applied to the additional Attack Speed of the skill, up to +# % additional Attack Speed",
], ({percent,effect,flag,mechanic},[distance,rate,max])=>{
  effect(Math.min(max,percent('이동 속도 보너스 (%)')*rate/100),'supported-skill-attack-speed');
  mechanic('vault-nearby',flag(distance+'m 안에 적이 있음'),'파괴 충전 소모 가능','');
});

rule("Thunder_Focus_Haste_Magnificent", [
  "-# Focus Pts required to trigger @",
], ({mechanic},[cost])=>{
  mechanic('focus-threshold',-cost,'발동에 필요한 주입 수치 변화','');
});

rule("Acuteness_Focus_Piercing_Agony_Magnificent", [
  "+# Max Focus Pts for @",
  "+# Focus Pts required to trigger @",
], ({fact},[gain,cost])=>{
  fact('최대 주입 수치 증가',gain,'');
  fact('발동에 필요한 주입 수치 증가',cost,'');
});

rule("Multistrike", [
  "+# % chance for @ to trigger Multistrike",
  "Multistrikes of @ deal # % increasing damage",
], ({mechanic},[chance,increment])=>{
  mechanic('multistrike-chance',chance,'연속 공격 확률 증가');
  mechanic('multistrike-increment',increment,'연속 공격 대미지 증가량');
});

rule("Inexhaustible_Barrage_Landslide_Noble", [
  "There is a # % chance to replenish # barrage wave after each barrage wave of @ while using a cannon",
  "The replenished barrage wave will not trigger this effect",
  "±# % additional damage for @ when using a cannon",
], ({fact,build,effect,block},[chance,count,rate])=>{
  const type=seasonFirearmType(build);
  if(!type)return block('장착 무기의 종류를 확인하세요.');
  fact('웨이브 보충 확률',type==='cannon'?chance:0);
  // The observed rate includes replenished waves. Never multiply it by the chance again.
  effect(type==='cannon'?rate:0);
});

rule("Summon_Fire_Magus_Wicked_Spirit_Noble", [
  "When a Minion summoned by @ triggers double casting, the skill +# % additional Critical Strike Damage for each casting",
], ({percent,mechanic},[rate])=>{
  mechanic('magus-double-crit',rate,'이중 시전 시 회당 크리티컬 대미지');
  // Keep this distinct from the old snapshot-1000 (raw cast count).
  mechanic('magus-double-share',percent('전체 기본기 적중 중 이중 시전 보너스 적용 비율 (%)',100),'이중 시전 적중 비율');
});

rule("Fallen_Star_Crush_Magnificent", [
  "When @ drops Comets, if Spell Burst is at max stacks, you can consume Spell Burst . +# % additional Hit Damage for this wave of Comets for each stack consumed",
], ({input,mechanic},[rate])=>{
  const stacks=input('해당 웨이브에 소모한 매직 버스트 중첩 수');
  mechanic('wave-stacks',stacks,'소모한 매직 버스트','중첩');
  mechanic('comet-burst',rate*stacks,'해당 웨이브 추가 적중 대미지');
});

rule("Tidewell_Torrent_Magnificent", [
  "When @ erupts Torrents, if Spell Burst is at max stacks, you can consume Spell Burst . +# % additional Hit Damage for these Torrents for each stack consumed",
], ({input,mechanic},[rate])=>{
  const n=input('분출 때마다 소모한 매직 버스트 중첩 수 (미소모 0)');
  mechanic('wave-stacks',n,'소모 중첩','개');
  mechanic('torrent-burst',rate*n,'급류 추가 적중 대미지');
});

rule("Storm_Field_Thunderclap_Magnificent", [
  "When @ generates Currents, if Spell Burst is at max stacks, you can consume Spell Burst . +# % additional Hit Damage for this Thunderstrike for each stack consumed",
], ({input,mechanic},[rate])=>{
  const stacks=input('해당 벼락에 소모한 매직 버스트 중첩 수');
  mechanic('wave-stacks',stacks,'소모한 매직 버스트','중첩');
  mechanic('thunderstrike-more',rate*stacks,'벼락 추가 적중 대미지');
});

rule("Flame_Jet_Scorching_Wave_Magnificent", [
  "When @ erupts Fire Bombs, if Spell Burst is at max stacks, you can consume Spell Burst . +# % additional Hit Damage for these Fire Bombs for each stack consumed",
], ({flag,mechanic},[rate])=>{
  mechanic('bomb-burst',rate*flag('최대 충전 후 첫 화염탄 분출 때 매직 버스트 소모'),'소모한 중첩당 화염탄의 추가 적중 대미지');
});
