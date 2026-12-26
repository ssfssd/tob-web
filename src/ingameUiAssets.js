// Original TLIDB images, matched by tree slug in the cached source pages.
// Presentation only: these images do not supply season values or game rules.
export const TALENT_TREE_ART = Object.freeze({
  God_of_Might: "TalentStr", The_Brave: "TalentStr01", Onslaughter: "TalentStrS02", Warlord: "TalentStrS03", Warrior: "TalentStrS04",
  Goddess_of_Hunting: "TalentAgi", Marksman: "TalentAgiS01", Bladerunner: "TalentAgiS02", Druid: "TalentAgiS03", Assassin: "TalentAgiS04",
  Goddess_of_Knowledge: "TalentInt", Magister: "TalentIntS01", Arcanist: "TalentIntS02", Elementalist: "TalentIntS03", Prophet: "TalentIntS04",
  God_of_War: "TalentSA", Shadowdancer: "TalentSA01", Ronin: "TalentSA02", Ranger: "TalentSAS03", Sentinel: "TalentSAS04",
  Goddess_of_Deception: "TalentAI", Shadowmaster: "TalentAI01", Psychic: "TalentAIS02", Warlock: "TalentAIS03", Lich: "TalentAIS04",
  God_of_Machines: "TalentSI", Machinist: "TalentSIS01", Steel_Vanguard: "TalentSIS02", Alchemist: "TalentSIS03", Artisan: "TalentSIS04",
});

export function talentTreeIcon(tree) {
  const name = TALENT_TREE_ART[tree?.slug];
  return name ? `/assets/ingame-ui/${name}.webp` : tree?.iconUrl || "";
}

// Decoded from the installed UI atlases. See assets/ingame-ui/game/provenance.json.
export const coreCardOrnament = `<img class="ingame-core-ornament" src="/assets/ingame-ui/game/core-ornament.png" alt="" aria-hidden="true">`;

export const skillOrbitOrnament = `<span class="ingame-skill-orbit-art" aria-hidden="true"></span>`;

// These IDs retain their original catalog identity. Match the images to the
// SS14 Korean and English cards before overriding an older catalog URL.
const ss14GearIconFiles = Object.freeze({
  'gear-tlidb-ss13-112260': '26ee7adcc631ba915cb6bdb9', // Helmet_Epic_336
  'gear-tlidb-ss13-112170': 'e507c32f09d565712acb06e3', // Armor_Epic_451
  'gear-tlidb-ss13-112172': 'a99dddd858bef8701a8c84c0', // Armor_Epic_452
  'gear-tlidb-ss13-112171': '695e186bceaeb6a4750b4587', // Armor_Epic_450
  'gear-tlidb-ss13-113286': '38b01db705f745ee02e2b776', // Amulet_Epic_334
  'gear-tlidb-ss13-113343': '8531971bd3c2e31105ad0c40', // Belt_Epic_227
  'gear-tlidb-ss13-112443': 'ba208d66bee6770cee1388e0', // Shoes_Epic_433
});

export function seasonGearCardIcon(id) {
  if (id === 'gear-tlidb-ss13-111412') return 'assets/tlidb-icons/f346669d2b6e27b5590e3cfd.webp';
  return Object.hasOwn(ss14GearIconFiles,id) ? `assets/tlidb-icons/${ss14GearIconFiles[id]}.webp` : '';
}

// TOB controls use their own silhouettes. Actual items keep their card art.
const armoryMarks = {
  overview:'M12 1 21 7 18 17 12 23 6 17 3 7Z M3 7 12 10 21 7 M12 10V23 M8 5 12 1 16 5 12 7Z',
  hero:'M4 19 6 8 12 2 18 8 20 19 15 16 12 21 9 16Z M7 10 12 12 17 10 M12 12V17 M2 22 7 19 M22 22 17 19',
  skills:'M12 2 21 7V17L12 22 3 17V7Z M14 5 7 13H11L10 19 17 10H13Z',
  gear:'M3 3 8 4 17 14 14 17 4 8Z M13 18 18 13 M16 16 21 21 M21 3 16 4 13 8 M21 3 20 8 16 12 M6 13 11 18 M8 16 3 21',
  talents:'M12 2 15 5 12 8 9 5Z M12 8V13L5 17 M12 13 19 17 M12 13V22 M5 14 8 17 5 20 2 17Z M19 14 22 17 19 20 16 17Z',
  divinity:'M12 1 22 12 12 23 2 12Z M12 6 17 12 12 18 7 12Z M2 12H7 M17 12H22 M12 1V6 M12 18V23',
  pact:'M3 4 9 8 12 6 15 8 21 4 19 13 15 19 12 22 9 19 5 13Z M6 11 10 14 M18 11 14 14 M10 17H14L12 19Z',
  farming:'M3 6 9 3 15 6 21 3V18L15 21 9 18 3 21Z M9 3V10 M9 15V18 M15 6V11 M15 16V21 M6 14 10 12 14 14 18 10',
  combat:'M12 4A8 8 0 1 1 11.99 4 M12 1V8 M12 16V23 M1 12H8 M16 12H23 M12 10 14 12 12 14 10 12Z',
};
export function armoryMark(section) {
  return `<svg class="armory-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${armoryMarks[section]}"/></svg>`;
}

const ring='M10 7 14 3H19L23 7 17 13H16Z M10 7H23 M12 10A10 10 0 1 0 21 10 M13 13A6.5 6.5 0 1 0 20 13';
const emptyGearMarks=[
  'M12 19 24 4 29 3 28 9 14 21Z M10 15 18 23 M13 20 6 27 M4 25 8 29 M16 16 25 7',
  'M16 2 28 7 26 20 22 26 16 30 10 26 6 20 4 7Z M16 6 24 10 22 19 16 25 10 19 8 10Z M16 6V25',
  'M5 13 8 6 16 3 24 6 27 13 25 26 20 29 20 19 24 16 16 18 8 16 12 19 12 29 7 26Z M5 13 16 15 27 13 M16 4V14 M16 18V25',
  'M10 4 16 9 22 4 29 7 30 13 25 14 23 23 24 27 16 30 8 27 9 23 7 14 2 13 3 7Z M7 14 16 18 25 14 M9 23 16 25 23 23 M16 9V25',
  'M5 3 6 11 13 18 M27 3 26 11 19 18 M16 13 22 20 16 29 10 20Z M13 20 16 17 19 20 16 25Z',
  'M10 17 6 8 8 6 13 12 10 5 13 4 17 11 15 4 18 3 22 11 21 6 24 6 27 17 22 24 14 27 5 21 4 16Z M12 26 14 29 25 25 23 22 M12 16 22 13 22 18 15 21Z',
  'M3 10 12 12 M20 12 29 10V21L20 23 M12 23 3 21V10 M11 10 21 10 21 25 11 25Z M15 14H18V21H15Z M6 15V17 M26 15V17',
  ring,ring,
  'M7 4 21 5 19 17 23 21 29 23 29 27 17 29 11 26 5 26 5 22 9 16Z M8 10 20 11 M8 14 19 15 M5 22 12 23 17 26 28 24',
];
export function emptyGearMark(index) {
  return `<span class="empty-slot-mark" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false"><path d="${emptyGearMarks[index]}"/></svg></span>`;
}
