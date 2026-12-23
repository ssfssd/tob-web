import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultBuild } from '../src/engine.js';
import { prepareSeasonMigration } from '../src/seasonMigration.js';
import { createSeasonWorkspace, editSeasonWorkspace as edit, exportSeasonWorkspace as dump, importSeasonWorkspace as open } from '../src/seasonWorkspace.js';
import { encodeBuildCode, decodeBuildCode } from '../src/seasonBuildCode.js';
import { calculateSeasonBuild as calculate } from '../src/seasonBuild.js';
import {renderSeasonNumericStats} from '../src/seasonNumericStatsView.js';
const id='gear-tlidb-com-cn-law-of-greed', auraId='skills-ss14-current-precise-spell-amplification';
const blank=()=>edit(createSeasonWorkspace(prepareSeasonMigration(createDefaultBuild())),{kind:'character-input',key:'intelligence',value:366});
const gear=(d,value=id,slotIndex=4)=>edit(d,{kind:'gear-selection',slotIndex,value});
const raw=(d,f)=>{const x=structuredClone(d);f(x.targetBuild);return x;};
const values=(d)=>calculate(d.targetBuild).character.values;
const fixture=()=>gear(blank());
const roll=(d)=>edit(d,{kind:'gear-roll',slotIndex:4,key:'tlidb-gear-tooltip:'+id+':1:max_mana',value:25});
const aura=(d,value)=>{const x=edit(d,{kind:'skill-selection',rowIndex:5,value:auraId});
return value===undefined?x:edit(x,{kind:'component-condition',key:'skills.netherBuff.5:nether-buff-5',value});};
test('verified ordinary slot seals 10%; free MP requires max-mana roll',()=>{
 const d=fixture();assert.equal(values(d).reservedManaPercent,10);assert.equal(values(d).unreservedMana,null);
 const r=values(roll(d));assert.equal(r.mana,838.125);assert.equal(r.unreservedMana,754.3125);
});
test('Aura on adds 50; explicitly off does not; unknown activation holds',()=>{
 assert.equal(values(aura(fixture(),1)).reservedManaPercent,60);
 assert.equal(values(aura(fixture(),0)).reservedManaPercent,10);
 assert.equal(values(aura(fixture())).reservedManaPercent,null);
});
test('stale unsupported corrosion, custom sources and invalid slots hold',()=>{
 for (const f of [
  b=>{b.gear.slots[4].corrupted=true;},
  b=>{b.ss14Inputs.gear[4].sourcePageSha256='0'.repeat(64);},
  b=>{b.customAffixes='+30 % Sealed Mana Compensation';},
  b=>{b.gear.slots[0]=b.gear.slots[4];b.gear.slots[4]=null;},
 ]) {const r=values(raw(fixture(),f));assert.equal(r.reservedManaPercent,null);assert.equal(r.unreservedMana,null);}
});
test('native open restores source binding and exact value; removal clears',async()=>{
 const d=roll(fixture());
 for(const x of [open(dump(d)),await decodeBuildCode(await encodeBuildCode(d))]){
  assert.equal(values(x).reservedManaPercent,10);assert.equal(values(x).unreservedMana,754.3125);
  assert.equal(values(gear(x,'')).reservedManaPercent,0);
 }
});

test('목걸이의 직접 봉인과 오라 봉인을 구분하고 보상은 오라에 한 번만 적용한다',()=>{
  const chosen=roll(fixture());
  const withAura=aura(chosen,1);
  const crown=gear(withAura,'gear-tlidb-com-cn-fiend-crown',2);
  const key=calculate(crown.targetBuild).components.find(c=>c.id.endsWith('-fiend-crown')).calculations[0]
    .controls.find(c=>c.stat==='sealed_mana_compensation').key;
  const d=edit(crown,{kind:'gear-roll',slotIndex:2,key,value:20});
  const report=calculate(d.targetBuild),rows=report.character.manaReservations;
  assert.equal(rows.length,2);
  assert.equal(rows.find(r=>r.gearSlot===4).applied,10);
  assert.equal(rows.find(r=>r.rowIndex===5).applied,41.66666667);
  assert.equal(report.character.values.reservedManaPercent,51.66666667);
  const back=gear(d,'',2);
  assert.equal(values(back).reservedManaPercent,60);
  assert.equal(values(back).unreservedMana,335.25);
  assert.equal(values(gear(back,'')).reservedManaPercent,50);
  assert.equal(values(blank()).reservedManaPercent,0);
  const html=renderSeasonNumericStats(report);
  assert.match(html,/data-role="mana-reservation-gear-4"[\s\S]*?data-ss14-action="inspect-gear" data-index="4"[\s\S]*?>탈법<\/button>/);
  assert.doesNotMatch(html,/mana-reservation-undefined/);
});

test('침식 봉인 1~5%는 선택값만 사용하며 해제·재장착과 두 저장 형식에서 중복되지 않는다',async()=>{
  const normal=roll(fixture());
  const toggle={kind:'gear-corrosion',slotIndex:4,key:'51528461',value:true};
  const changed=edit(normal,toggle);
  const entry=calculate(changed.targetBuild).components.find(c=>c.id===id).calculations[0];
  const control=entry.controls.find(c=>c.stat==='sealed_mana_percent');
  assert.ok(control);
  assert.deepEqual([control.min,control.max,control.value],[1,5,'']);
  assert.equal(values(changed).reservedManaPercent,null);
  assert.equal(values(changed).unreservedMana,null);
  const change=value=>edit(changed,{kind:'gear-roll',slotIndex:4,key:control.key,value});
  for(const n of [0,6])assert.throws(()=>change(n));
  for(const n of [1,3,5]){
    const selected=change(n);
    for(const d of [selected,open(dump(selected)),await decodeBuildCode(await encodeBuildCode(selected))]){
      const report=calculate(d.targetBuild);
      const row=report.character.manaReservations.find(r=>r.gearSlot===4);
      assert.equal(row.receipt.modifierId,'51528460');
      assert.equal(report.character.values.reservedManaPercent,n);
      assert.equal(report.character.values.unreservedMana,838.125*(100-n)/100);
      const reverted=edit(d,{...toggle,value:false});
      assert.equal(values(reverted).reservedManaPercent,10);
      assert.equal(values(edit(reverted,toggle)).reservedManaPercent,null);
    }
  }
  assert.equal(values(edit(normal,{...toggle,key:'51528421'})).reservedManaPercent,10);
  assert.equal(values(normal).unreservedMana,754.3125);
});

test('출처나 한 줄의 공유 수치가 어긋나면 사용 가능 MP를 확정하지 않는다',()=>{
  const d=roll(fixture());
  const mismatch=raw(d,b=>{b.ss14Inputs.gear[4].rolls['tlidb-gear-tooltip:'+id+':1:max_life']=20;});
  assert.equal(values(mismatch).unreservedMana,null);
  const wrong=raw(d,b=>{b.ss14Inputs.gear[4].sourcePageSha256='0'.repeat(64);});
  assert.equal(values(wrong).reservedManaPercent,null);
  const corroded=edit(d,{kind:'gear-corrosion',slotIndex:4,key:'51528461',value:true});
  assert.equal(values(raw(corroded,b=>{b.ss14Inputs.gear[4].corrosion.ko='0'.repeat(64);})).reservedManaPercent,null);
  assert.equal(calculate(d.targetBuild).character.manaReservations[0].receipt.modifierId,'51528461');
});
