import test from 'node:test';
import assert from 'node:assert/strict';
import {seasonHeroTraitOptions} from '../src/seasonHeroSelection.js';
import {seasonMemoryOptions} from '../src/seasonNativeSelections.js';
import {ss14DpsDocument} from './fixtures/ss14DpsFixture.mjs';
import {editSeasonWorkspace as edit, exportSeasonWorkspace as save, importSeasonWorkspace as open} from '../src/seasonWorkspace.js';
import {encodeBuildCode,decodeBuildCode} from '../src/seasonBuildCode.js';
import {calculateSeasonBuild} from '../src/seasonBuild.js';
import {calculateEditorSeasonBuild} from '../src/seasonAssumedDps.js';
import {renderSkillCalculation, renderResultConditions, renderReasons} from '../src/seasonResultPanels.js';
import {inputDestinations} from '../src/seasonInputRequirements.js';
import {periodicMediumClock} from '../src/seasonMediumTriggers.js';
import {barrierTimeline} from '../src/seasonBarrierTimeline.js';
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
  const extra='supports-tlidb-com-cn-added-fire-damage';
  const boosted=support(firebird,extra);
  // 481 adds (73 + 135) / 2 at 100%, independent of the 75% resource term.
  const flat=(73+135)/2;
  close(total(boosted).dps,(750+flat)*1.5*1.025*2);
  close(total(bind(boosted,500,1)).dps,(375+flat)*1.5*1.025);
  close(total(support(bind(change(firebird,'51521541')),extra)).dps,(750+flat)*1.5*1.025*2*1.1**5);
  const effects=entry(calc(boosted),burst).effects.filter(e=>e.stat==='added-damage-effectiveness');
  assert.deepEqual(effects.map(e=>[e.value,e.installedSource.damageId]),[[100,481]]);
});
test('SS14 Firebird grant changes, missing events and stale hashes never certify DPS',()=>{
  const changed=change(firebird,'51521541');
  assert.equal(total(changed).dps,null);
  const renewed=bind(changed);
  close(total(renewed).dps,2306.25*1.1**5);
  assert.equal(total(renewed).rows[0].firebird.level,25);
  assert.equal(total(change(renewed,'51521541',false)).dps,null);
  for(const key of ['firebird:rate']){
    const d=input(firebird,key,''),r=calc(d);
    assert.equal(r.fullDps.dps,null);
    assert.equal(r.fullDps.blockers.length,1);
    assert.equal(inputDestinations(r,r.fullDps.blockers[0])[0].key,key);
    assert.equal(calculateEditorSeasonBuild(d.targetBuild).assumedDps.dps,null);
    for(const v of [0,-1,NaN,Infinity])assert.throws(()=>input(d,key,v));
  }
  for(const rate of [9.99,10,12])close(total(bind(firebird,1000,rate)).dps,1153.125*rate);
  for(const v of [0,-1,NaN,Infinity])assert.throws(()=>input(firebird,'firebird:gained',v));
  const stale=structuredClone(firebird);
  stale.targetBuild.ss14Inputs.dps.firebird.sourcePageSha256='0'.repeat(64);
  assert.equal(total(stale).dps,null);
  const drift=structuredClone(firebird);
  drift.targetBuild.ss14Inputs.gear[4].sourcePageSha256='0'.repeat(64);
  assert.equal(total(drift).dps,null);
});

test('SS14 buff 350 uses current max resources and the selected 51521551 roll once',async()=>{
  const automatic=input(firebird,'firebird:gained','');
  const r=calc(automatic);
  const {life,shield}=r.character.values;
  close(r.componentProjection.firebird.gained,(life+shield)*.2*1.2);
  close(r.fullDps.dps,734.88195);
  const variant=change(automatic,'51521551');
  const control=gear(variant).controls.find(e=>e.stat==='firebird_barrier_shield');
  const roll=value=>edit(variant,{kind:'gear-roll',slotIndex:4,key:control.key,value});
  assert.equal(total(variant).dps,null);
  const dest=inputDestinations(calc(variant),total(variant).blockers[0])[0];
  assert.deepEqual([dest.edit,dest.index,dest.key],['gear-roll',4,control.key]);
  for(const n of [29,41])assert.throws(()=>roll(n));
  for(const n of [30,35,40]){
    const d=roll(n);
    const expected=(life+shield)*.2*(1+n/100)*.75*1.5*1.025*2;
    close(total(d).dps,expected);
    close(total(open(save(d))).dps,expected);
    close(total(await decodeBuildCode(await encodeBuildCode(d))).dps,expected);
    close(total(bind(d)).dps,2306.25);
    close(total(change(d,'51521551',false)).dps,734.88195);
  }
  const hp=edit(roll(35),{kind:'character-input',key:'strength',value:100});
  assert.ok(calc(hp).componentProjection.firebird.gained>calc(roll(35)).componentProjection.firebird.gained);
  assert.equal(JSON.stringify(base),snapshot);
});

