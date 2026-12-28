import {SS14_EXTENSION_NATIVE} from './data/ss14ExtensionNative.generated.js';
import {cardHelp} from './seasonLinkedHelp.js';
import {mechanicPage} from './seasonMechanicInputs.js';
import {readSkillMainStats} from './seasonOffense.js';
import {seasonOverlevelDamageMultiplier} from './seasonSkillLevels.js';

const pct=n=>1+n/100;
const clamp=x=>Math.max(0,Math.min(x,1));
const finite=Number.isFinite;

// NPC 10004/10005/10006 share the same base curve and rating. The table
// plateaus at 20. Apply the separate post-cap multiplier exactly once.
export const MAGUS_BASE=[10,12,16,20,24,28,34,40,48,58,66,74,84,96,108,124,150,180,220,300];
export const MAGUS_RATING=500;
const elemental=[73,75,77,79,81,83,86,88,90,92,94,96,98,100,102,104,106,108,111,110];
const projectile=[154,159,163,168,172,176,181,185,190,194,199,203,207,212,216,221,225,229,234,232];
export const MAGUS_POWER={cold:elemental,fire:elemental,lightning:projectile};
const basics={
  Summon_Frost_Magus:['cold','Glacier_Ripples'],
  Summon_Thunder_Magus:['lightning','Lightning_Star'],
  Summon_Fire_Magus:['fire','Blazing_Dance']
};

export function basicMagi(build,p,{target:t,buffs}){
  const slots=p.slots.slice(1).map((_,i)=>p.skill(i+1)).filter(s=>s?.card.tags.includes('Spirit Magus'));
  if(!slots.length)return [];
  const cap=Number(mechanicPage(build,'Spirit_Magus')?.body.match(/max number of Spirit Magus Minions in a map is (\d+)/u)?.[1]);
  if(!finite(cap)||slots.length>cap+p.slate(63070200)+p.talent(63070200)||slots.length!==buffs.magi){
    p.missing('마령의 동시 소환 한도와 활성 종류');return [];
  }
  const gearBonus=group=>p.gear.filter(o=>o.group===group).reduce((sum,o)=>sum+o.args[0],0);
  const armorPen=gearBonus(1408201)+p.sum('minion_armor_penetration');
  const armor=1-t.armorReduction+armorPen/100;
  const chance=clamp((MAGUS_RATING+p.add('minion_critical_strike_rating'))*pct(p.sum('minion_critical_strike_rating'))/10000);
  const critical=150+p.sum('minion_critical_strike_damage');
  const attrs={Strength:p.str,Intelligence:p.int,Dexterity:p.dex};
  const magi=[];
  for(const skill of slots){
    const [type,slug]=basics[skill.key]??[];
    const page=slug&&mechanicPage(build,slug);
    const speed=Number(page?.body.match(/Cast Speed\n([\d.]+)/u)?.[1]);
    const stats=readSkillMainStats(skill.card);
    const resistance=build.ss14Inputs.dps?.enemy?.[type];
    if(!(speed>0)||!page.body.includes(MAGUS_POWER[type][19]+'%')||!stats||!stats.every(s=>attrs[s]?.rate)
        ||!Number.isInteger(skill.level)||skill.level<1||skill.level>60
        ||!skill.card.detail.includes('Base Skill: '+slug.replaceAll('_',' '))
        ||!skill.card.detail.includes('This skill summons up to 1 Minions')
        ||type==='lightning'&&!skill.card.detail.includes("Converts 100% of Spirit Magi's Physical Damage to Lightning Damage.")){
      p.missing('마령 기본 스킬의 SS14 레벨·대미지 원문');continue;
    }
    if(!t.defense||!finite(resistance)){p.missing('마령 기본 스킬의 대상 방어 수치');continue;}
    if(stats.some(s=>attrs[s].value===null))p.missing('마령 소환 스킬의 미입력 기본 주 속성');
    const attribute=stats.reduce((n,s)=>n+attrs[s].contribution*Number(attrs[s].rate),0);
    const base=MAGUS_BASE[Math.min(20,skill.level)-1];
    const power=MAGUS_POWER[type][Math.min(20,skill.level)-1];
    const spell=type!=='lightning';
    const rate=speed*pct(p.sum('minion_attack_and_cast_speed',spell?'minion_cast_speed':'minion_attack_speed')
      +gearBonus(1108200)+(spell?gearBonus(1103201):0));
    const ward=!spell&&p.support(skill.index,'Summon_Thunder_Magus_Lightning_Ward_Magnificent');
    const bonus=ward&&ward.card.detail.match(/\+([\d.]+) % additional damage for Minions summoned by the supported skill/u);
    if(ward&&!bonus)p.missing('번개 마령 보조의 소환체 대미지');
    const eligible=['minion_damage','minion_'+type+'_damage',...(!spell?['minion_physical_damage']:[])];
    const damage=base*power/100*seasonOverlevelDamageMultiplier(skill.level)*pct(attribute)
      *pct(p.sum(...eligible))*p.mult(...eligible)*p.magusMore*pct(bonus?Number(bonus[1]):0)
      *pct(type==='fire'?buffs.originFire??0:0);
    const resist=resistance-t.resShift-p.sum('minion_'+type+'_penetration');
    magi.push({index:skill.index,type,level:skill.level,rate,base,power,chance,critical,damage,armor,armorPen,resist});
  }
  if(magi.length)p.missing('마령의 강화·버프·궁극기 사용 횟수와 기본 공격 대체 시간');
  return magi;
}

