// The SS14 display strings for these three stones say "Passive". The shipped
// SkillCanInstallPos array and the tags consumed by SkillFilterMgr are active.
// See scripts/verify-ss14-support-evidence.mjs for the byte-level checks.
export const reviewedSockets = {
  Double_Thrusts_Recourse_Noble: {
    item:7934, stone:10003774, column:5, tags:[6101280],
    hash:'c133b0f570a9b32602d7682e5245ae3d4880001221670d63a7a50bdc6a1c193d',
  },
  Double_Thrusts_Restless_Magnificent: {
    item:7932, stone:10003772, column:3, tags:[6101280],
    hash:'01e6b5f525675889cd16d041d29e1f09da974f55ca2abd1974238a032fe4d08e',
  },
  Synthetic_Troop_Force_Field_Magnificent: {
    item:7864, stone:10003704, column:3, tags:[6101317,6101318,6101319,6100501],
    hash:'dcd3cc04a0f865e8841c1ba1f0cc603a8db6205ca5401824c048901c35394e49',
  },
};

export function reviewedActiveSocket(card) {
  const rule=reviewedSockets[card?.sourceRecordKey];
  if(!rule || card.season!=='SS14' || card.sourcePageSha256!==rule.hash ||
      card.sourceSeasonEvidence?.actualSeason!==14 || !card.sourceSeasonEvidence.verificationComplete) return null;
  const ordinal=rule.column===5?'fifth':'third';
  return card.detail.split('\n').includes('This skill can only be installed in the '+ordinal+' Support Skill Slot of each Passive Skill.') ? rule : null;
}

export function matchesReviewedHost(rule,host) {
  if(!rule)return true;
  if(host?.season!=='SS14'||host.sourceSeasonEvidence?.actualSeason!==14||!host.sourceSeasonEvidence.verificationComplete)return false;
  const tag=({
    Double_Thrusts:6101280,
    Summon_Machine_Guard:6101317,
    Summon_Spider_Tank:6101318,
    Summon_Grim_Phantom:6101319,
  })[host.sourceRecordKey] ?? (/^(?:module-href:Module%3A_|Module_)/u.test(host.sourceRecordKey) ? 6100501 : undefined);
  return rule.tags.includes(tag);
}