function wear(d,slotIndex,value,adjust=r=>r.min){
  d=edit(d,{kind:'gear-selection',slotIndex,value});
  for(const control of entry(calc(d),value).controls)
    d=edit(d,{kind:'gear-roll',slotIndex,key:control.key,value:adjust(control)});
  return d;
}
test('SS14 added spell ranges from real gear and support combine once with a nonzero maximum ES',()=>{
  const bare=input(input(firebird,'firebird:gained',''),'enemy:lightning',0);
  const belt=wear(bare,6,'gear-tlidb-com-cn-elemental-whisper-belt');
  const s=calc(belt).componentProjection.firebird;
  close(s.energyShield,57.5);
  close(s.gained,(1327.7+57.5)*.2*1.2);
  const fire=(4+14)/2,cold=(4+14)/2,lightning=(1+25)/2;
  const raw=s.gained*.75+fire+cold+lightning;
  close(total(belt).dps,raw*1.5*1.025*2);
  close(total(input(belt,'enemy:cold',50)).dps,(raw-cold*.5)*1.5*1.025*2);
  close(total(support(belt,'supports-tlidb-com-cn-added-fire-damage')).dps,(raw+104)*1.5*1.025*2);
  close(total(edit(belt,{kind:'gear-selection',slotIndex:6,value:''})).dps,total(bare).dps);
});

const timed=(d,gains,hits,losses='',seconds=1)=>Object.entries({mode:1,gainTimes:gains,damageTimes:hits,lossTimes:losses,seconds})
  .reduce((doc,[key,value])=>input(doc,'firebird:'+key,value),d);
test('SS14 stationary headgear schedules 0.5/0.3 s gains independently of the 0.4 s primary cooldown',async()=>{
  const id='gear-tlidb-com-cn-webbed-arcane-headscarf';
  const hat=wear(input(firebird,'firebird:gained',''),2,id,r=>r.max);
  const standing=input(timed(hat,'','0.1,0.35,0.65,0.92'),'firebird:acquisition',1);
  const corrupt=key=>edit(standing,{kind:'gear-corrosion',slotIndex:2,key,value:true});
  const faster=corrupt('51421171');
  for(const [doc,gains,hits] of [[standing,[0,.5],[.1,.65]],[faster,[0,.3,.9],[.1,.65]]]){
    const r=calc(doc),f=r.componentProjection.firebird;
    assert.deepEqual(f.timeline.gains,gains);
    assert.deepEqual(f.timeline.hits,hits);
    const panel=renderResultConditions({document:doc,report:r});
    assert.doesNotMatch(panel,/data-key="firebird:gainTimes"/);
    assert.match(panel,/정지 중 0\.[35]초마다/);
    close(total(doc).dps,hits.length*512.47458);
    close(total(open(save(doc))).dps,r.fullDps.dps);
    close(total(await decodeBuildCode(await encodeBuildCode(doc))).dps,r.fullDps.dps);
  }
  close(total(corrupt('51421161')).dps,1024.94916); // only absorbed fraction changes
  assert.deepEqual(calc(faster).componentProjection.firebird.timeline.blocked,[.35,.92]);
  assert.deepEqual(calc(faster).componentProjection.firebird.timeline.ignored,[.6]);
  const key=entry(calc(standing),id).controls.find(c=>c.stat==='webbed_break_hits').key;
  const changed=value=>edit(standing,{kind:'gear-roll',slotIndex:2,key,value});
  const pending=calc(changed(''));
  assert.equal(pending.fullDps.dps,null);
  assert.equal(inputDestinations(pending,pending.fullDps.blockers[0])[0].key,key);
  const broken=changed(1);
  close(total(broken).dps,1024.94916);
  close(total(input(broken,'firebird:mode',0)).dps,total(hat).dps);
  const f=calc(broken).componentProjection.firebird;
  assert.deepEqual(barrierTimeline(f.observation,f.headgear,4999).breaks,[.1,.65]);
  assert.deepEqual(barrierTimeline(f.observation,f.headgear,5000).breaks,[]);
  assert.deepEqual(f.timeline.removals,[]);
  assert.deepEqual(f.timeline.hits,[.1,.65]);
  const stale=edit(faster,{kind:'gear-selection',slotIndex:2,value:''});
  assert.equal(total(stale).dps,null);
  assert.match(total(stale).blockers.join(' '),/장벽 획득 방식/);
  assert.equal(JSON.stringify(base),snapshot);
});
test('SS14 gain attempts, expiry, independent loss and pending ID-based removal use the selected window',async()=>{
  const d=timed(firebird,'0, 0.12, 0.5','0.1, 0.3, 0.6');
  const r=calc(d);
  const schedule=r.componentProjection.firebird.timeline;
  assert.deepEqual(schedule.gains,[0,.5]);
  assert.deepEqual(schedule.ignored,[.12]);
  assert.deepEqual(schedule.hits,[.1,.6]);
  assert.deepEqual(schedule.misses,[.3]);
  assert.deepEqual(schedule.removals,[.2,.7]);
  close(r.fullDps.dps,2306.25);
  for(const doc of [open(save(d)),await decodeBuildCode(await encodeBuildCode(d))]){
    assert.deepEqual(calc(doc).componentProjection.firebird.timeline,schedule);
    close(total(doc).dps,r.fullDps.dps);
  }
  close(total(timed(firebird,'0,0.15','0.1,0.3','0.12')).dps,1153.125);
  close(total(timed(firebird,'0,0.21','0.1,0.3','0.12')).dps,1153.125);
  close(total(timed(firebird,'0,0.21','0.1,0.3,0.5','0.12')).dps,2306.25);
  close(total(timed(firebird,'0,9','10.001','',11)).dps,0);
  close(total(timed(firebird,'0,10.001','10.002','',11)).dps,1153.125/11);
  close(total(timed(firebird,'0,0.1','0.1')).dps,1153.125);
  close(total(timed(firebird,'0.7','0.1')).dps,0);
  close(total(input(d,'firebird:mode',0)).dps,2306.25);
  for(const v of ['-1','2e2','0.0001','<p>'])assert.throws(()=>input(d,'firebird:damageTimes',v));
  assert.throws(()=>input(d,'firebird:gainTimes','0,0.1,0.1'));
  const panel=renderResultConditions({document:d,report:r});
  assert.match(panel,/재획득 무시 1회/);
  assert.match(panel,/data-key="firebird:gainTimes"/);
  assert.doesNotMatch(panel,/data-key="firebird:rate"/);
});

