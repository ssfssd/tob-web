import test from 'node:test';
import assert from 'node:assert/strict';
import { ss14DpsDocument } from './fixtures/ss14DpsFixture.mjs';
import { theaCombatDocument } from './fixtures/ss14TheaCombatFixture.mjs';
import { WEAPON_FIELDS } from '../src/seasonWeaponInputs.js';
import { calculateSeasonBuild } from '../src/seasonBuild.js';
import { encodeBuildCode,decodeBuildCode } from '../src/seasonBuildCode.js';
import { editSeasonWorkspace as edit,exportSeasonWorkspace,importSeasonWorkspace } from '../src/seasonWorkspace.js';
import { inputDestinations } from '../src/seasonInputRequirements.js';
import { supportClauseModel } from '../src/seasonSupportConditions.js';
import { inspectSeasonSupport, seasonSupportItem, seasonSupportOptions } from '../src/seasonSupport.js';

const calc=d=>calculateSeasonBuild(d.targetBuild,{sourceBuild:d.sourceBuild});
const total=d=>calc(d).fullDps.dps;
const check=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<.0002,x+' / '+y);
const slot={rowIndex:0,supportIndex:0};
const equip=(doc,value)=>edit(doc,{kind:'support-selection',...slot,value});
const make=()=>edit(ss14DpsDocument(),{kind:'support-count',rowIndex:0,value:3});
const support=(d,id)=>calc(d).components.find(c=>c.id===id).calculations[0];
const dps=(doc,fields)=>Object.entries(fields).reduce((d,[key,value])=>edit(d,{kind:'dps-input',key,value}),doc);
const choose=(doc,value)=>edit(doc,{kind:'support-condition',...slot,key:'snapshot-1000',value});

test('정지 중 중첩은 곱연산하고 빌드 공유·복원과 해제 시 입력을 분리한다',async()=>{
  const d=make(), original=structuredClone(d), v=total(d);
  const id='supports-tlidb-com-cn-willpower';
  const missing=equip(d,id);
  assert.equal(total(missing),null);
  const data=support(missing,id);
  assert.equal(inputDestinations(calc(missing),data.blockers[0])[0].key,'snapshot-1000');
  for(const n of [0,1,6]){
    const next=choose(missing,n);
    check(total(next),v*1.06**n);
    check(total(importSeasonWorkspace(exportSeasonWorkspace(next))),total(next));
    check(total(await decodeBuildCode(await encodeBuildCode(next))),total(next));
    check(total(equip(next,'')),v);
  }
  for(const n of [-1,.5,7])assert.throws(()=>choose(missing,n));
  assert.deepEqual(d,original);
});
test('활력 상환은 소수 비율도 보존하고 15% 단위로 중첩하며 상한 이후 증가하지 않는다',async()=>{
  const d=make(), v=total(d), s=equip(d,'supports-ss14-current-vigor-restitution');
  for(const [n,exponent] of [[0,0],[14.95,0],[15,1],[299.99,19],[300,20],[345,20]]){
    const variant=edit(s,{kind:'support-condition',...slot,key:'snapshot-2000',value:n});
    check(total(variant),v*1.012**exponent);
    const restored=await decodeBuildCode(await encodeBuildCode(variant));
    assert.deepEqual(restored.targetBuild.ss14Inputs.supports,variant.targetBuild.ss14Inputs.supports);
    check(total(restored),total(variant));
  }
});

