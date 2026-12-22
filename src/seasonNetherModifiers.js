import { SS14_CARDS_EN } from './data/ss14Cards.en.generated.js';
import { SS14_CARDS } from './data/ss14Cards.generated.js';
import { resolveSeasonSkillLevel, seasonSupportManaMultiplier } from './seasonSkillLevels.js';
import { netherSum, netherRule } from './seasonNetherRemaining.js';
import { theaCombatEnabled, fixedNumbedStacks } from './seasonTheaCombatInputs.js';
import { inspectSeasonSupport, checkSeasonSupportHost, supportFitsSocket } from './seasonSupport.js';
import { SS14_THEA_COMBAT } from './data/ss14TheaCombat.generated.js';

export function netherCondition(row,build,key,label,max=1) {
  const conditionKey=`${row.path}:nether-${key}`,sourcePageSha256=row.receipt.sourcePageSha256;
  const binding=build.ss14Inputs?.componentConditions?.[conditionKey];
  const value=binding?.sourcePageSha256===sourcePageSha256?binding.value:undefined;
  const valid=Number.isInteger(value)&&value>=0&&value<=max;
  row.conditionControls.push({key:conditionKey,label,expression:label,sourceText:row.detail,sourcePageSha256,
    kind:max===1?'boolean':'count',max,conditionGroup:`nether-${key}`,value:valid?value:''});
  if(!valid){row.blockers.push({reason:`${label}: 값을 선택하세요.`});row.status='partial';}
  return valid?value:null;
}
export const isAuraActivationControl=(row,control)=>row.isAura && control.conditionGroup===`nether-buff-${row.buffSkill}`;
export function auraActivationControl(projection,index) {
  const row=projection.rows.find(row=>row.isAura&&row.buffSkill===index);
  return row?.conditionControls.find(control=>isAuraActivationControl(row,control));
}
const push=(row,stat,value,operation='add_percent',sourceText=row.detail)=>row.effects.push({stat,value,operation,
  unit:operation==='add'?'flat':'percent',path:row.path,group:row.group,receipt:row.receipt,sourceText});
const fail=(row,reason)=>{row.blockers.push({reason});row.status='partial';};
export const FIXED_NUMBED_FIELD = {
  label:'대상에게 직접 부여한 마취 중첩', min:0, max:SS14_THEA_COMBAT.numbed.maxStacks, integer:true,
};
export const isNumbedBaseOverride = effect => effect.stat === 'numbed_base_lightning_taken'
  && effect.operation === 'set' && effect.value === 11;
export function projectFixedNumbed(rows,build,gearEffect) {
  if(theaCombatEnabled(build))return null;
  const sources=rows.filter(row=>row.effects.some(effect=>effect.stat==='numbed_effect'));
  let stacks=fixedNumbedStacks(build), sourceKey=null;
  if(build.ss14Inputs?.dps?.enemy?.numbedStacks===undefined&&sources.length){
    // Keep the existing receipt-bound condition on old documents.
    for(const row of sources){
      const value=netherCondition(row,build,'numbed-stacks',FIXED_NUMBED_FIELD.label,FIXED_NUMBED_FIELD.max);
      if(stacks===undefined&&value!==null){stacks=value;sourceKey=row.conditionControls.at(-1).key;}
    }
  }
  if(!Number.isInteger(stacks)||stacks<0||stacks>FIXED_NUMBED_FIELD.max)return null;
  const baseOwner=rows.find(row=>row.effects.some(isNumbedBaseOverride));
  const basePerStack=baseOwner?.effects.find(isNumbedBaseOverride)?.value ?? SS14_THEA_COMBAT.numbed.morePerStack;
  const perStack=basePerStack*(1+(netherSum(sources.flatMap(row=>row.effects),'numbed_effect')+gearEffect)/100);
  const bonus=perStack*stacks;
  const owner=baseOwner??sources[0];
  const receipt=netherRule('Numbed');
  const effect=owner?null:{stat:'lightning_damage_taken',value:bonus,operation:'more',unit:'percent',
    path:'dps.enemy.numbedStacks',group:'combat',receipt,sourceText:FIXED_NUMBED_FIELD.label};
  if(owner)push(owner,'lightning_damage_taken',bonus,'more');
  return {stacks,bonus,sourceKey,receipt,effect,perStack};
}
const resolveBuff=(slot,card)=>resolveSeasonSkillLevel({id:slot.skillId,categoryId:'skills',tlidbText:{en:{...card,sourcePageVersion:'SS14',sourceFieldStatus:{detail:'exact'}}}},slot.level??20);
const warcryDamage = /^\+?([\d.]+) % additional (damage|Ailment Damage) dealt by (Slash-Strike|Demolisher) skills (?:for each|per) enemy affected, stacking up to 8 times$/u;
const demolisherRecovery = /^\+[\d.]+ % Demolisher Charge Recovery Speed for each enemy affected, stacking up to 8 times$/u;

