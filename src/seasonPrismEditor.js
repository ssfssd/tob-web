import { SEASON_DPS_SKILL_FIELDS,seasonDpsSkillFieldKeys } from './seasonDps.js';
import {chargeEventFields} from './seasonChargeTimeline.js';
import {displayedCharge} from './seasonDemolisher.js';
import { renderSeasonDpsField } from './seasonWorkspaceView.js';
import { SS14_CARDS_EN } from './data/ss14Cards.en.generated.js';
import { prismLabels } from './seasonPrismEffects.js';
import {selectedTalentItem} from './seasonTalentLayout.js';
import {describeSeasonPrism,seasonPrismChoices} from './seasonPrismPlacement.js';

export function prismForm(input={}) {
  const items=seasonPrismChoices().items;
  const item=items.find(i=>i.slug===(input.slug??'Ethereal_Prism:_Phantasmagoria'))??items[0];
  if(!item)return null;
  const rarity=item.supportedRarities.includes(input.rarity)?input.rarity:item.supportedRarities[0];
  const options=seasonPrismChoices(item.slug,rarity);
  const draft={slug:item.slug,rarity};
  for(const key of ['base','area','rare','legendary'])
    draft[key]=options[key].find(o=>o.id===input[key])?.id??options[key][0]?.id??'';
  return {options,draft};
}

export function renderPrismEditor(s,index,active,{esc,button}) {
  if(s.boardOverview||!index)return '';
  const form=s.overlay?.prism;
  if(!form)return button(s.document.targetBuild.talents.placedPrism?.boardIndex===index?'제노 프리즘 · 배치됨':'제노 프리즘','prism-open','aria-expanded="false"');
  const {talents}=s.document.targetBuild, inventory=talents.prismInventory??[], placed=talents.placedPrism;
  const equipped=placed?.boardIndex===index;
  const picker=(key,label,options,value)=>`<label>${label}<select aria-label="${label}" data-prism-field="${key}">${options.map(o=>`<option value="${esc(o.id)}"${o.id===value?' selected':''}>${esc(o.name)}</option>`).join('')}</select></label>`;
  const catalog=prismForm(form);
  if(!catalog)return '';
  const {draft,options}=catalog;
  const selected=selectedTalentItem(inventory,form.selected,placed);
  const instance=selected?.instanceId??selected?.id;
  const details=selected?describeSeasonPrism(selected).lines:[];
  const itemLabel=(item,n)=>`${options.items.find(i=>i.slug===item.prismItemSlug)?.name??'제노 프리즘'} · ${item.rarity==='legendary'?'레전드':'레어'} #${n+1}`;
  const placedIndex=inventory.findIndex(item=>(item.instanceId??item.id)===placed?.instanceId);
  const placedLabel=equipped&&placed?.instanceId!==instance&&placedIndex>=0?itemLabel(inventory[placedIndex],placedIndex)+' · ':'';
  const row=s.report.componentProjection.rows.find(r=>r.path==='talents.placedPrism');
  const points=row?.talentTransform?.affected.reduce((sum,n)=>sum+n.points,0);
  const type={micro:'하위',medium:'중위',legendary:'레전드 중위'}[row?.talentTransform?.type];
  const stacks=equipped&&row?.conditionControls.find(c=>c.conditionGroup==='nether-numbed-stacks');
  const effect=row?.effects.find(e=>e.prismModifier);
  const related=equipped&&effect?prismInputs(s,effect):null;
  const detail=effect?' · '+prismLabels[effect.stat]+' +'+effect.value+(effect.unit==='percent'?'%':''):'';
  const held=points===undefined||row?.blockers.length;
  const result=held?'미반영 · '+(stacks?.value===''?'마취 중첩 선택':row?.blockers[0]?.reason||'프리즘 옵션 확인')
    :(related?.inactive?'적용 대상 없음':'자동 반영')+' · '+type+' 재능 '+points+'점'+detail+(related?.summary??'');
  const condition=stacks?`<label>마취 중첩<select aria-label="대상에게 직접 부여한 마취 중첩" data-season-edit="component-condition" data-key="${esc(stacks.key)}">
    <option value="">미선택</option>${Array.from({length:stacks.max+1},(_,n)=>`<option value="${n}"${stacks.value===n?' selected':''}>${n}</option>`).join('')}</select></label>`:'';
  const modes=equipped?(row?.conditionControls??[]).filter(c=>c.options).map(c=>
    `<label>${esc(c.label)}<select aria-label="${esc(c.label)}" data-season-edit="component-condition" data-key="${esc(c.key)}">
      <option value="">미선택</option>${c.options.map((label,n)=>`<option value="${n}"${c.value===n?' selected':''}>${esc(label)}</option>`).join('')}</select></label>`).join(''):'';
  const occupied=equipped&&placed.nodeId===active?.id || talents.boards[index]?.nodePoints?.[active?.id]>0;
  const inventoryUi=inventory.length?`${picker('selected','보관함',inventory.map((item,n)=>({id:item.instanceId??item.id,name:itemLabel(item,n)})),instance)}
    ${details.length?`<details><summary>프리즘 옵션</summary><ul>${details.map(text=>'<li>'+esc(text)+'</li>').join('')}</ul></details>`:''}
    <div class="prism-actions">${equipped&&instance!==placed.instanceId?button('이 자리에 교체','prism-replace',`data-id="${esc(instance)}"`):equipped?'<small>이동할 재능 칸 선택</small>':button(placed?.instanceId===instance?'선택한 칸으로 이동':'선택한 칸에 배치','prism-place',`data-id="${esc(instance)}" data-node="${esc(active?.id??'')}"${!active||active.core||occupied||placed&&placed.instanceId!==instance?' disabled':''}`)}
    ${equipped?button('배치 해제','prism-remove',`data-id="${esc(placed.instanceId)}"`):''}
    ${placed?.instanceId!==instance?button('보관함에서 제거','prism-discard',`data-id="${esc(instance)}"`):''}</div>`:'';
  const craft=form.craft?`${picker('slug','종류',options.items.map(i=>({id:i.slug,name:i.name})),draft.slug)}
    ${picker('rarity','등급',options.item.supportedRarities.map(id=>({id,name:id==='rare'?'레어':'레전드'})),draft.rarity)}
    ${[['base','기본 옵션'],['area','범위'],['rare','프리즘 룰러-레어'],['legendary','프리즘 룰러-레전드']].filter(([key])=>key!=='legendary'||draft.rarity==='legendary').map(([key,label])=>picker(key,label,options[key],draft[key])).join('')}
    ${button('제작해 보관','prism-create')}`:'';
  return `<section class="prism-workbench" aria-label="제노 프리즘" data-role="prism-tools" tabindex="-1"><header><b>제노 프리즘</b>${button('닫기','prism-close','aria-label="프리즘 닫기"')}</header>
    ${inventoryUi}${equipped?`<small role="status" class="placement-result${held?' is-held':''}">${esc(placedLabel)}${esc(placed.x+1)}열 ${esc(placed.y+1)}행 · ${esc(result)}</small>`:''}${condition}${modes}${related?.fields??''}
    ${button(form.craft?'제작 접기':'프리즘 제작','prism-craft')}${craft}</section>`;
}

