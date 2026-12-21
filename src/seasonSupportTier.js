// The card may join lines or list a trigger before its modifiers. Match the
// complete original suffix, including numbers, before replacing any of it.
const compact = text => text.replace(/\s+/gu, '');
function matchesLines(text, parts) {
  if (!parts.length) return !text;
  return parts.some((part,i)=>text.startsWith(part)
    && matchesLines(text.slice(part.length),parts.filter((_,j)=>j!==i)));
}

export function bindSupportTier(detail, tiers, tier) {
  const chosen = tiers?.find(t=>t.tier===tier);
  if (!chosen?.text || !detail) return null;
  const exact = tiers.filter(t=>t.text && detail.includes(t.text));
  if (exact.length===1 && detail.indexOf(exact[0].text)===detail.lastIndexOf(exact[0].text))
    return detail.replace(exact[0].text,()=>chosen.text);

  const lines = detail.split('\n');
  if (['<Cooldown Recovery Speed or Duration Bonus>','<쿨타임 회복 속도 또는 지속 시간 보너스>'].includes(lines.at(-1))) {
    const trigger = lines.at(-2);
    if (!trigger || !tiers.some(t=>t.text.split('\n').includes(trigger))) return null;
    const modifiers = chosen.text.split('\n');
    if (modifiers.filter(s=>/additional Cooldown Recovery Speed|쿨타임 회복 속도/u.test(s)).length!==1
      || modifiers.filter(s=>/additional Duration for the supported skill|지속 시간/u.test(s)).length!==1) return null;
    return [...lines.slice(0,-2),chosen.text].join('\n');
  }
  const starts = new Set();
  for (const entry of tiers) {
    const parts=entry.text.split('\n').map(compact);
    if (parts.length<2 || parts.length>5 || parts.includes('')) continue;
    for (let n=1;n<=Math.min(lines.length,parts.length);n++)
      if (matchesLines(compact(lines.slice(-n).join('')),parts)) starts.add(lines.length-n);
  }
  if (starts.size!==1) return null;
  return [...lines.slice(0,[...starts][0]),chosen.text].join('\n');
}
