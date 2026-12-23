import test from 'node:test';
import assert from 'node:assert/strict';
import {getCurrentTlidbSupportCompatibility as compatibility, isCurrentTlidbSupportCompatible as matches} from '../src/tlidbSupportCompatibility.js';
import {parseTlidbNumericModifierLine as parse} from '../src/tlidbGearTooltipCalculation.js';
const item = detail => ({tlidbText:{en:{detail,sourceFieldStatus:{detail:'exact'},sourcePageVersion:'SS14',sourceSeasonEvidence:{expectedSeason:14,actualSeason:14,collectionAllowed:true,verificationComplete:true},sourceUrl:'https://tlidb.com/en/Test',sourceRecordKey:'Test',sourcePageSha256:'a'.repeat(64)}}});
test('generic allow list preserves OR groups',()=>{
 for(const text of ['Supports Spell, Attack and Aura Skills.','Supports Spell, Attack or Aura Skills.']) {
  const r=compatibility(item(text),{season:'SS14'});
  assert.deepEqual(r.requiredTagGroups,[['spell'],['attack'],['aura']]);
 }
});
test('unknown allow list is not accepted as exclusion-only permission',()=>{
 assert.equal(compatibility(item('Supports Unknown Skills. Cannot support Channeled Skills.'),{season:'SS14'}),null);
});
test('허용 목록은 복합 태그를 유지하고 제외 조건과 함께 판정한다',()=>{
 const options={season:'SS14'};
 const support=item('Supports Area Spell, Attack, or Aura Skills.\nCannot support Channeled Skills.');
 for(const tags of [['Spell','Area'],['Attack'],['Aura']])assert.equal(matches(support,{tags},options),true);
 for(const tags of [['Area'],['Spell'],['Aura','Channeled'],['Sentry']])assert.equal(matches(support,{tags},options),false);
 for(const text of ['Supports Spell, Unknown or Aura Skills.','Supports Spell, Attack and Unknown Skills.\nCannot support Channeled Skills.'])
   assert.equal(compatibility(item(text),options),null);
 assert.equal(compatibility(support,{season:'SS13'}),null);
});
test('support skill level parser preserves numeric scope',()=>{
 const r=parse('+2 Support Skill Level');
 assert.ok(JSON.stringify(r).includes('support_skill_level'));
 assert.ok(JSON.stringify(r).includes('2'));
});