// Reuse the combat fields in the board draft. Keep measurements in one place
// so changing a prism never rewrites the skill or creates extra input aliases.
function prismInputs(s,effect){
  const build=s.document.targetBuild,report=s.report,dps=report.fullDps;
  const fields=[],summary=[];
  let inactive=true;
  for(const {id,rowIndex:index,damageByType,pools,fissure} of dps?.rows??[]){
    const demolisher=displayedCharge(report,index);
    const card=SS14_CARDS_EN.records[id];
    if(!card)continue;
    const b=build.ss14Inputs.dps?.skills?.[index]??{};
    const entry=report.components.find(c=>c.id===id&&c.category==='skills')?.calculations?.find(e=>e.rowIndex===index);
    const keys=seasonDpsSkillFieldKeys(entry,id,build,demolisher);
    const slot=(index+1)+'번 칸';
    const add=(key,label)=>{
      if(!keys.includes(key))return;
      const field=SEASON_DPS_SKILL_FIELDS[key];
      fields.push(renderSeasonDpsField(index+':'+key,{...field,shared:true,label:slot+' · '+(label??field.label)},b[key],'프리즘',{demolisher}));
    };
    const tags=card.tags??[];
    switch(effect.stat){
      case 'additional_shadow_damage':
        if(!tags.includes('Shadow Strike'))continue;
        add('thrustShadow','환영도 같은 대상에 적중');
        add('thrustShadowCount','두 찌르기에 모두 적중한 환영 수');
        add('wiltShadows');
        add('shadowContacts','같은 대상에 적중한 환영 수');
        add('shadowNumbedStacks');
        break;
      case 'steep_strike_chance':
        if(!tags.includes('Slash-Strike'))continue;
        add('slashShare',effect.applyToShare===1?'프리즘 전 슬래시 확률 (%)':'실제 슬래시 비율 (%)');
        add('steepBonus','프리즘 제외 슬래시 확률 (%)');
        break;
      case 'demolisher_charge_recovery_speed': {
        if(!tags.includes('Demolisher'))continue;
        add('chargeMode');
        for(const key of keys)if(Object.hasOwn(chargeEventFields,key)||['chargeHand','leapMode','leapDistance','leapRate','leapTarget','leapStacks','leapGain','leapBuffHits','demolishCharge','spikeWaves'].includes(key))add(key);
        const interval=fissure?.interval??demolisher?.interval;
        if(Number.isFinite(interval))summary.push(interval.toFixed(2)+'초 간격');
        break;
      }
      case 'multistrike_damage_increment':
        if(!tags.includes('Attack')||!keys.some(k=>k==='extraSequenceChance'||k==='multistrikeChance'))continue;
        add('extraSequenceChance');
        add('multistrikeChance');
        if(keys.includes('extraSequenceChance')||b.multistrikeChance>0||build.skills.active?.[index]?.supports
          ?.some(s=>s?.supportId==='supports-tlidb-com-cn-multistrike')){
          add('extraSequenceIncrement','스킬·보조·프리즘 제외 대미지 증가량 (%)');
          add('multistrikeIncrement','보조·계시·프리즘 제외 대미지 증가량 (%)');
          add('resourceAttacks');
          add('movementAttacks');
        }
        break;
      case 'command_per_second':
      case 'spirit_magus_initial_growth': {
        const command=effect.stat==='command_per_second';
        if(!tags.includes(command?'Synthetic Troop':'Spirit Magus')||b.minionCount===0)continue;
        const field=command?'command':'growth';
        add(field,effect.beforeGain===1?command?'획득 직전 통솔':'프리즘 제외 성장치':undefined);
        const result=report.componentProjection.prismResources?.[index];
        if(result&&effect.beforeGain===1)summary.push(result.before+' → '+result.after);
        break;
      }
      case 'deterioration_chance':
        if(!damageByType?.erosion&&!pools?.some(p=>p.type==='erosion'&&p.max>0))continue;
        add('settledPerHit');
        break;
      default:continue;
    }
    inactive=false;
  }
  return {fields:fields.join(''),summary:summary.length?' · '+[...new Set(summary)].join(', '):'',inactive};
}
