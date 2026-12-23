import test from 'node:test';
import assert from 'node:assert/strict';
import {seasonHeroTraitOptions} from '../src/seasonHeroSelection.js';
import {seasonMemoryOptions} from '../src/seasonNativeSelections.js';
import {ss14DpsDocument} from './fixtures/ss14DpsFixture.mjs';
import {editSeasonWorkspace as edit, exportSeasonWorkspace as save, importSeasonWorkspace as open} from '../src/seasonWorkspace.js';
import {encodeBuildCode,decodeBuildCode} from '../src/seasonBuildCode.js';
import {calculateSeasonBuild} from '../src/seasonBuild.js';
import {calculateEditorSeasonBuild} from '../src/seasonAssumedDps.js';
import {renderSkillCalculation, renderResultConditions} from '../src/seasonResultPanels.js';
import {inputDestinations} from '../src/seasonInputRequirements.js';
import {projectInsatiableGreed, LAW_OF_GREED_ID as greed} from '../src/seasonLawOfGreedReservation.js';
import {FIREBIRD_NECKLACE_ITEM_ID as fire, FIREBIRD_BARRIER_BURST_SKILL_ID as burst} from '../src/skillRuntimeModel.js';

const calc=d=>calculateSeasonBuild(d.targetBuild);
const total=d=>calc(d).fullDps;
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-5,a+' ≠ '+b);
const input=(d,key,value)=>edit(d,{kind:'dps-input',key,value});
const equip=(d,value)=>edit(d,{kind:'gear-selection',slotIndex:4,value});
const change=(d,key,value=true)=>edit(d,{kind:'gear-corrosion',slotIndex:4,key,value});
const entry=(r,id)=>r.components.find(c=>c.id===id).calculations[0];
const gear=d=>entry(calc(d),d.targetBuild.gear.slots[4].itemId);
function rolled(d){
  for(const {key,min,max} of gear(d).controls)
    d=edit(d,{kind:'gear-roll',slotIndex:4,key,value:(min+max)/2});
  return d;
}
const select=(d,rowIndex,value)=>edit(d,{kind:'skill-selection',rowIndex,value});
const bind=(d,gained=1000,rate=2)=>input(input(d,'firebird:gained',gained),'firebird:rate',rate);
const observed=d=>bind(input(rolled(equip(d,fire)),'enemy:fire',0));
const support=(d,id,rowIndex=0)=>{
  const slot={rowIndex,supportIndex:0};
  const opened=edit(d,{kind:'support-count',...slot,value:1});
  return edit(opened,{kind:'support-selection',...slot,value:id});
};
const base=ss14DpsDocument(), snapshot=JSON.stringify(base);
const firebird=observed(base);
test('SS14 ordinary 481 uses the gain snapshot once. It supplies a trigger, never manual casts or advanced 483',async()=>{
  const r=calc(firebird), row=r.fullDps.rows[0];
  assert.deepEqual(r.fullDps.blockers,[]);
  assert.equal(row.id,burst);
  assert.deepEqual([row.firebird.card.damage,row.firebird.card.resource,row.firebird.card.percent],[481,23,75]);
  assert.deepEqual([row.firebird.level,row.firebird.baseHit,row.values.manualRate,row.values.burstActivationRate],[20,750,0,0]);
  // 1000 final shield × 75%, +50% main attributes, 5% crit at 150%, two landed events/s.
  const expected=750*1.5*1.025*2;
  close(row.values.averageLandedHit,expected/2);
  close(row.activation.dps,expected);
  close(r.fullDps.dps,expected);
  close(total(input(firebird,'enemy:fire',40)).dps,expected*.6);
  close(total(bind(firebird,500,1)).dps,expected/4);
  const original=JSON.stringify(firebird);
  for(const d of [open(save(firebird)),await decodeBuildCode(await encodeBuildCode(firebird))]){
    close(total(d).dps,expected);
    assert.deepEqual(d.targetBuild.ss14Inputs.dps.firebird,firebird.targetBuild.ss14Inputs.dps.firebird);
    assert.deepEqual(d.targetBuild.skills.active[0],base.targetBuild.skills.active[0]);
  }
  assert.equal(JSON.stringify(firebird),original);
  assert.equal(JSON.stringify(base),snapshot);
});
test('SS14 Firebird preserves the original socket but does not inherit a curse, critical, cast share or hit chance',()=>{
  const expected=total(firebird).dps;
  const curse=select(firebird,0,'skills-tlidb-com-cn-biting-cold');
  close(total(curse).dps,expected);
  assert.ok(!calc(curse).componentProjection.rows.some(r=>r.path==='skills.curse.0'));
  close(total(select(firebird,0,'')).dps,expected);
  const old=edit(input(input(firebird,'0:hitChance',10),'0:useShare',25),{kind:'offense-input',key:'0',value:2000});
  close(total(old).dps,expected);
  const restored=equip(firebird,'');
  assert.equal(restored.targetBuild.ss14Inputs.dps.firebird,undefined);
  close(total(restored).dps,total(base).dps);
  assert.throws(()=>bind(restored));
  const linked=support(firebird,'supports-tlidb-com-cn-spell-concentration');
  close(total(linked).dps,expected*1.3);
  assert.ok(!calc(linked).numericStats.excluded.some(e=>e.reason.includes('보조 수치·연결')));
  const missing=total(support(firebird,'supports-tlidb-com-cn-added-fire-damage'));
  assert.equal(missing.dps,null);
  assert.match(missing.blockers.join(' '),/추가 대미지 효율/u);
});
test('SS14 Firebird grant changes, missing events, coincident resets and stale hashes never certify DPS',()=>{
  const changed=change(firebird,'51521541');
  assert.equal(total(changed).dps,null);
  const renewed=bind(changed);
  close(total(renewed).dps,2306.25*1.1**5);
  assert.equal(total(renewed).rows[0].firebird.level,25);
  assert.equal(total(change(renewed,'51521541',false)).dps,null);
  for(const key of ['firebird:gained','firebird:rate']){
    const d=input(firebird,key,''),r=calc(d);
    assert.equal(r.fullDps.dps,null);
    assert.equal(r.fullDps.blockers.length,1);
    assert.equal(inputDestinations(r,r.fullDps.blockers[0])[0].key,key);
    assert.equal(calculateEditorSeasonBuild(d.targetBuild).assumedDps.dps,null);
    for(const v of [0,-1,NaN,Infinity])assert.throws(()=>input(d,key,v));
  }
  assert.match(total(bind(firebird,1000,10)).blockers.join(' '),/동시 적중/u);
  const stale=structuredClone(firebird);
  stale.targetBuild.ss14Inputs.dps.firebird.sourcePageSha256='0'.repeat(64);
  assert.equal(total(stale).dps,null);
  const drift=structuredClone(firebird);
  drift.targetBuild.ss14Inputs.gear[4].sourcePageSha256='0'.repeat(64);
  assert.equal(total(drift).dps,null);
});