test('SS14 unresolved ties and partial observations never reuse an inactive rate',()=>{
  for(const d of [timed(firebird,'0','0'),timed(firebird,'0,0.2','0.1'),timed(firebird,'0','1'),
    timed(firebird,'0','0.5','0.5'),input(firebird,'firebird:mode',1)]){
    const r=calc(d);
    assert.equal(r.fullDps.dps,null);
    assert.equal(calculateEditorSeasonBuild(d.targetBuild).assumedDps.dps,null);
    assert.ok(inputDestinations(r,r.fullDps.blockers[0])[0].key.startsWith('firebird:'));
  }
});

test('SS14 1000040 separates attacker deduplication from the cooldown shared by different attackers',async()=>{
  const duplicate=timed(firebird,'0,0.6','0.1,0.10,0.100,0.5,0.5,0.7');
  const report=calc(duplicate);
  close(report.fullDps.dps,2306.25);
  assert.equal(report.componentProjection.firebird.timeline.unclassified,2);
  assert.match(renderResultConditions({document:duplicate,report}),/data-key="firebird:sameTick"/);
  close(total(input(duplicate,'firebird:sameTick',0)).dps,2306.25);
  const distinct=input(duplicate,'firebird:sameTick',2);
  const other=calc(distinct).componentProjection.firebird.timeline;
  assert.deepEqual(other.hits,[.1,.7]);
  assert.deepEqual(other.blocked,[.1,.1]);
  assert.equal(other.merged,0);
  const confirmed=input(duplicate,'firebird:sameTick',1);
  for(const doc of [confirmed,open(save(confirmed)),await decodeBuildCode(await encodeBuildCode(confirmed))]){
    const {hits,misses,merged}=calc(doc).componentProjection.firebird.timeline;
    assert.deepEqual(hits,[.1,.7]);
    assert.deepEqual(misses,[.5,.5]);
    assert.equal(merged,2);
    close(total(doc).dps,2306.25);
  }
  const changed=calc(input(confirmed,'firebird:damageTimes','0.2,0.2')).componentProjection.firebird;
  assert.equal(changed.observation.sameTick,undefined);
  assert.deepEqual(changed.timeline.hits,[.2]);
  const single=input(confirmed,'firebird:damageTimes','0.1');
  assert.doesNotMatch(renderResultConditions({document:single,report:calc(single)}),/data-key="firebird:sameTick"/);
  close(total(timed(firebird,'0.5','0.1,0.1')).dps,0);
});