test('촉발체 등급의 수치만 계산하고 T0에 없는 간격이나 페널티를 만들지 않는다',()=>{
  const media=seasonSupportOptions().map(({id})=>({id,card:seasonSupportItem(id).tlidbText.en}))
    .filter(({card})=>card.sourceRecordKey.startsWith('Activation_Medium_'));
  assert.equal(media.length,29);
  let trials=0;
  for(const {id,card} of media)for(const tier of card.supportTiers?.length?card.supportTiers.map(t=>t.tier):[undefined]){
    const inspect=(rolls,amount)=>inspectSeasonSupport({supportId:id,level:card.cardLevel??20},{
      ...slot,isTarget:true,binding:{itemId:id,sourcePageSha256:card.sourcePageSha256,tier,rolls,conditions:{'snapshot-1000':amount}},
    });
    const controls=inspect({},0).controls;
    for(const end of controls.length?['min','max']:['fixed']){
      const rolls=Object.fromEntries(controls.map(c=>[c.key,c[end]]));
      const data=inspect(rolls,10);
      assert.match(data.blockers[0],/실제 발동 주기와 대상 계산 미지원/);
      assert.deepEqual(data.effects,[]);
      assert.ok(data.supportFacts.length && data.supportFacts.every(f=>Number.isFinite(f.value)),id);
      const at=(entry,label)=>entry.supportFacts.find(f=>f.label===label)?.value;
      if(tier===0&&card.sourceRecordKey==='Activation_Medium_Rhythm'){
        assert.equal(at(data,'발동 간격'),undefined);
        assert.equal(at(data,'다음 발동 대미지 보너스'),end==='min'?24:27);
        assert.equal(at(inspect(rolls,2),'다음 발동 대미지 보너스'),6);
      }
      if(tier===0&&card.sourceRecordKey==='Activation_Medium_Sentry'){
        assert.equal(at(data,'동시 배치 수량 변화'),undefined);
        assert.equal(at(data,'이동 속도'),undefined);
      }
      if(card.sourceRecordKey==='Activation_Medium_Channel')
        assert.equal(at(data,'지령 발송 수'),Math.floor(10/at(data,'지령 발송에 필요한 중첩')));
      trials++;
    }
  }
  assert.equal(trials,208);
});
test('신속 주법의 세 상태와 일반 크리티컬의 기대값을 구분한다',()=>{
  const d=make(), v=total(d), swift=equip(d,'supports-ss14-current-swiftstep-spell');
  for(const [n,m] of [[0,1],[1,1.27],[2,.75]]) check(total(choose(swift,n)),v*m);
  const crit=equip(d,'supports-tlidb-com-cn-critical-strike-damage-increase');
  check(total(crit),v*(.95+.05*1.5*1.355)/(.95+.05*1.5));
  const noCrit=edit(d,{kind:'offense-input',key:'0',value:0});
  check(total(equip(noCrit,'supports-tlidb-com-cn-critical-strike-damage-increase')),total(noCrit));
});
test('기본 마취 입력을 중복하지 않고 스택별 독립 효과와 공유 원본을 보존한다',()=>{
  const d=make(), id='supports-tlidb-com-cn-electric-punishment';
  for(const n of [0,1,3]){
    const ref=dps(d,{'enemy:numbedStacks':n}), projected=equip(ref,id);
    assert.equal(support(projected,id).conditionControls[0].automatic,true);
    check(total(projected),total(ref)*(n?1.16*(1+.01*n):1));
  }
});
test('보조의 명시적 범위만 수치화하고 조건이 달라진 원문은 거부한다',()=>{
  const row={sourceRecordKey:'Willpower'};
  const lines=['While standing still, gains 1 stack of buff when using the supported skill. Stacks up to 6 time(s)',
    'The buff lasts for another 0.5 s after you start moving',
    '+6 % additional damage for the supported skill for every stack of buffs while standing still (multiplies)'];
  const model=s=>supportClauseModel(row,s.map(sourceText=>({sourceText})),{conditions:{'snapshot-1000':4}});
  assert.equal(model(lines).effects.length,1);
  assert.equal(model(lines.slice(1)),null);
  assert.equal(model(lines.map(t=>t.replace(' (multiplies)',''))),null);
  assert.equal(model(lines.concat(lines)).effects.length,1);
});
test('연속 공격 보조는 같은 확률·증가량을 직접 입력한 티아 복합 전투와 동일하다',()=>{
  let d=edit(theaCombatDocument(),{kind:'thea-event',key:'igniteEnabled',value:0});
  d=edit(d,{kind:'skill-selection',rowIndex:0,value:'skills-tlidb-com-cn-blade-of-glory'});
  d=edit(d,{kind:'support-count',rowIndex:0,value:1});
  d=edit(d,{kind:'offense-input',key:'0',value:0});
  d=dps(d,Object.fromEntries(Object.keys(WEAPON_FIELDS).map(k=>['0:'+k,k==='weaponSpeed'?2:k.startsWith('weaponphysical')?100:0])));
  d=dps(d,{'0:useShare':100,'0:hitChance':100,'0:castRate':.5,'0:multistrikeChance':0,'0:multistrikeIncrement':0,
    '0:resourceAttacks':0,'0:movementAttacks':0,'enemy:fire':0,'enemy:cold':0,'enemy:lightning':0,'enemy:erosion':0});
  const equipped=equip(d,'supports-tlidb-com-cn-multistrike'), result=calc(equipped);
  const ref=calc(dps(d,{'0:multistrikeChance':120,'0:multistrikeIncrement':27}));
  assert.deepEqual(result.fullDps.blockers,[]);
  check(result.fullDps.dps,ref.fullDps.dps);
  assert.ok(result.theaAverage.counts.multistrikes>0);
  assert.equal(result.theaAverage.counts.multistrikes,ref.theaAverage.counts.multistrikes);
  assert.equal(equipped.targetBuild.ss14Inputs.dps.skills[0].multistrikeChance,0);
  check(total(importSeasonWorkspace(exportSeasonWorkspace(equipped))),result.fullDps.dps);
  check(total(equip(equipped,'')),total(d));
});