// One +2 Max Spell Burst line and four separate attack-speed lines.
const slateKeys=['30001100:core','22030200:regular','42030200:regular','11020200:regular','22010500:regular'];
const necklace=(n=5)=>rolled(equip(ss14DpsDocument(slateKeys.slice(0,n)),greed));
const charged=necklace();
test('SS14 Greed converts player attack-speed increases once and crosses a real charge threshold',async()=>{
  const slower=necklace(4),low=calc(slower),high=calc(charged);
  for(const [r,attack,gap] of [[low,15,3],[high,18,2]]){
    const {attack:source,charge,max,applied}=entry(r,greed).insatiableGreed;
    assert.deepEqual([source,charge,max],[attack,attack*1.5,2]);
    assert.deepEqual(applied.map(m=>m.total),[140,100,90]);
    assert.equal(r.character.values.reservedManaPercent,10);
    assert.deepEqual(r.fullDps.blockers,[]);
    const {values}=r.fullDps.rows[0];
    close(values.manualRate,1.25);
    close(values.burstActivationRate,1.25/gap);
    close(values.burstExtraRate,2*1.25/gap);
    // midpoint 765, 105 Int, 5% crit at 150%, +140% damage.
    close(r.fullDps.dps,765*1.525*1.025*2.4*1.25*(1+2/gap));
  }
  assert.equal(high.fullDps.dps,7174.74375);
  const saved=await decodeBuildCode(await encodeBuildCode(charged));
  close(total(saved).dps,high.fullDps.dps);
  const none=rolled(equip(base,greed));
  assert.deepEqual(gear(none).insatiableGreed.applied.map(r=>r.total),[0,0,0]);
  close(total(none).dps,765*1.525*1.025*1.25);
});
test('SS14 Greed keeps missing rolls unknown and respects individual corruption caps and speed channels',()=>{
  const values=gear(charged).controls;
  const clear=stat=>edit(charged,{kind:'gear-roll',slotIndex:4,key:values.find(v=>v.stat===stat).key,value:''});
  assert.equal(total(clear('damage')).dps,null);
  close(total(clear('elemental_ailment_avoidance')).dps,total(charged).dps);
  for(const [key,totals] of [['51528431',[190,100,90]],['51528441',[140,170,90]],['51528451',[140,100,115]]]){
    const d=rolled(change(charged,key));
    assert.deepEqual(gear(d).insatiableGreed.applied.map(r=>r.total),totals);
  }
  for(const d of [charged,rolled(change(charged,'51528431'))]){
    const result=calc(d),slot=entry(result,greed);
    slot.rawEffects=slot.rawEffects.filter(e=>!['damage','skill_area','projectile_speed','spell_burst_charge_speed'].includes(e.stat));
    const effect=(stat,value,operation='add_percent',other={})=>({stat,value,operation,...other});
    const probe={globalBlockers:[],effects:[effect('max_spell_burst',8,'add'), effect('attack_speed',12),
      effect('attack_speed',10,'more'), effect('attack_speed',9,'add_percent',{target:'minion'}),
      effect('gear_attack_speed',78),effect('minion_attack_speed',25),effect('cast_speed',44)]};
    projectInsatiableGreed(d.targetBuild,result.components,probe);
    assert.deepEqual(probe.globalBlockers,[]);
    assert.equal(slot.insatiableGreed.charge,18);
    assert.deepEqual(slot.insatiableGreed.applied.map(r=>r.total),[d===charged?320:400,240,200]);
  }
});