export function magusRates(model,hit){
  const {elixir,curseMult,deepMult}=hit;
  const t=model.target;
  return model.magi.map(m=>{
    const fire=m.type==='fire';
    const crit=1-m.chance+m.chance*m.critical/100*elixir.critical;
    const infiltration=elixir.infiltration?SS14_EXTENSION_NATIVE.infiltration[m.type].moreTaken*pct(model.links.infiltration??0):0;
    const taken=pct(fire?t.taken??0:0)*pct(infiltration)*pct(t.life)*pct(elixir.spore)*(fire?curseMult:deepMult);
    return m.rate*m.damage*crit*pct(elixir.more)*elixir.extra*m.armor*pct(-m.resist)*taken;
  });
}

export function flameIgnite(p,{pools:x,target:t,marks,links,buffs}){
  const base=['base_ignite_damage','base_ailment_damage'].reduce((n,key)=>n+(p.add(key+'_min')+p.add(key+'_max'))/2,0);
  const chance=clamp(p.sum('chance_to_ignite')/100);
  const opening=clamp(chance+.4*(p.talent(13070400)+p.slate(13070400)));
  if(!opening&&!base&&!t.conversion)return null;
  if(!opening||!(base>0)){p.missing('점화 기본 대미지와 발동 확률');return null;}
  const {seconds,limit}=cardHelp(710);
  const types=['damage','fire_damage','elemental_damage','damage_over_time','ailment_damage'];
  const dots=[13010500,13050500].reduce((n,id)=>n+9*(p.talent(id)+p.slate(id)),0);
  const tenacity=p.options('tenacityFire').reduce((n,[v,cap])=>n+v*Math.min(cap,marks.applied.Tenacity),0);
  const inc=p.sum(...types)+dots+tenacity+4*(p.eternal.morale??0)+(marks.applied.Focus?10*p.talent(30060400):0);
  const mult=p.mult(...types)*x.overlevel*pct(x.attributeBonus)*pct(links.fire??0)*pct(links.weakness??0)
    *pct(buffs.damage??0)*pct(buffs.originFire??0)*x.genericMore;
  const resistance=t.fire-t.resShift-p.sum('fire_penetration','elemental_resistance_penetration');
  const damage=t.defense&&finite(t.affliction)?base*mult*pct(-resistance)*pct(t.affliction*t.effect)*pct(t.life):null;
  if(!finite(damage))p.missing('점화의 대상 심화·화염 저항');
  return {chance,opening,seconds,limit,base,inc,damage};
}

export function burningRate(ignite,hit){
  if(!finite(ignite?.damage))return null;
  const {elixir:e,curseMult}=hit;
  return ignite.damage*pct(ignite.inc+e.damage)*pct(e.more)*e.extra*pct(e.infiltration)*pct(e.spore)*curseMult;
}

// Track the last successful application. Unexpired probability mass survives
// each subsequent hit with probability (1 - chance). A new application
// refreshes a single Ignite. The hit that applies it cannot benefit from it.
export function ignitionClock({chance,opening,seconds}){
  const queue=[];
  let cursor=0,count=0,time=0,active=0;
  function advance(to){
    let area=0;
    while(cursor<queue.length&&queue[cursor].until<=to+1e-9){
      const row=queue[cursor++];
      const end=Math.min(row.until,to);
      area+=(end-time)*active;
      time=end;
      active=clamp(active-row.mass*(1-chance)**(count-row.count));
    }
    area+=(to-time)*active;
    time=to;
    return area;
  }
  function strike(){
    const before=active;
    const mass=before*chance+(1-before)*opening;
    active=clamp(before*(1-chance)+mass);
    queue.push({until:time+seconds,mass,count:++count});
    return before;
  }
  return {advance,strike};
}