function blastFixture(critical=500,hitChance=100) {
  let d=edit(make(),{kind:'skill-selection',rowIndex:0,value:'skills-tlidb-com-cn-fire-burst'});
  d=edit(d,{kind:'support-count',rowIndex:0,value:3});
  d=edit(d,{kind:'offense-input',key:'0',value:critical});
  return dps(d,{'enemy:fire':0,'0:useShare':100,'0:hitChance':hitChance});
}
const blastId='supports-ss14-current-fire-burst-violent-blast-magnificent';
const violentBlast=(d,rate)=>edit(d,{kind:'support-selection',rowIndex:0,supportIndex:2,value:blastId,
  supportTier:1,supportRolls:{'range-0':-25},supportConditions:rate===undefined?{}:{'snapshot-2000':rate}});

test('폭열은 원 시전의 적중·크리티컬을 기준으로 한 번만 발동하고 재발동 적중률을 따로 적용한다',()=>{
  for(const [critical,hit] of [[0,100],[500,100],[10000,50]]){
    const d=blastFixture(critical,hit), baseline=total(d);
    assert.ok(baseline>0,JSON.stringify(calc(d).fullDps.blockers));
    assert.equal(total(violentBlast(d)),null);
    for(const rate of [0,50.5,100]){
      const doc=violentBlast(d,rate);
      const expected=baseline*1.2*.75*(1+(critical/10000)*(rate/100));
      assert.deepEqual(calc(doc).fullDps.blockers,[]);
      check(total(doc),expected);
      check(total(importSeasonWorkspace(exportSeasonWorkspace(doc))),expected);
      assert.deepEqual(doc.sourceBuild,d.sourceBuild);
    }
  }
});

test('그림자 늪 고인물은 이동 보너스를 최대로 적용하되 별도 이동 적중을 만들지 않는다',()=>{
  const id='supports-ss14-current-shadow-swamp-still-water-noble';
  const card=seasonSupportItem(id).tlidbText.en;
  assert.match(card.detail,/unable to move/);
  assert.match(card.detail,/movement damage boost to the max/);
  const host='skills-tlidb-com-cn-shadow-swamp';
  let base=edit(ss14DpsDocument(),{kind:'skill-selection',value:host,rowIndex:0});
  base=edit(base,{kind:'support-count',rowIndex:0,value:5});
  base=edit(base,{kind:'offense-input',key:'0',value:500});
  base=dps(base,{'enemy:erosion':0,'enemy:affliction':0,'0:dotUptime':100,
    '0:terraCharges':1,'0:extraHits':0,'0:swampMoved':0});
  const moving=dps(base,{'0:swampMoved':1});
  assert.ok(total(moving)>total(base));
  assert.ok(total(dps(moving,{'0:extraHits':1}))>total(moving));
  const place={rowIndex:0,supportIndex:4};
  let d=edit(dps(base,{'0:extraHits':1}),{kind:'support-selection',...place,value:id,level:5});
  d=edit(d,{kind:'support-tier',...place,value:2});
  d=edit(d,{kind:'support-roll',...place,key:'range-0',value:4});
  const picked=support(d,id);
  assert.deepEqual(picked.blockers,[]);
  assert.ok(picked.mechanics.some(m=>m.kind==='stationary-swamp'));
  const expected=total(moving)*1.20*1.04;
  check(total(d),expected);
  check(total(importSeasonWorkspace(exportSeasonWorkspace(d))),expected);
  check(total(dps(d,{'0:extraHits':0})),expected);
});