const perpetual='supports-ss14-current-activation-medium-perpetual-motion';
const spell='supports-ss14-current-activation-medium-spell-burst';
const forced='skills-tlidb-com-cn-forced-start';
const loc={rowIndex:1,supportIndex:0};
function attach(d,medium=perpetual,tier=0,host=forced){
  d=support(select(d,1,host),medium,1);
  d=edit(d,{kind:'support-tier',...loc,value:tier});
  for(const {key,min} of entry(calc(d),medium).controls)
    d=edit(d,{kind:'support-roll',...loc,key,value:min});
  return d;
}
const condition=(d,value,key='snapshot-2087')=>edit(d,{kind:'support-condition',...loc,key,value});
const run=(d,medium,tier,host)=>condition(attach(d,medium,tier,host),1);
function observedBursts(){
  let d=edit(base,{kind:'hero-selection',value:'hero-tlidb-com-cn-creative-genius'});
  for(const level of [60,75])d=edit(d,{kind:'hero-choice',key:level,value:'no-memory'});
  const traits=seasonHeroTraitOptions(d.targetBuild.hero.branchId);
  d=edit(d,{kind:'memory-selection',slotIndex:0,value:seasonMemoryOptions(0).bases[0].id});
  for(const [choiceIndex,suffix] of [211,212].entries())
    d=edit(d,{kind:'hero-choice',key:45,choiceIndex,value:traits.find(t=>t.key.includes('bin'+suffix)).key});
  for(const [key,value] of [['signal',1],['overloads',0]])d=edit(d,{kind:'hero-combat',key,value});
  const memory=calc(d).componentProjection.rows.find(r=>r.memoryControl).memoryControl;
  d=edit(d,{kind:'memory-base',key:memory.key,value:memory.options[0].value});
  for(const [rowIndex,ms] of [0,50,4999,5000,10000].entries()){
    d=edit(d,{kind:'bing-event-add'});
    for(const [key,value] of Object.entries({ms,source:'normal',charges:2}))
      d=edit(d,{kind:key==='source'?'bing-event-source':'bing-event',key,value,rowIndex});
  }
  return attach(d,spell);
}
test('SS14 recorded activations respect host cooldown, merged uptime, observation boundary and active trait',async()=>{
  const duration=(d,s)=>condition(d,s,'snapshot-2088');
  const recorded=condition(observedBursts(),2);
  assert.equal(total(recorded).dps,null);
  const valid=duration(recorded,12);
  const r=total(valid);
  assert.deepEqual(r.blockers,[]);
  const [t]=r.triggers;
  assert.deepEqual(t.casts,[0,5,10]);
  close(t.rate,3/12);
  close(t.attemptRate,5/12);
  close(t.uptime,1);
  close(total(duration(recorded,20)).triggers[0].uptime,16/20);
  assert.deepEqual(total(await decodeBuildCode(await encodeBuildCode(valid))).triggers,r.triggers);
  const badTime=edit(valid,{kind:'bing-event',key:'ms',rowIndex:1,value:0});
  const incomplete=edit(valid,{kind:'bing-event',key:'charges',rowIndex:1,value:''});
  const other=seasonHeroTraitOptions(valid.targetBuild.hero.branchId).find(t=>t.key.includes('bin213'));
  const stale=edit(valid,{kind:'hero-choice',key:45,choiceIndex:0,value:other.key});
  for(const d of [badTime,incomplete,duration(recorded,10),stale]){
    const rejected=total(d);
    assert.equal(rejected.dps,null);
    assert.deepEqual(rejected.triggers,[]);
    assert.match(rejected.blockers.join(' '),/측정 구간|크리에이티브 대폭발/);
  }
});
test('SS14 two activation media × T0–T3 apply both rolls, recheck cooldown and count activations, not repeats',async()=>{
  for(const [tier,roll] of [[0,20],[1,12],[2,7],[3,-25]])for(const medium of [perpetual,spell]){
    const pending=attach(charged,medium,tier);
    assert.equal(total(pending).dps,null);
    assert.deepEqual(entry(calc(pending),medium).blockers,['촉발체 발동 조건 입력 필요']);
    assert.throws(()=>condition(pending,2));
    const valid=condition(pending,1),r=total(valid), t=r.triggers[0];
    assert.deepEqual(r.blockers,[]);
    assert.equal(r.rows.length,1);
    close(r.dps,7174.74375);
    const cd=6/(1+roll/100),span=5*(1+roll/100);
    // 1.25 casts/s, two additional casts per activation, 0.625 activations/s.
    const gap=medium===perpetual?.2:1.6;
    const cycle=gap*Math.ceil(cd/gap-1e-10);
    close(t.attemptRate,1/gap);
    close(t.cooldown,cd);
    close(t.duration,span);
    close(t.rate,1/cycle);
    close(t.uptime,Math.min(1,span/cycle));
    assert.equal(t.speed,40);
    assert.equal(t.immediate,true);
    const none=total(condition(valid,0));
    assert.deepEqual([none.triggers[0].rate,none.triggers[0].uptime,none.triggers[0].immediate],[0,0,false]);
    assert.deepEqual(total(open(save(valid))).triggers,r.triggers);
    if(!tier)assert.deepEqual(total(await decodeBuildCode(await encodeBuildCode(valid))).triggers,r.triggers);
  }
});
test('SS14 activation requires an eligible source, exact level row and bound support tier',()=>{
  const zero=total(run(base,spell));
  assert.equal(zero.triggers[0].rate,0);
  close(zero.dps,total(base).dps);
  const ready=run(base,perpetual);
  for(const [level,speed] of [[1,21],[20,40],[21,40.5]]){
    const d=edit(ready,{kind:'skill-level',rowIndex:1,value:level});
    assert.equal(total(d).triggers[0].speed,speed);
  }
  const changed=edit(ready,{kind:'support-tier',...loc,value:2});
  assert.equal(total(changed).dps,null);
  const stale=structuredClone(ready);
  stale.targetBuild.ss14Inputs.supports['1:0'].sourcePageSha256='0'.repeat(64);
  assert.equal(total(stale).dps,null);
});
test('SS14 timed curses affect only their matching pools under the selected uniform damage condition',()=>{
  const baseline=765*1.5*1.025*1.25;
  for(const name of ['biting-cold','corruption','electrocute','entangled-pain','scorch','timid','vulnerability']){
    const d=run(base,perpetual,0,'skills-tlidb-com-cn-'+name);
    const r=total(d);
    close(r.triggers[0].period,6.8);
    close(r.triggers[0].uptime,6/6.8);
    close(r.dps,baseline*(['biting-cold','timid'].includes(name)?1+.39*6/6.8:1));
    close(total(condition(d,0)).dps,baseline);
  }
  const spellCurse=run(charged,spell,0,'skills-tlidb-com-cn-biting-cold');
  close(total(spellCurse).dps,7174.74375*(1+.39*6/8));
  close(total(run(base,spell,0,'skills-tlidb-com-cn-biting-cold')).dps,baseline);
});
test('SS14 condition fields and calculation view show the effective skill, origin and successful gates',()=>{
  const state=(document,calculationIndex=0)=>({document,calculationIndex,report:calculateEditorSeasonBuild(document.targetBuild)});
  const replaced=state(firebird);
  const panel=renderResultConditions(replaced);
  assert.match(panel,/data-key="firebird:gained"/);
  assert.match(panel,/data-key="firebird:rate"/);
  assert.doesNotMatch(panel,/NaN|data-key="0:useShare"/);
  assert.match(renderSkillCalculation(replaced),/주력 · 장벽 폭발/);
  const linked=run(charged,spell);
  const s=state(linked);
  assert.match(renderResultConditions(s),/<select [^>]*data-key="snapshot-2087"/);
  assert.match(renderResultConditions(s),/발동 시 대상·자원 충족/);
  assert.match(renderResultConditions(state(run(base,perpetual,0,'skills-tlidb-com-cn-biting-cold'))),/대미지 균등 분포/);
  assert.match(renderSkillCalculation(s),/끝없는 탐욕/);
  assert.match(renderSkillCalculation({...s,calculationIndex:1}),/0\.15625\/초/);
  assert.match(renderSkillCalculation({...s,calculationIndex:1}),/즉시 시작/);
  assert.equal(JSON.stringify(base),snapshot);
});