export function applyNetherModifiers(rows,build,parseLines,gearSealCompensation,levelBonus,gearAuraEffects=[]) {
  const originals=[...rows.flatMap(r=>r.effects),...gearAuraEffects],sources=stat=>rows.filter(r=>r.effects.some(e=>e.stat===stat));
  const amount=stat=>netherSum(originals,stat);
  const fixedSupportMultiplier=seasonSupportManaMultiplier(originals);
  const hasNether=rows.some(r=>r.netherTalentId||r.itemId?.startsWith('nether_'));
  // A prism modifies an active Magus's own Origin. A separate Nether
  // Origin already includes all sources in amount() further below.
  const origins=sources('spirit_magus_origin_effect');
  const prismOrigin=netherSum(origins.filter(r=>r.talentTransform).flatMap(r=>r.effects),'spirit_magus_origin_effect');
  const otherOrigins=origins.filter(r=>!r.talentTransform);
  const slots=[...(build.skills?.active??[]),...(build.skills?.passive??[])];
  const hasSkillTag=tag=>slots.some(slot=>SS14_CARDS_EN.records[slot?.skillId]?.tags?.includes(tag));
  const fear=rows.find(r=>r.mechanics?.some(m=>m.kind==='nether-fearless-double'));
  // Project actual selected SS14 buffs, retaining unresolved clauses on the row.
  for(const [index,slot] of slots.entries()) {
    const card=SS14_CARDS_EN.records[slot?.skillId];
    const magus=/^Summon_(?:Frost|Thunder|Rock|Fire|Erosion)_Magus$/u.test(card?.sourceRecordKey)&&card.season==='SS14';
    const focus=['Ice_Focus','Thunder_Focus','Acuteness_Focus','Corrosion_Focus','Flame_Focus'].includes(card?.sourceRecordKey)&&card.season==='SS14';
    const reserveOnly=magus||focus;
    if(!card||!reserveOnly&&!card.tags?.some(t=>['Aura','Warcry'].includes(t)))continue;
    const aura=card.tags.includes('Aura'),stat=aura?'aura_effect':'warcry_effect';
    const baseLevel=slot.level??20, bonus=levelBonus(card,index), level=baseLevel+bonus;
    const resolved=resolveBuff({...slot,level},card);
    const row={path:`skills.netherBuff.${index}`,itemId:slot.skillId,group:'divinity',buffSkill:index,isAura:aura,
      name:SS14_CARDS.records[slot.skillId]?.name??'한국어 원문 미제공',detail:SS14_CARDS.records[slot.skillId]?.koreanTextVerified?SS14_CARDS.records[slot.skillId].detail:'한국어 원문 미제공',receipt:card,
      level,baseLevel,levelBonus:bonus,progressionReceipt:resolved.receipt,
      levelUnavailable:resolved.blockers.length>0,
      effects:[],blockers:[],conditionControls:[],inactive:[],mechanics:[],status:'mapped'};
    rows.push(row);
    // Reserve mana separately. Keep the summon in the minion damage pipeline.
    if(reserveOnly){delete row.buffSkill;row.reservationSlot=index;row.path='skills.reservation.'+index;}
    if(magus)row.summonSlot=index;
    const auraState=aura?netherCondition(row,build,`buff-${index}`,`${row.name} 효과 적용 중 여부`):null;
    const binding=build.ss14Inputs?.skills?.[index];
    if(binding?.itemId!==slot.skillId||binding.sourcePageSha256!==card.sourcePageSha256)fail(row,'선택 버프의 SS14 원문 연결을 다시 확인하세요.');
    if(slots.filter(s=>s?.skillId===slot.skillId).length>1)fail(row,magus?'같은 마령을 여러 칸에 적용할 수 없습니다.':'같은 오라·함성을 여러 칸에서 중복 적용할 수 없습니다.');
    row.inactiveAura=aura&&auraState===0&&!row.blockers.length;
    if(row.levelUnavailable&&!row.inactiveAura){
      for(const blocker of resolved.blockers)fail(row,blocker.sourceText??blocker.reason);
      continue;
    }
    const resolvedText=row.levelUnavailable?'':resolved.item.tlidbText.en.detail;
    const lines=resolvedText.split('\nDetails\n').at(-1).split('\n');
    const effectLines=lines.filter(l=>!/^Activates the Aura,|^Casts the skill and lets out a Warcry:|^Taunts Nearby enemies\.|^Weakens Nearby enemies\.|^Lasts/u.test(l));
    if(card.sourceRecordKey==='Charging_Warcry'&&!hasSkillTag('Shadow Strike')&&effectLines.length
      &&effectLines.every(line=>line==='+20 % Tracking Area for Shadow Strike Skills while the skill lasts')){
      row.inactive.push({reason:'그림자 타격 스킬을 장착하지 않았습니다.'});
      continue;
    }
    if(!aura && effectLines.length && effectLines.every(line=>{
      const tag=warcryDamage.exec(line)?.[3] ?? (demolisherRecovery.test(line)?'Demolisher':null);
      return tag && !hasSkillTag(tag);
    })){
      row.inactive.push({reason:'함성의 효과가 적용되는 스킬이 장착되어 있지 않습니다.'});
      continue;
    }
    const active=reserveOnly?1:aura?auraState:netherCondition(row,build,`buff-${index}`,`${row.name} 효과 적용 중 여부`);
    const supports=[],originBonuses=[],focusBonuses=[],conversions=[];
    for(const [supportIndex,support] of (slot.supports??[]).entries()) {
      if(!support?.supportId)continue;
      const linked=inspectSeasonSupport({...support,level:support.level+levelBonus(null,index,true)},{rowIndex:index,supportIndex,isTarget:true,binding:build.ss14Inputs?.supports?.[`${index}:${supportIndex}`],build});
      if(magus)for(const m of linked.mechanics??[]){
        if(m.kind==='magus-origin')originBonuses.push(m);
        if(m.kind==='erosion-origin'||m.kind==='magus-erosion'||m.kind==='magus-convert'||m.kind==='magus-map')
          row.mechanics.push(m);
      }
      if(focus)focusBonuses.push(...(linked.mechanics??[]).filter(m=>m.kind==='focus-buff'||m.kind==='focus-speed'||m.kind==='focus-consumption'||m.kind==='ice-focus-dot'));
      conversions.push(...(linked.mechanics??[]).filter(m=>m.kind==='seal-as-life'));
      const deferredEffect=row.inactiveAura&&(linked.levelUnavailable||linked.sealConversionUnresolved)&&supportIndex<slot.unlockedSupportCount
        &&supportFitsSocket(support.supportId,card,index,supportIndex);
      if(!deferredEffect)for(const reason of linked.blockers)fail(row,reason);
      if(checkSeasonSupportHost(support.supportId,card,{values:{}},index)!==true)fail(row,'버프와 보조 스킬의 호환 조건을 확인하세요.');
      for(const effect of linked.effects) {
        if(reserveOnly&&!['mana-cost-multiplier','supported-skill-sealed-mana-compensation'].includes(effect.stat))continue;
        if(!['mana-cost-multiplier','supported-skill-area',aura?'supported-skill-aura-effect':'supported-skill-warcry-effect','supported-skill-sealed-mana-compensation'].includes(effect.stat)
          || !Number.isFinite(effect.value) || effect.condition || effect.per || effect.target
          || !(['add','set'].includes(effect.operation) || effect.stat==='supported-skill-aura-effect' && effect.operation==='more')) fail(row,`이 버프에 연결되지 않은 보조 효과: ${effect.sourceText}`);
        else supports.push({...effect,receipt:linked.receipt});
      }
    }
    if(!active){row.inactive.push({reason:'버프 미적용 상태'});continue;}
    if(focus){
      const m=resolvedText.match(/Activates Focus and gains a buff:\n\+?([\d.]+) % additional (Cold|Lightning|Physical|Fire|Erosion) Damage\n/u);
      if(!m||m[2]!== (card.sourceRecordKey==='Ice_Focus'?'Cold':card.sourceRecordKey==='Acuteness_Focus'?'Physical':card.sourceRecordKey==='Corrosion_Focus'?'Erosion':card.sourceRecordKey==='Flame_Focus'?'Fire':'Lightning'))fail(row,'주입의 원소 대미지 효과 미지원');
      else {
        const sum=kind=>focusBonuses.filter(x=>x.kind===kind).reduce((n,x)=>n+x.value,0);
        push(row,m[2].toLowerCase()+'_damage',Number(m[1])*(1+sum('focus-buff')/100),'more',m[0]);
        if(['Corrosion_Focus','Flame_Focus'].includes(card.sourceRecordKey)){
          const source=resolvedText.match(/^Adds ([\d.]+) - ([\d.]+) Base (Wilt|Ignite) Damage$/mu);
          const expected=card.sourceRecordKey==='Flame_Focus'?'Ignite':'Wilt';
          if(source?.[3]!==expected)fail(row,'주입의 기본 상태 이상 대미지 원문을 확인하세요.');
          else row.mechanics.push({kind:'focus-ailment',ailment:expected.toLowerCase(),
            value:(Number(source[1])+Number(source[2]))/2*(1+sum('focus-buff')/100),sourceText:source[0],receipt:card});
        }
        if(resolvedText.includes('Gains 30 Focus Pts')&&resolvedText.includes('consumes 45 Focus Pts')
          &&resolvedText.includes('Focus Pts gained, up to +200%'))
          row.mechanics.push({kind:'focus-points',perHit:30*(1+Math.min(200,sum('focus-speed'))/100),
            ...(focusBonuses.some(x=>x.kind==='ice-focus-dot')
              ?{perSecond:focusBonuses.find(x=>x.kind==='ice-focus-dot').cost}
              :{perPulse:45*(1+sum('focus-consumption')/100)}),receipt:card});
      }
    }
    if(magus&&build.ss14Inputs?.dps?.skills?.[index]?.minionCount>0){
      const supportOrigin=originBonuses.reduce((sum,m)=>sum+m.value,0);
      const scale=1+(supportOrigin+prismOrigin)/100;
      if(card.sourceRecordKey==='Summon_Erosion_Magus'){
        const b=build.ss14Inputs.dps.skills[index];
        const origin=row.mechanics.find(m=>m.kind==='erosion-origin');
        if(origin)push(row,'erosion_damage',origin.value*scale,'more',origin.sourceText);
        const grass=SS14_CARDS_EN.records['skills-tlidb-com-cn-bleak-grass'];
        if(b.erosionStacks>0){
          const stacks=grass?.detail.match(/Stage 3 or higher, enemies take \+([\d.]+) % additional Erosion Damage \(multiplies\) for 2 s after being hit by the skill. Stacks up to 4 time\(s\)/u);
          if(grass?.season!=='SS14'||!stacks||b.growth<300||b.erosionStacks>4)fail(row,'시든 풀무리 중첩과 성장 단계를 확인하세요.');
          else push(row,'enemy_erosion_damage_taken',100*((1+Number(stacks[1])/100)**b.erosionStacks-1),'more',stacks[0]);
        }
      }else if(card.sourceRecordKey==='Summon_Thunder_Magus'){
        const m=resolvedText.match(/^Gains Origin of Thunder: \+([\d.]+) % additional Attack and Cast Speed and ([\d.]+) % additional damage to the summoner$/mu);
        if(!m)fail(row,'번개 마령의 근원 효과 미지원');
        else{
          for(const stat of ['attack_speed','cast_speed'])push(row,stat,Number(m[1])*scale,'more',m[0]);
          push(row,'damage',Number(m[2])*scale,'more',m[0]);
        }
      }else if(card.sourceRecordKey==='Summon_Fire_Magus'){
        const m=resolvedText.match(/^Gains Origin of Fire, giving the summoner \+([\d.]+) Attack and Spell Critical Strike Rating$/mu);
        if(!m)fail(row,'화염 마령의 근원 효과 미지원');
        else for(const stat of ['attack_critical_strike_rating','spell_critical_strike_rating'])push(row,stat,Number(m[1])*scale,'add',m[0]);
      }else if(card.sourceRecordKey==='Summon_Frost_Magus'&&!otherOrigins.length){
        const m=resolvedText.match(/^Gains Origin of Ice, restoring ([\d.]+) % of Max Life and Max Energy Shield per second to the summoner$/mu);
        if(m)for(const stat of ['life_regeneration_percent','energy_shield_regeneration_percent'])push(row,stat,Number(m[1])*scale,'add_percent',m[0]);
        else if(prismOrigin)fail(row,'얼음 마령의 근원 효과 수치를 확인할 수 없습니다.');
      }
      row.originBonus=supportOrigin+prismOrigin;
    }
    const supportAmount=stat=>supports.filter(e=>e.stat===stat&&e.operation!=='more').reduce((n,e)=>n+e.value,0);
    const supportMore=aura?supports.filter(e=>e.stat==='supported-skill-aura-effect'&&e.operation==='more').reduce((n,e)=>n*(1+e.value/100),1):1;
    const multiplier=(1+(amount(stat)+supportAmount(aura?'supported-skill-aura-effect':'supported-skill-warcry-effect'))/100)*supportMore;
    if(multiplier<0)fail(row,'오라·함성 효과 배율이 음수입니다.');
    const stacks=aura||reserveOnly?1:netherCondition(row,build,`warcry-enemies-${index}`,`${row.name} 영향을 받은 적 수`,8);
    for(let line of reserveOnly?[]:effectLines) {
      if(line.includes('Not affected by Aura Effects')) {fail(row,'오라 효과 제외 조항의 별도 계산 미지원');continue;}
      const per=line.match(warcryDamage);
      if(per){push(row,`${per[3]==='Demolisher'?'demolisher':'slash_strike'}_${per[2]==='damage'?'damage':'ailment_damage'}`,Number(per[1])*stacks*multiplier,'more',line);continue;}
      if(demolisherRecovery.test(line)) {
        if(!hasSkillTag('Demolisher'))
          row.inactive.push({sourceText:line,reason:'장착한 파괴 스킬 없음'});
        else if(stacks>0){
          push(row,'demolisher_charge_recovery_speed',Number(line.match(/[\d.]+/u)[0])*stacks*multiplier,'add_percent',line);
          if(slots.some(skill=>skill?.skillId!=='skills-tlidb-com-cn-groundshaker' && SS14_CARDS_EN.records[skill?.skillId]?.tags?.includes('Demolisher')))
            fail(row,'함성으로 바뀌는 파괴 충전 간격은 아직 계산할 수 없습니다.');
        }
        continue;
      }
      const melee=line.match(/^\+?([\d.]+) % (Critical Strike Rating for Melee Skills|additional Melee Skill Damage|Melee Attack Speed)$/u);
      if(melee){push(row,{'Critical Strike Rating for Melee Skills':'melee_critical_strike_rating','additional Melee Skill Damage':'melee_damage','Melee Attack Speed':'melee_attack_speed'}[melee[2]],Number(melee[1])*multiplier,melee[2].startsWith('additional')?'more':'add_percent',line);continue;}
      if(/^\+?[\d.]+ % additional Minion Damage per enemy affected\. Stacks up to 8 times$/u.test(line)) {
        push(row,'minion_damage',Number(line.match(/[\d.]+/u)[0])*stacks*multiplier,'more',line);continue;
      }
      const parsed=parseLines(line,1,{path:row.path,sourcePageSha256:card.sourcePageSha256,conditions:build.ss14Inputs?.componentConditions});
      row.effects.push(...parsed.effects.map(e=>({...e,value:e.value*multiplier,path:row.path,group:row.group,receipt:card,
        derivedFrom:[...new Set([...sources(stat).map(r=>r.path),...(aura?gearAuraEffects.map(e=>e.path):[])])]})));
      row.blockers.push(...parsed.blockers);row.conditionControls.push(...parsed.conditions);
    }
    if(fear&&card.sourceRecordKey==='Precise_Fearless')push(row,'double_damage_chance',5*multiplier);
    const sealed=Number(resolvedText.match(/^Sealed Mana\n([\d.]+)%$/mu)?.[1]);
    if((aura||reserveOnly)&&Number.isFinite(sealed)&&netherRule('Sealed_Mana_Compensation').body.includes('Initial Sealed Mana/(1+ Sealed Mana Compensation)')) {
      const compensation=gearSealCompensation+amount('sealed_mana_compensation')+supportAmount('supported-skill-sealed-mana-compensation');
      const cost=supports.filter(e=>e.stat==='mana-cost-multiplier').reduce((n,e)=>n*(fixedSupportMultiplier ?? e.value)/100,1);
      // SS14 attribute 1304 has a factor of 1. Ordinary compensation
      // modifies it additively (mod 3), 707327 multiplicatively (mod 4).
      // 1001000622 converts the resulting percentage, not an MP amount.
      const conversion=conversions[0];
      const efficiency=(1+compensation/100)*(1+(conversion?.value??0)/100);
      const reserved=sealed*cost/efficiency;
      if(conversions.length>1)fail(row,'같은 스킬에 봉인 전환을 중복 장착할 수 없습니다.');
      else if(!(efficiency>0&&Number.isFinite(reserved))||cost<0)fail(row,'봉인 MP 보상·소모 배율 범위를 확인하세요.');
      else push(row,'sealed_mana_percent',conversion?0:reserved,'add');
      row.mechanics.push({kind:'nether-reservation',base:sealed,compensation,cost,receipt:netherRule('Sealed_Mana_Compensation'),
        ...(conversion&&{lifePercent:reserved,conversion}),supports:supports.map(e=>e.receipt)});
    }else if(aura||reserveOnly)fail(row,'이 패시브의 봉인 MP 형식·계산 근거 미확인');
    row.status=row.blockers.length?'partial':'mapped';
  }
  if(!hasNether)return;
  // Player aura effect does not modify a module minion's independently cast aura.
  if(amount('aura_effect')&&rows.some(r=>r.itemId?.startsWith('aura_overwrite_')))
    for(const r of sources('aura_effect'))r.inactive.push({reason:'독립된 소환체가 시전한 오라는 플레이어 오라 효과의 대상이 아님'});
  for(const row of otherOrigins) {
    for(const [index,slot] of slots.entries()) {
      const card=SS14_CARDS_EN.records[slot?.skillId];if(!card?.tags?.includes('Spirit Magus'))continue;
      const active=netherCondition(row,build,'origin-active','마령을 소환하여 근원 효과 적용 중');
      if(!active)continue;
      const level=(slot.level??20)+levelBonus(card,index);
      const resolved=resolveBuff({...slot,level},card);
      const m=resolved.item?.tlidbText.en.detail.match(/Gains Origin of Ice, restoring ([\d.]+) % of Max Life and Max Energy Shield per second to the summoner/u);
      if(resolved.blockers.length||!m){fail(row,'선택 마령의 근원 효과·레벨 해석 미지원');continue;}
      const same=rows.filter(r=>r.mechanics?.some(m=>m.kind==='nether-origin'));
      if(same.length)continue;
      const bonus=rows.find(r=>r.summonSlot===index)?.originBonus??prismOrigin;
      const n=Number(m[1])*(1+(amount('spirit_magus_origin_effect')-prismOrigin+bonus)/100);
      push(row,'life_regeneration_percent',n);push(row,'energy_shield_regeneration_percent',n);
      row.mechanics.push({kind:'nether-origin',receipt:card,progressionReceipt:resolved.receipt});
    }
  }
  for(const row of sources('frostbite_effect')) {
    const rating=netherCondition(row,build,'frostbite-rating','대상의 빙결 수치 (효과 배율 적용 전)',120);
    if(rating!==null&&!rows.some(r=>r.mechanics?.some(m=>m.kind==='nether-frostbite'))){
      push(row,'cold_damage_taken',rating*(1+amount('frostbite_effect')/100),'more');
      row.mechanics.push({kind:'nether-frostbite',rating,receipt:netherRule('Frostbite')});
    }
  }
  const provision=rows.find(r=>r.mechanics?.some(m=>m.kind==='nether-provision'));
  if(provision&&rows.some(r=>r.elixirState?.enabled===1&&!r.restoration)
    &&netherCondition(provision,build,'provision-minions','계산할 모든 소환체가 영약 효과를 받음')===0)
    fail(provision,'일부 소환체에만 영약을 적용하는 범위별 계산은 아직 미지원입니다.');
  for(const row of rows.filter(r=>r.elixirState))if(amount('elixir_effect')&&row.elixirState.enabled===1) {
    if(provision&&!row.restoration) {
      for(const effect of row.effects) {
        if(effect.stat.startsWith('minion_'))continue;
        if(['damage','fire_damage','cold_damage','lightning_damage','attack_speed','cast_speed','max_life','projectile_speed','movement_speed'].includes(effect.stat))effect.stat=`minion_${effect.stat}`;
        else fail(row,'공양으로 옮기는 이 영약의 소환체 효과는 아직 연결되지 않았습니다.');
      }
      if(row.mechanics?.length)fail(row,'공양으로 옮기는 영약의 특수 발동·방어 효과는 소환체 모델 연결이 필요합니다.');
      if(!provision.effects.some(e=>e.stat==='minion_damage'))push(provision,'minion_damage',15,'more');
    }
  }
  for(const row of rows)for(const m of row.mechanics??[])if(m.kind==='ill-omen') {
    m.efficiency+=amount('ill_omen_efficiency');
    m.minimumStacks=rows.some(r=>r.mechanics?.some(m=>m.kind==='nether-omen-floor'))?4:0;
  }
  const curseRows=rows.filter(r=>r.mechanics?.some(m=>m.kind==='nether-curse'));
  if(curseRows.length>1)for(const row of curseRows) {
    const max=netherCondition(row,build,'curse-limit','대상에게 동시에 적용 가능한 저주 종류 수',10);
    if(max!==null&&max<new Set(curseRows.flatMap(r=>r.mechanics.filter(m=>m.kind==='nether-curse').map(m=>m.slug))).size)fail(row,'선택한 동시 저주가 저주 상한을 초과합니다.');
  }
  // In a fixed state, chance/rate bonuses need an explicit ailment model; do
  // not silently drop damaging ailments just because the main hit is cold.
  for(const row of rows.filter(r=>r.effects.some(e=>['base_ailment_damage_min','damaging_ailment_chance','deterioration_damage'].includes(e.stat)))) {
    if(row.effects.some(e=>e.stat==='deterioration_damage')) {
      const prism=rows.some(r=>r.effects.some(e=>e.prismModifier==='1214300471'));
      const chance=netherCondition(row,build,'deterioration-chance',prism?'프리즘 제외 악화 부여 확률 (%)':'적중 시 악화 부여 확률 (%)',100);
      if(chance){
        row.mechanics??=[];row.mechanics.push({kind:'nether-deterioration',chance});
        if(!prism&&!theaCombatEnabled(build))fail(row,'악화가 발생하면 전투 조건에서 복합 발동 계산을 켜세요.');
      }
      continue;
    }
    const enabled=netherCondition(row,build,'damaging-ailments','대미지형 상태 이상을 유발하는 전투');
    if(enabled===1) {
      if(!theaCombatEnabled(build))fail(row,'상태 이상이 발생하면 전투 조건에서 복합 발동 계산을 켜세요.');
      const igniteOnly=netherCondition(row,build,'ignite-only','점화·스코치만 유발하는 전투');
      if(igniteOnly===0)fail(row,'플레이어 외상·몰락의 상태 이상 기본 대미지와 확률 연결은 아직 미지원입니다.');
      if(build.ss14Inputs?.theaEvents?.igniteEnabled!==1)fail(row,'점화·스코치 계산을 켜고 기본 대미지와 확률을 선택하세요.');
    } else if(enabled===0&&build.ss14Inputs?.theaEvents?.igniteEnabled===1)fail(row,'상태 이상 없음 선택과 점화 계산 설정이 충돌합니다.');
  }
}
