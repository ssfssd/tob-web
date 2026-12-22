import { mechanicPage, SEASON_HERO_COMBAT_FIELDS, validCombatValue } from "./seasonMechanicInputs.js";
import { parseSeasonTheaMechanics } from "./seasonTheaMechanics.js";

// A single Rock Magus, with the player's observed pre-cast Nourishment.
// The two traits are parsed separately so an empty memory never enables
// Full Bloom. Changes to the source clauses go through the regular parser.
function rockBloomState(text,recordKey,build){
  if(!recordKey?.startsWith('hero-trait:Growing_Breeze:'))return null;
  const slots=[...(build.skills?.active??[]),...(build.skills?.passive??[])];
  const magi=slots.filter(s=>s?.skillId?.endsWith('-magus'));
  if(magi.length!==1||magi[0].skillId!=='skills-tlidb-com-cn-summon-rock-magus'
    ||!magi[0].supports?.some(s=>s?.supportId==='supports-ss14-current-summon-rock-magus-forging-magnificent'))return null;
  const result={effects:[],blockers:[],conditions:[],inactive:[],mechanics:[],heroControls:[]};
  const lines=text.split('\n').map(s=>s.trim()).filter(Boolean);
  if(recordKey==='hero-trait:Growing_Breeze:ui_iris022.webp#1'){
    const nourishment=lines.find(line=>line.startsWith('Nourishment :'));
    const linked=[
      'When a Spirit Magus Skill is set as an Active Skill, casting the Active Skill is considered as casting the Trait Skill as well',
      'Grants 4 stack(s) of Nourishment to all Spirit Magi when using Trait Skills. Cooldown: 5 s',
      'Within 1 s of Spirit Magi gaining Nourishment , if there are no enemies within 5 m, +70 % Movement Speed',
      'When a Spirit Magus casts a skill, +30 % chance for it to lose 1 stack of Nourishment',
      'For every stack of Nourishment a Spirit Magus has, when it uses a skill, +8 % chance for it to lose a stack of Nourishment',
      'Nourishment : When using a skill, +30 % additional damage dealt by this skill. Lasts 15 s and stacks up to 10 time(s).',
      "100 % of your Empower Skill Effect bonus is also applied to Spirit Magi's Nourishment",
      'Spirit Magus Skills can be equipped to Active Skill slots',
    ];
    if(!linked.every(line=>lines.includes(line)))return null;
    for(const line of lines.filter(line=>!linked.includes(line))){
      const match=line.match(/^\+([\d.]+) % additional Minion Damage$/u);
      if(!match)return null;
      result.effects.push({stat:'minion_damage',operation:'more',unit:'percent',value:+match[1],sourceText:line});
    }
    result.mechanics.push({kind:'iris-nourishment',value:30,sourceText:nourishment});
    return result;
  }
  if(recordKey==='hero-trait:Growing_Breeze:ui_iris034.webp#1'&&lines.length===4
    &&lines.includes('The chance for Spirit Magi to use an Enhanced Skill is fixed at 0 %')
    &&lines.includes('Spirit Magi do not lose Nourishment when casting non-Ultimates but do not gain Nourishment bonuses')
    &&lines.includes('After gaining a total of 10 stacks of Nourishment , Spirit Magi enter Full Bloom for 12 s')){
    const cdr=lines.map(line=>line.match(/^When a Spirit Magus casts the Ultimate while having Full Bloom , \+([\d.]+) % additional Ultimate Cooldown Recovery Speed for every stack of Nourishment$/u)).find(Boolean);
    if(cdr){
      result.mechanics.push({kind:'iris-bloom',value:+cdr[1],sourceText:cdr[0]});
      return result;
    }
  }
  return null;
}