test('SS14 the breaking hit can trigger 1750. Different sources can instead break a barrier while 1750 cools',async()=>{
  const id='gear-tlidb-com-cn-webbed-arcane-headscarf';
  const hat=wear(input(firebird,'firebird:gained',''),2,id,r=>r.max);
  const key=entry(calc(hat),id).controls.find(c=>c.stat==='webbed_break_hits').key;
  const threshold=edit(hat,{kind:'gear-roll',slotIndex:2,key,value:3});
  const example=timed(threshold,'0,0.3','0.1,0.35,0.35,0.55');
  const unknown=calc(example);
  assert.equal(unknown.fullDps.dps,null);
  assert.equal(inputDestinations(unknown,unknown.fullDps.blockers[0])[0].key,'firebird:sameTick');
  for(const source of [1,2]){
    const edited=input(example,'firebird:sameTick',source);
    for(const doc of [edited,open(save(edited)),await decodeBuildCode(await encodeBuildCode(edited))]){
      const r=calc(doc),clock=r.componentProjection.firebird.timeline;
      assert.deepEqual(clock.hits,source===1?[.1,.55]:[.1]);
      assert.deepEqual(clock.breaks,source===1?[.55]:[.35]);
      assert.deepEqual(clock.blocked,source===1?[.35]:[.35,.35]);
      assert.deepEqual(clock.removals,[.2]); // failed attempts do not enqueue 302
      assert.deepEqual(clock.misses,source===1?[]:[.55]);
      close(r.fullDps.dps,512.47458*(source===1?2:1));
      assert.match(renderResultConditions({document:doc,report:r}),/두건으로 장벽 파괴 1회/);
    }
  }
  assert.equal(JSON.stringify(base),snapshot);
});

test('SS14 the number of distinct attackers is needed only if possible explosion times differ',async()=>{
  const id='gear-tlidb-com-cn-webbed-arcane-headscarf';
  const hat=wear(input(firebird,'firebird:gained',''),2,id,r=>r.max);
  const key=entry(calc(hat),id).controls.find(c=>c.stat==='webbed_break_hits').key;
  const armor=edit(hat,{kind:'gear-roll',slotIndex:2,key,value:3});
  const either=timed(armor,'0,0.3','0.1,0.35,0.35');
  const automatic=calc(either);
  close(automatic.fullDps.dps,512.47458);
  assert.equal(automatic.componentProjection.firebird.timeline.uncertainBreaks,true);
  const three=input(either,'firebird:damageTimes','0.1,0.35,0.35,0.35,0.55');
  const custom=input(three,'firebird:sameTick',3);
  assert.equal(total(custom).dps,null);
  assert.match(renderResultConditions({document:custom,report:calc(custom)}),/data-key="firebird:attackersAt350"/);
  const one=input(custom,'firebird:attackersAt350',1);
  close(total(one).dps,1024.94916);
  const two=input(one,'firebird:attackersAt350',2);
  for(const copy of [two,open(save(two)),await decodeBuildCode(await encodeBuildCode(two))]){
    const r=calc(copy),t=r.componentProjection.firebird.timeline;
    assert.deepEqual([t.hits,t.breaks,t.blocked,t.merged],[[.1],[.35],[.35,.35],1]);
    close(r.fullDps.dps,512.47458);
  }
  assert.throws(()=>input(two,'firebird:attackersAt350',4));
  assert.throws(()=>input(two,'firebird:attackersAt351',2));
  const edited=input(two,'firebird:damageTimes','0.1,0.35,0.35,0.55');
  assert.equal(edited.targetBuild.ss14Inputs.dps.firebird.attackersAt350,undefined);
  assert.equal(total(edited).dps,null);
  assert.equal(JSON.stringify(base),snapshot);
});

test('SS14 mixed attack batches preserve the counter across gains and deduplicate per tick, never globally',()=>{
  const hat={limit:{value:4000,roll:{min:4000,max:5000}},count:{value:3,roll:{min:1,max:5}}};
  const config={seconds:1,gainTimes:'0,0.3',damageTimes:'0.1,0.1,0.35,0.35,0.55'};
  const run=(a,b)=>barrierTimeline({...config,sameTick:3,attackersAt100:a,attackersAt350:b},hat,100);
  assert.deepEqual(run(1,1).hits,[.1,.55]);
  assert.deepEqual(run(2,1).hits,[.1]);
  assert.deepEqual(run(1,2).hits,[.1]);
  assert.deepEqual(run(2,2).hits,[.1]);
  assert.equal(barrierTimeline(config,hat,100).field,'sameTick');
  const known=barrierTimeline({...config,sameTick:3,attackersAt100:2},hat,100);
  assert.deepEqual(known.hits,[.1]);
  assert.deepEqual(known.breaks,[.35]);
});

