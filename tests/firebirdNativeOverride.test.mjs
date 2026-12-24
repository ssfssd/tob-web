import test from 'node:test';import assert from 'node:assert/strict';
import {getExternalMainSkillOverride as get,FIREBIRD_NECKLACE_ITEM_ID as id} from '../src/skillRuntimeModel.js';
const mk=()=>({selections:{gear:[null,null,null,null,id]},gear:{slots:[null,null,null,null,{itemId:id,legendaryDraft:{corrodedSlotIds:[]},corrupted:false}]}});
const lv=b=>get(null,b,'active',0)?.level;const slot=b=>b.gear.slots[4];
test('normal20/grant slot3 corroded25',()=>{const b=mk();assert.equal(lv(b),20);slot(b).legendaryDraft.corrodedSlotIds=['slot-3'];assert.equal(lv(b),25);});
test('removed/other slot corrosion20 beats stale legacy25',()=>{const b=mk();b.gearLegendaryDrafts={[id]:{corrodedSlotIds:['slot-3']}};b.gearCorruptions={[id]:true};assert.equal(lv(b),20);slot(b).legendaryDraft.corrodedSlotIds=['slot-2'];assert.equal(lv(b),20);});
test('instance25 beats stale legacy20',()=>{const b=mk();slot(b).legendaryDraft.corrodedSlotIds=['slot-3'];b.gearLegendaryDrafts={[id]:{corrodedSlotIds:[]}};assert.equal(lv(b),25);});
test('explicit null/false does not resurrect legacy25',()=>{const b=mk();slot(b).legendaryDraft=null;b.gearLegendaryDrafts={[id]:{corrodedSlotIds:['slot-3']}};b.gearCorruptions={[id]:true};assert.equal(lv(b),20);});
test('nested legacy fallback without explicit slots',()=>{const b=mk();slot(b).legendaryDraft=null;slot(b).corrupted=true;assert.equal(lv(b),25);slot(b).corrupted=false;assert.equal(lv(b),20);});
test('legacy-only documents retained',()=>{const b=mk();delete b.gear;assert.equal(lv(b),20);b.gearCorruptions={[id]:true};assert.equal(lv(b),25);b.gearLegendaryDrafts={[id]:{corrodedSlotIds:[]}};assert.equal(lv(b),20);});
test('unequip/change necklace removes override',()=>{const b=mk();slot(b).legendaryDraft.corrodedSlotIds=['slot-3'];b.selections.gear[4]=null;assert.equal(lv(b),undefined);b.selections.gear[4]='other';assert.equal(lv(b),undefined);});
test('wrong equipment slot and skill rows',()=>{const b=mk();for(const [kind,row]of [['active',1],['passive',0],['active','0']])assert.equal(get(null,b,kind,row),null);b.selections.gear[4]=null;b.selections.gear[3]=id;assert.equal(lv(b),undefined);});
test('unrelated nested item not a corrosion source',()=>{const b=mk();slot(b).itemId='other';slot(b).legendaryDraft.corrodedSlotIds=['slot-3'];assert.equal(lv(b),undefined);});
test('foreign91 disabled affix without native selection never grants',()=>{const b={gear:{items:{necklace:{affix_buckets:{legendary:[{enabled:false,raw_text:'核心技能替换为25级屏障爆裂'}]}}}}};assert.equal(lv(b),undefined);});
test('foreign enabled flag is not a native toggle',()=>{const b=mk();b.affix={enabled:false};assert.equal(lv(b),20);slot(b).legendaryDraft.corrodedSlotIds=['slot-3'];assert.equal(lv(b),25);});
test('grant level not final/effective and input unchanged',()=>{const b=mk();slot(b).legendaryDraft.corrodedSlotIds=['slot-3'];b.allSkillLevel=99;const r=get(null,b,'active',0);assert.equal(r.level,25);assert.equal(r.grantBaseLevel,25);assert.equal(r.effectiveLevel,null);assert.equal(r.levelSource,'equipped-firebird-affix');assert.equal(r.skill.calculationSupported,false);const before=JSON.stringify(b);get(null,b,'active',0);assert.equal(JSON.stringify(b),before);});
test('explicit native null does not resurrect stale selected necklace',()=>{const b=mk();b.gear.slots[4]=null;assert.equal(lv(b),undefined);});
test('explicit native missing slot does not resurrect stale selected necklace',()=>{const b=mk();b.gear.slots=[];assert.equal(lv(b),undefined);});
test('selection-side change still revokes while nested slot stale',()=>{const b=mk();b.selections.gear[4]='other';assert.equal(lv(b),undefined);});
test('normalizeBuild other/null cases retain no free grant',async()=>{const {normalizeBuild,createDefaultBuild}=await import('../src/engine.js');for(const nested of [null,{itemId:'other',instanceId:'other'}]){const b=createDefaultBuild();b.selections.gear=[null,null,null,null,id];b.selectionProjection={...b.selectionProjection,gear:[...b.selections.gear]};b.gear.slots=Array(10).fill(null);b.gear.slots[4]=nested;assert.equal(lv(b),undefined);assert.equal(lv(normalizeBuild(b)),undefined);}});
test('normal app removeSlot-style selection change reconciles native removal',async()=>{const {normalizeBuild,createDefaultBuild}=await import('../src/engine.js');const b=createDefaultBuild();b.selections.gear=[null,null,null,null,id];b.gear.slots[4]={itemId:id,instanceId:'neck',legendaryDraft:{corrodedSlotIds:['slot-3']},corrupted:true};b.selectionProjection={...b.selectionProjection,gear:[...b.selections.gear]};b.selections.gear=[];const n=normalizeBuild(b);assert.equal(n.gear.slots[4],null);assert.equal(lv(n),undefined);});
test('season removal updates both selection and native slot',async()=>{const {applySeasonSelections}=await import('../src/seasonSelections.js');const b=mk();applySeasonSelections(b,{gear:{4:null}});assert.equal(b.selections.gear[4],null);assert.equal(b.gear.slots[4],null);assert.equal(lv(b),undefined);});