// Resource recovery and free activations are not multiplied into an already
// observed activation rate. This is a fixed-state model, not an AI scheduler.
export function parseSeasonHeroMechanics(text, { build, recordKey, parseLines }) {
  const rock=rockBloomState(text,recordKey,build);
  if(rock)return rock;
  if (recordKey?.startsWith("hero-trait:The_Ultimate_One:")) {
    const result = { effects: [], blockers: [], conditions: [], inactive: [], mechanics: [], heroControls: [] };
    for (const line of text.split("\n").filter(Boolean)) {
      let m;
      if ((m = line.match(/^([\d.]+) % of bonuses to Cooldown Recovery Speed or Skill Effect Duration also apply to Clockwork Core 's additional damage, up to ([\d.]+) %$/u))) {
        result.mechanics.push({ kind: "clockwork-conversion", ratio: +m[1], cap: +m[2] });
      } else if (line === "Non-Main Skills cannot be tangled or trigger Spell Burst"
        || line === "Tanglable Main Active Spell Skills are supported by Clockwork Core , replacing the support skill in the second support skill slot of that skill") {
        result.mechanics.push({ kind: "clockwork-main-only", sourceText: line });
      } else if (line === "Spacetime Conqueror") {
        result.mechanics.push({ kind: "spacetime-conqueror", sourceText: line });
        result.effects.push({ stat: "movement_speed", operation: "add_percent", value: -15, sourceText: line });
      }
      else if (line === "Artificial Moon:") continue;
      else if (line === "+1 to Max Tangle Quantity for every +1 to Max Sentry Quantity") result.mechanics.push({ kind: "clockwork-sentry-tangles", sourceText: line });
      else if ((m = line.match(/^\+([\d.]+) % additional Clockwork Core Damage for every \+1 to Max Sentry Quantity$/u))) {
        result.heroControls.push("coreExtraSentries");
        const value = build.ss14Inputs?.heroCombat?.coreExtraSentries;
        if (!Number.isInteger(value) || value < 0) result.blockers.push({ reason: "추가 최대 센트리 수를 선택하세요." });
        else result.effects.push({ stat: "clockwork_damage", operation: "more", value: value * +m[1], sourceText: line });
      } else {
        const parsed = parseLines(line); result.effects.push(...parsed.effects); result.blockers.push(...parsed.blockers);
      }
    }
    return result;
  }
  const thea = parseSeasonTheaMechanics(text, { build, recordKey, parseLines });
  if (thea) return thea;
  if (!recordKey?.startsWith("hero-trait:Creative_Genius:")) return null;
  const result = { effects: [], blockers: [], conditions: [], inactive: [], mechanics: [], heroControls: [] };
  const input = build.ss14Inputs?.heroCombat ?? {};
  const need = key => {
    if (!result.heroControls.includes(key)) result.heroControls.push(key);
    if (!validCombatValue(SEASON_HERO_COMBAT_FIELDS[key], input[key])) {
      result.blockers.push({ reason: `${SEASON_HERO_COMBAT_FIELDS[key].label} 미입력` }); return null;
    }
    return input[key];
  };
  const rule = (slug, expression) => {
    const page = mechanicPage(build, slug);
    const match = page?.body.match(expression);
    if (!match) result.blockers.push({ reason: "SS14 히어로 발동 공식 원문이 없거나 변경되었습니다." });
    return match;
  };
  const effect = (stat, value, sourceText, operation = "more") => result.effects.push({ stat, value, operation, sourceText });
  for (const line of String(text).split("\n").filter(Boolean)) {
    let match;
    if (line === "Gains 2 Inspiration Machines that can be powered by Whimsy Essence and Ingenuity Essence respectively. Starts with 0 Whimsy Essence and Ingenuity Essence with an upper limit of 100. Restores 20 Whimsy Essence per second"
      || line === "When Whimsy Essence reaches 100, dealing Spell Damage to an enemy causes Inspiration Machines to use a Whimsy Explosion , inflicting Whimsy Signal on affected enemies") {
      result.mechanics.push({ kind: "essence-cycle", ...(line.startsWith("Gains 2")?{cap:100}:{}), sourceText: line });
      if (line.startsWith("When")) {
        const signal = need("signal"); const r = rule("Whimsy_Signal", /^\+([\d.]+)% additional Spell Damage taken for 5s$/u);
        rule("Whimsy_Explosion", /consuming 100 Whimsy Essence while restoring 25 Ingenuity Essence/u);
        if (signal !== null && r) effect("spell_damage_taken", Number(r[1]) * signal, line);
      }
    } else if (line === "When Ingenuity Essence reaches 100, clicking the Trait Skill causes Inspiration Machines to use Ingenuity Overload") {
      need("overloads"); if (input.overloads > 0) need("burstActivations");
      const r = rule("Ingenuity_Overload", /Triggers your Main Skill once immediately .*\+([\d.]+)% additional Max Spell Burst .*immediately charges it to the max\. Consumes 100 Ingenuity Essence/u);
      if (r) result.mechanics.push({ kind: "ingenuity-overload", burstMultiplier: 1 + Number(r[1]) / 100, sourceText: line });
    } else if (line === "Bing's ingenious ideas allow him to possess more Traits. In addition to Base Traits, an additional Trait can be selected at each level threshold.") {
      result.mechanics.push({ kind: "extra-trait-choice", sourceText: line });
    } else if ((match = line.match(/^Instantly restores (\d+) Whimsy Essence when activating Spell Burst , and restores (\d+) additional Whimsy Essence for every (\d+) stacks of Spell Burst Charge consumed\. Interval: 1s$/u))) {
      result.mechanics.push({ kind: "burst-essence", base: Number(match[1]), perGroup: Number(match[2]), group: Number(match[3]), intervalMs:1000, sourceText: line });
    } else if ((match = line.match(/^Instantly restores (\d+) Ingenuity Essence after entering a stage or reviving$/u))) {
      result.mechanics.push({ kind: "initial-essence", value: Number(match[1]), sourceText: line });
    } else if ((match = line.match(/^Whimsy Explosion spawns an energy field\. Gains 1 stack of Whimsy for every 0\.5s staying in the energy field\. Stacks up to (\d+) time\(s\)$/u))) {
      const stacks = need("whimsy"); const r = rule("Whimsy", /^\+([\d.]+)% additional Spell Damage \(multiplies\) for 10s$/u);
      if (stacks > Number(match[1])) result.blockers.push({ reason: "기발 중첩이 선택 특성 단계의 상한을 초과합니다." });
      else if (stacks !== null && r) effect("spell_damage", 100 * ((1 + Number(r[1]) / 100) ** stacks - 1), line);
    } else if ((match = line.match(/^\+([\d.]+) % Movement Speed when casting Ingenuity Overload \. The bonus falls off to 0 within 4s$/u))) {
      result.mechanics.push({ kind: "movement-decay", maximum: Number(match[1]), duration: 4, sourceText: line });
    } else if ((match = line.match(/^Ingenuity Overload has a (\d+) % chance to not consume Ingenuity Essence$/u))) {
      result.mechanics.push({ kind: "free-overload", chance: Number(match[1]), sourceText: line });
    } else if ((match = line.match(/^After a 1s delay, Whimsy Explosion creates an additional Energy Explosion that eliminates enemies with less than ([\d.]+) % Life within 12m$/u))) {
      result.mechanics.push({ kind: "execute", threshold: Number(match[1]), delay: 1, radius: 12, sourceText: line });
    } else if ((match = line.match(/^Restores ([\d.]+) additional Whimsy Essence for each enemy affected by Whimsy Signal defeated$/u))) {
      result.mechanics.push({ kind: "kill-essence", value: Number(match[1]), sourceText: line });
    } else if ((match = line.match(/^For every 2 Empower or Defensive Skill\(s\) affecting you, \+1 Max Spell Burst \. Stacks up to (\d+) time\(s\)$/u))) {
      const count = need("empowers");
      if (count !== null) effect("max_spell_burst", Math.min(Number(match[1]), Math.floor(count / 2)), line, "add");
    } else if ((match = line.match(/^\+([\d.]+) % Empower(?: and Defensive)? Skill(?: Effect)? Duration$/u))) {
      result.mechanics.push({ kind: "empower-duration", increase: Number(match[1]), sourceText: line });
    } else if (line === "Artificial Moon:" || line === "+1 to Non-Base Hero Trait Level") {
      result.mechanics.push({ kind: "trait-level", sourceText: line });
    } else {
      const parsed = parseLines(line);
      result.effects.push(...parsed.effects); result.blockers.push(...parsed.blockers);
    }
  }
  return result;
}