test('SS14 failed attempts do not extend the clock, and queued removal targets the current barrier',()=>{
  const doc=timed(firebird,'0,0.21','0.1,0.11,0.2,0.499,0.5');
  const r=calc(doc),window=r.componentProjection.firebird.timeline;
  assert.deepEqual(window.hits,[.1,.5]);
  assert.deepEqual(window.removals,[.2,.6]);
  close(r.fullDps.dps,2306.25);
  const example={seconds:1,gainTimes:'0,0.22',damageTimes:'0.1,0.299,0.3'};
  assert.deepEqual(barrierTimeline(example).hits,[.1]);
  assert.deepEqual(barrierTimeline(example,null,0,2).hits,[.1,.3]);
  assert.ok(barrierTimeline(example,null,0,NaN).problem);
  close(total(input(firebird,'firebird:rate',4)).dps,4*1153.125);
  const f=calc(doc).componentProjection.firebird;
  assert.equal(f.card.cooldown,.4);
  const gear={limit:{value:4000,roll:{min:4000,max:5000}},count:{value:1,roll:{min:1,max:5}}};
  const early=barrierTimeline({seconds:1,gainTimes:'0,0.15',damageTimes:'0.1,0.55'},gear,100);
  assert.deepEqual(early.hits,[.1]);
  assert.deepEqual(early.breaks,[.1]);
  assert.deepEqual(early.removals,[.2]);
  assert.deepEqual(early.misses,[.55]);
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
  assert.deepEqual(t.attempts,[0,4.999,10]);
  assert.deepEqual(t.casts,[0,10]);
  close(t.rate,2/12);
  close(t.attemptRate,5/12);
  close(t.uptime,8/12);
  close(total(duration(recorded,20)).triggers[0].uptime,12/20);
  const ready=edit(valid,{kind:'bing-event',key:'ms',rowIndex:2,value:4900});
  assert.deepEqual(total(ready).triggers[0].casts,[0,5,10]);
  const fast=periodicMediumClock(.04,.1,5,1);
  close(fast.acceptedRate,1/.12);
  close(fast.period,5.04);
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
const terrain='supports-tlidb-com-cn-terrain-of-malice';
function areaZone(doc,supportIndex=2,rowIndex=1,position=1) {
  const loc={rowIndex,supportIndex};
  doc=edit(edit(doc,{kind:'support-count',...loc,value:supportIndex+1}),
    {kind:'support-selection',...loc,value:terrain});
  if(position===null)return doc;
  return edit(doc,{kind:'support-condition',rowIndex,supportIndex:0,key:'snapshot-2089',value:position});
}
test('SS14 timed curses affect only their matching pools under the selected uniform damage condition',()=>{
  const baseline=765*1.5*1.025*1.25;
  for(const name of ['biting-cold','corruption','electrocute','entangled-pain','scorch','timid','vulnerability']){
    const d=run(base,perpetual,0,'skills-tlidb-com-cn-'+name);
    const r=total(d);
    close(r.triggers[0].period,.6);
    close(r.triggers[0].uptime,1);
    close(r.dps,baseline*(['biting-cold','timid'].includes(name)?1.39:1));
    const zone=total(areaZone(d,1));
    close(zone.triggers[0].period,6.8);
    close(zone.triggers[0].uptime,6/6.8);
    close(zone.dps,baseline*(['biting-cold','timid'].includes(name)?1+.39*6/6.8:1));
    close(total(condition(d,0)).dps,baseline);
  }
  const spellCurse=run(charged,spell,0,'skills-tlidb-com-cn-biting-cold');
  close(total(spellCurse).dps,7174.74375*1.39);
  close(total(areaZone(spellCurse,1)).dps,7174.74375*(1+.39*6/8));
  close(total(run(base,spell,0,'skills-tlidb-com-cn-biting-cold')).dps,baseline);
});
const scorch='skills-tlidb-com-cn-scorch';
function deepen(doc){
  const slot={rowIndex:1,supportIndex:1};
  return edit(edit(doc,{kind:'support-count',...slot,value:Math.max(2,doc.targetBuild.skills.active[1].unlockedSupportCount)}),
    {kind:'support-selection',...slot,value:'supports-ss14-current-deepened-curse'});
}
test('SS14 periodic curse and delayed multiplier apply jointly at explosion timestamps and survive both round trips',async()=>{
  const clock=timed(firebird,'0,2,6.2,6.8','0.2,2.3,6.45,6.95','',10);
  const regular=run(clock,perpetual,0,scorch);
  close(total(condition(regular,2)).dps,461.25*1.39);
  close(total(deepen(regular)).dps,461.25*1.39*1.05);
  const uniform=areaZone(regular);
  const aligned=condition(uniform,2);
  const d=deepen(aligned);
  close(total(clock).dps,461.25);
  close(total(aligned).dps,1153.125/10*(1+3*1.39));
  close(total(deepen(uniform)).dps,461.25*(.8+2*1.39+4*1.39*1.05)/6.8);
  close(total(condition(d,0)).dps,461.25);
  for(const doc of [d,open(save(d)),await decodeBuildCode(await encodeBuildCode(d))]){
    const r=total(doc),t=r.triggers[0];
    assert.deepEqual([t.hitCount,t.activeHits,t.matureHits],[4,3,1]);
    close(t.casts[1],6.8);
    close(r.dps,1153.125/10*(1+2*1.39+1.39*1.05));
    const s={document:doc,report:calculateEditorSeasonBuild(doc.targetBuild),calculationIndex:1};
    assert.match(renderSkillCalculation(s),/3 \/ 4회/);
    assert.match(renderSkillCalculation(s),/1 \/ 4회/);
  }
  for(const moment of ['2','6','6.8']){
    const tied=input(d,'firebird:damageTimes',moment);
    assert.equal(total(tied).dps,null);
    assert.match(total(tied).blockers.join(' '),/순서는 미지원/);
  }
  assert.equal(total(input(d,'firebird:mode',0)).dps,null);
  close(total(input(d,'firebird:damageTimes','없음')).dps,0);
});
test('SS14 regular curse and Terrain of Malice use separate graphs, positions and base cooldowns',async()=>{
  const clock=timed(firebird,'0,2,6.2,6.8','0.2,2.3,6.45,6.95','',10);
  const normal=deepen(condition(run(clock,perpetual,0,scorch),2));
  const r=total(normal);
  assert.deepEqual(r.triggers[0].hitStages,[1,2,2,2]);
  assert.equal(r.triggers[0].baseCooldown,.5);
  close(r.triggers[0].cooldown,.5/1.2);
  const unbound=areaZone(normal,2,1,null),incomplete=calc(unbound);
  assert.equal(incomplete.fullDps.dps,null);
  const notes=renderReasons({report:incomplete},incomplete.fullDps.blockers);
  assert.equal(notes.match(/대상 위치 입력 필요/g)?.length,1);
  assert.match(notes,/data-field-key="snapshot-2089"/);
  const inside=condition(unbound,1,'snapshot-2089');
  for(const doc of [inside,open(save(inside)),await decodeBuildCode(await encodeBuildCode(inside))]){
    const calcArea=total(doc),active=calcArea.triggers[0];
    assert.equal(active.baseCooldown,8);
    assert.deepEqual(active.hitStages,[1,2,0,1]);
    close(calcArea.dps,604.17984);
    const outside=total(condition(doc,0,'snapshot-2089'));
    assert.deepEqual(outside.triggers[0].hitStages,[0,0,0,0]);
    close(outside.dps,461.25);
    const crossed=total(condition(doc,2,'snapshot-2089'));
    assert.equal(crossed.dps,null);
    assert.equal(crossed.blockers.length,1);
    assert.match(crossed.blockers[0],/도중에 악의의 영역.*미지원/);
    const removed=edit(doc,{kind:'support-selection',rowIndex:1,supportIndex:2,value:''});
    close(total(removed).dps,r.dps);
    assert.doesNotMatch(renderResultConditions({document:removed,report:calc(removed)}),/data-key="snapshot-2089"/);
  }
  const normalPanel=renderSkillCalculation({document:normal,report:calc(normal),calculationIndex:1});
  assert.match(normalPanel,/일반 저주 · 설치본 기준/);
  assert.match(normalPanel,/TLIDB 표기 8초/);
  assert.equal(JSON.stringify(base),snapshot);
});

test('SS14 recorded Spell Burst reuses the barrier window, not a separate duration or an average curse uptime',async()=>{
  const clock=timed(observed(observedBursts()),'0,2,6.2,6.8,9.9','0.2,2.3,6.45,6.95,10.2','',12);
  const regular=deepen(condition(attach(clock,spell,0,scorch),2));
  assert.deepEqual(total(regular).triggers[0].casts,[0,4.999,10]);
  assert.deepEqual(total(regular).triggers[0].hitStages,[1,2,2,2,2]);
  const d=areaZone(regular);
  const baseline=total(condition(d,0)).dps;
  assert.ok(baseline>0);
  for(const doc of [d,open(save(d)),await decodeBuildCode(await encodeBuildCode(d))]){
    const r=total(doc),t=r.triggers[0];
    assert.deepEqual(t.casts,[0,10]);
    assert.deepEqual([t.seconds,t.hitCount,t.activeHits,t.matureHits],[12,5,3,1]);
    close(r.dps,baseline*(2+2*1.39+1.39*1.05)/5);
    assert.doesNotMatch(renderResultConditions({document:doc,report:calc(doc)}),/data-key="snapshot-2088"/);
  }
  assert.equal(JSON.stringify(base),snapshot);
});
function prolong(doc){
  const slot={rowIndex:1,supportIndex:2};
  return edit(edit(doc,{kind:'support-count',...slot,value:3}),
    {kind:'support-selection',...slot,value:'supports-tlidb-com-cn-extended-duration'});
}
const impacts=(doc,times,seconds=10)=>input(input(input(doc,'firebird:mode',2),
  'firebird:seconds',seconds),'firebird:impactTimes',times);

test('SS14 linked recovery gates 1750 once, without re-timing observed hits or observed rates',async()=>{
  const reduce='supports-tlidb-com-cn-cooldown-reduction';
  const normal=timed(firebird,'0,0.25','0.1,0.46');
  const speedy=support(normal,reduce);
  const before=calc(normal),after=calc(speedy);
  assert.deepEqual(before.componentProjection.firebird.timeline.hits,[0.1]);
  assert.deepEqual(after.componentProjection.firebird.timeline.hits,[0.1,0.46]);
  close(before.componentProjection.firebird.timeline.cooldown,0.4);
  close(after.componentProjection.firebird.timeline.cooldown,0.4/1.225);
  assert.deepEqual(after.fullDps.blockers,[]);
  close(before.fullDps.dps,1153.125);
  close(after.fullDps.dps,2306.25);
  close(total(input(speedy,'firebird:damageTimes','0.1,0.41')).dps,1153.125);
  close(total(impacts(speedy,'0.1,0.2',1)).dps,2306.25);
  close(total(bind(support(firebird,reduce),1000,4)).dps,4612.5);
  close(total(open(save(speedy))).dps,2306.25);
  close(total(await decodeBuildCode(await encodeBuildCode(speedy))).dps,2306.25);
  assert.equal(JSON.stringify(base),snapshot);
});

test('SS14 all seven curses reuse one delay on continuous reapplication. No second multiplier is stacked',async()=>{
  const doc=timed(firebird,'0,2,6.2,6.8','0.2,2.3,6.45,6.95','',10);
  for(const name of ['scorch','biting-cold','timid','vulnerability','electrocute','corruption','entangled-pain']){
    const d=prolong(deepen(condition(run(doc,perpetual,0,'skills-tlidb-com-cn-'+name),2)));
    const r=total(d),t=r.triggers[0];
    close(t.duration,7.35);
    close(t.period,.6);
    assert.equal(t.refreshes,16);
    assert.deepEqual(t.hitStages,[1,2,2,2]);
    const area=total(areaZone(d,3)).triggers[0];
    close(area.period,6.8);
    assert.equal(area.refreshes,1);
    assert.deepEqual(area.hitStages,t.hitStages);
    const applied=['scorch','timid'].includes(name)?1.39:1;
    close(r.dps,1153.125/10*applied*(1+3*1.05));
    close(total(condition(d,1)).dps,461.25*applied*1.05);
    close(total(condition(d,0)).dps,461.25);
    if(name!=='scorch')continue;
    const measured=impacts(d,'6.8,0.2,2.1,7.1,9');
    for(const copy of [measured,open(save(measured)),await decodeBuildCode(await encodeBuildCode(measured))]){
      const report=calc(copy);
      assert.deepEqual(report.componentProjection.firebird.timeline.hits,[.2,2.1,6.8,7.1,9]);
      assert.deepEqual(report.fullDps.triggers[0].hitStages,[1,2,2,2,2]);
      close(report.fullDps.dps,1153.125/10*1.39*(1+4*1.05));
      const panel=renderResultConditions({document:copy,report});
      assert.match(panel,/data-key="firebird:impactTimes"/);
      assert.doesNotMatch(panel,/data-key="firebird:(damageTimes|sameTick|rate|gainTimes)"/);
      close(total(input(copy,'firebird:mode',1)).dps,r.dps);
    }
    for(const bad of ['-1','0.0001','NaN','2e0'])assert.throws(()=>impacts(d,bad));
    assert.equal(total(impacts(d,'10')).dps,null);
    close(total(impacts(d,'없음')).dps,0);
    close(total(impacts(d,'0.1,0.1,0.15')).dps,3*1153.125/10*1.39);
  }
  assert.equal(JSON.stringify(base),snapshot);
});

test('SS14 observed Spell Burst: overlap keeps maturity, a gap resets, exact expiry only blocks affected hits',async()=>{
  const clock=impacts(observed(observedBursts()),'0.2,2.3,7.2,7.7,9.6',12);
  const regular=prolong(deepen(condition(attach(clock,spell,0,scorch),2)));
  const d=areaZone(regular,3);
  const recast=ms=>edit(d,{kind:'bing-event',key:'ms',rowIndex:4,value:ms});
  const twoCasts=edit(edit(regular,{kind:'bing-event-remove',rowIndex:3}),{kind:'bing-event-remove',rowIndex:2});
  const regularRecast=ms=>edit(twoCasts,{kind:'bing-event',key:'ms',rowIndex:2,value:ms});
  for(const [ms,stages] of [[7000,[1,2,2,2,2]],[7400,[1,2,2,1,2]]]){
    const example=recast(ms);
    assert.deepEqual(total(regularRecast(ms)).triggers[0].hitStages,stages);
    close(total(regularRecast(ms)).dps,total(example).dps);
    for(const copy of [example,open(save(example)),await decodeBuildCode(await encodeBuildCode(example))]){
      const r=total(copy);
      assert.deepEqual(r.triggers[0].hitStages,stages);
      close(r.dps,ms===7000?1583.60963:1568.38261);
    }
  }
  const tied=recast(7350);
  assert.equal(total(regularRecast(7350)).dps,null);
  // The intermediate ordinary reapplication prevents an expiration at 7.35 s.
  const renewed=total(edit(regular,{kind:'bing-event',key:'ms',rowIndex:4,value:7350}));
  assert.deepEqual(renewed.triggers[0].casts,[0,4.999,7.35]);
  close(renewed.dps,1583.60963);
  assert.equal(total(tied).dps,null);
  assert.match(total(tied).blockers.join(' '),/저주 만료와 재발동/);
  assert.deepEqual(total(impacts(tied,'0.2,2.3,7.2,9.6',12)).triggers[0].hitStages,[1,2,2,2]);
  assert.equal(total(impacts(tied,'7.35',12)).dps,null);
  assert.equal(JSON.stringify(base),snapshot);
});

test('SS14 Two-Headed Crow aligns two curses per hit, including a delayed and a different elemental multiplier',async()=>{
  function second(doc,tier=0,host='skills-tlidb-com-cn-timid'){
    const slot={rowIndex:2,supportIndex:0};
    let d=support(select(doc,2,host),perpetual,2);
    d=edit(d,{kind:'support-tier',...slot,value:tier});
    const controls=calc(d).components.find(c=>c.id===perpetual).calculations.find(e=>e.rowIndex===2).controls;
    for(const {key,min} of controls)d=edit(d,{kind:'support-roll',...slot,key,value:min});
    return areaZone(edit(d,{kind:'support-condition',...slot,key:'snapshot-2087',value:2}),1,2);
  }
  const setup=d=>areaZone(condition(run(d,perpetual,0,scorch),2));
  const doc=timed(firebird,'0,2,6.2,6.8','0.2,2.3,6.45,6.95','',10);
  assert.match(total(second(setup(doc))).blockers.join(' '),/동시 저주 상한/);
  let pair=edit(doc,{kind:'spirit-selection',slotIndex:0,value:'spirits-tlidb-com-cn-awooawoo-violet'});
  for(const key of ['midRing1','midRing2'])
    pair=edit(pair,{kind:'destiny-selection',slotIndex:0,key,value:'destiny-dual-kismet-two-headed-crow'});
  const baseDps=total(pair).dps,bonus=1+.39*.95;
  close(baseDps,600.5475);
  const first=setup(pair),both=second(first),delayed=second(deepen(first));
  close(total(both).dps,baseDps*(1+3*bonus**2)/4);
  for(const d of [delayed,open(save(delayed)),await decodeBuildCode(await encodeBuildCode(delayed))]){
    assert.deepEqual(total(d).triggers.map(t=>t.hitStages),[[1,2,0,1],[1,1,0,1]]);
    close(total(d).dps,baseDps*(1+3.05*bonus**2)/4);
  }
  close(total(second(deepen(first),3)).dps,baseDps*(1+2.05*bonus**2+bonus)/4);
  const cold='skills-tlidb-com-cn-biting-cold';
  close(total(second(deepen(first),0,cold)).dps,total(deepen(first)).dps);
  const mixed=calc(condition(both,1));
  assert.equal(mixed.fullDps.dps,null);
  assert.equal(inputDestinations(mixed,mixed.fullDps.blockers[0])[0].key,'snapshot-2087');
  close(total(second(condition(first,1),0,cold)).dps,total(condition(first,1)).dps);
  // A fixed cold addition shares the hit bonus, but not the fire bonus.
  const extra=support(pair,'supports-tlidb-com-cn-added-cold-damage');
  const extraDps=total(extra).dps-baseDps;
  assert.ok(extraDps>0);
  close(total(second(setup(extra))).dps,baseDps*(1+3*bonus**2)/4+extraDps*(1+3*bonus)/4);
  assert.equal(JSON.stringify(base),snapshot);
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