test('저장 문서 정규화 뒤에도 부여 레벨은 장착 개체의 옵션만 따른다',async()=>{
  const {normalizeBuild,createDefaultBuild}=await import('../src/engine.js');
  for(const [local,stale,want] of [[null,['slot-3'],20],[[],['slot-3'],20],[['slot-2'],['slot-3'],20],[['slot-3'],[],25]]){
    const doc=createDefaultBuild();
    doc.selections.gear=mk().selections.gear;
    doc.selectionProjection={...doc.selectionProjection,gear:[...doc.selections.gear]};
    doc.gear.slots[4]={itemId:id,instanceId:'test-necklace',corrupted:false,legendaryDraft:local&&{corrodedSlotIds:local}};
    doc.gearLegendaryDrafts={[id]:{corrodedSlotIds:stale}};
    doc.gearCorruptions={[id]:true};
    const before=structuredClone(doc);
    const after=normalizeBuild(doc);
    assert.equal(lv(after),want);
    assert.equal(lv(normalizeBuild(JSON.parse(JSON.stringify(after)))),want);
    assert.deepEqual(doc,before);
  }
});
test('SS14 침식은 장벽 폭발 옵션만 25레벨을 부여하며 피격 입력이 없으면 DPS를 보류한다',async()=>{
  const {ss14DpsDocument}=await import('./fixtures/ss14DpsFixture.mjs');
  const {editSeasonWorkspace:edit,exportSeasonWorkspace,importSeasonWorkspace}=await import('../src/seasonWorkspace.js');
  const {calculateSeasonBuild:calc}=await import('../src/seasonBuild.js');
  const source=ss14DpsDocument();
  const baseline=calc(source.targetBuild).fullDps.dps;
  assert.ok(baseline>0);
  const equipped=edit(source,{kind:'gear-selection',slotIndex:4,value:id});
  for(const [key,level] of [[null,20],['51521511',20],['51521541',25]]){
    const chosen=key?edit(equipped,{kind:'gear-corrosion',slotIndex:4,key,value:true}):equipped;
    const copy=importSeasonWorkspace(exportSeasonWorkspace(chosen));
    assert.equal(lv(copy.targetBuild),level);
    const {fullDps:report,componentProjection:{firebird}}=calc(copy.targetBuild);
    assert.equal(report.dps,null);
    assert.deepEqual([firebird.grant,firebird.level,firebird.card.damage,firebird.card.percent],[level,level,481,75]);
    assert.equal(firebird.rate,undefined);
    assert.match(report.blockers.join(' '),/일반 장벽 폭발.*적중 횟수/);
    const removed=edit(copy,{kind:'gear-selection',slotIndex:4,value:''});
    assert.equal(lv(removed.targetBuild),undefined);
    assert.equal(calc(removed.targetBuild).fullDps.dps,baseline);
    assert.deepEqual(removed.sourceBuild,source.sourceBuild);
  }
});
