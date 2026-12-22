import {SS14_THEA_COMBAT} from './data/ss14TheaCombat.generated.js';
import {groupDamage} from './seasonImpactGroups.js';

// A stationary sample starts in the selected state. Chance weights the last
// repeat, not the first hit. Damage, time and paid casts have different sums.
export function attackCycle(key,links,b,rate,speed,direct,reasons){
  const mod=kind=>links.find(m=>m.kind===kind)?.value??0;
  const slash=key==='Thunder_Slash';
  const chance=(20+b.extraSequenceChance+(direct.supportMultistrike?.chance??0))/100;
  const increment=(b.extraSequenceIncrement+(direct.supportMultistrike?.increment??0))/100;
  const movement=mod('throw-blink')?0:b.movementAttacks;
  const extra=Math.min(chance,...[movement,b.resourceAttacks].filter(n=>n>0).map(n=>n-1));
  const limit=2-mod('slash-reduction');
  if(slash&&b.slashCredit>=limit)reasons.push('이미 슬래시 횟수로 전환된 누적 공격 수를 확인하세요.');
  const contact=mod('throw-contacts');
  if(!slash&&links.some(m=>m.kind==='throw-contacts')&&contact<1)reasons.push('투척 시 대상에 닿는 투사체 수를 선택하세요.');
  if(!mod('throw-blink')&&contact>1)reasons.push('점멸 버프가 없으면 같은 적에게 여러 투사체를 적용할 수 없습니다.');
  let credit=b.slashCredit,bank=b.slashBank;
  let duration=0,damageWeight=0,steepCount=0,missedAttempts=0;
  const baseSpeed=100+speed;
  for(let index=0;index<=Math.ceil(extra);index++){
    const part=Math.min(1,1+extra-index);
    let more=1,addedSpeed=index?SS14_THEA_COMBAT.multistrike.increasedSpeed:0,moreSpeed=1;
    if(slash){
      const count=index?(mod('slash-max')||index):0;
      const steep=bank>0||mod('slash-guarantee')===2||(index===0&&mod('slash-guarantee')===1);
      if(steep){
        if(bank>0)bank--;
        more*=547/274*(links.find(m=>m.kind==='slash-contacts')?.value??1);
        steepCount+=part;
      }else if(index&&++credit>=limit){
        bank++;
        credit=0;
      }
      if(index){
        addedSpeed+=6*(index-1+b.slashFirstSpeed);
        moreSpeed*=1+mod('slash-speed')/100;
        more*=1+count*increment*(1+.02*b.steepBonus);
      }
    }else{
      const count=index+mod('throw-start');
      const stacks=Math.min(3+mod('throw-cap'),Math.max(0,index-1+b.throwMoment));
      more*=1+count*increment;
      more*=1+stacks*mod('throw-damage')/100;
      moreSpeed*=1+stacks*mod('throw-speed')/100;
      if(contact>3+stacks)missedAttempts++;
      more*=groupDamage(contact||1,87,b.hitChance,reasons);
    }
    duration+=part/(rate*(1+addedSpeed/baseSpeed)*moreSpeed);
    damageWeight+=part*more;
  }
  if(missedAttempts)reasons.push('투척 시 실제로 발사하는 투사체 수를 초과했습니다.');
  return {extra,damageWeight,duration,steepCount};
}
