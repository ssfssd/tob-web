// SS14 modifier groups and allowed ranges, never a player's rolls. The last
// column is indexed by *modifier* ID, not by affix-class ID or display order.
// The offline verifier checks links and ranges against the installed tables.
export const spellOptionGroups=[
  // Keep identified utility and local weapon rolls distinct from global
  // spell modifiers. They help audit a clipped login without inflating DPS.
  ['Headless_Cleric_Wand','BaseAttrAffix','weaponLocal',750000,[170782],{750000:[500]}],
  ['Headless_Cleric_Wand','BaseAttrAffix','weaponLocal',750001,[349651],{750001:[1.2]}],
  [['Ninth_Apostles_Magic_Shield','Verdant_Steps'],'BaseAttrAffix','defense',600011,[101010113],{600011:[146]}],
  ['Israfels_Laws','BaseAttrAffix','defense',600010,[101010113],{600010:[120]}],
  ['Israfels_Laws','Prefix','defense',5143391,[101010113],{51433910:[[442,527]],51433911:[[340,408]]}],
  ['Israfels_Laws','Prefix','blessingDuration',5143392,[655843],{51433920:[[30,40]],51433921:[[20,30]]}],
  ['Israfels_Sorrow','BaseAttrAffix','defense',570010,[101010113],{570010:[140]}],
  ['Israfels_Sorrow','Prefix','defense',5141551,[101010113],{51415510:[[272,340]],51415511:[[170,238]]}],
  ['Israfels_Sorrow','Prefix','defense',5141552,[101010084],{51415520:[[156,180]],51415521:[[120,144]]}],
  ['Magmaskull','BaseAttrAffix','defense',580010,[233589],{580010:[1777]}],
  ['Magmaskull','Prefix','defense',5142591,[101010011],{51425910:[[280,330]],51425911:[[190,220]]}],
  ['Magmaskull','Prefix','defense',5142592,[233589],{51425920:[[2800,3200]],51425921:[[2000,2400]]}],
  ['Thunder_Tempered_Lightning_Ring','FixedBaseAffix','defense',700005,[101010020],{700005:[12]}],
  ['Verdant_Steps','Prefix','movement',51443911,[72328864],{514439110:[[12,15]],514439111:[[10,12]]}],
  ['Vorax_Limb_Digits','BaseAttrAffix','defense',800000,[233589],{800000:[0]}],
  ['Vorax_Limb_Digits','BaseAttrAffix','defense',800001,[101010145],{800001:[0]}],
  ['Vorax_Limb_Digits','BaseAttrAffix','defense',800002,[101010113],{800002:[0]}],
  ['Eternity','FixedBaseAffix','defense',660005,[101010011],{660005:[110]}],
  ['Eternity','Prefix','defense',5152101,[101010011],{51521010:[[360,440]],51521011:[[160,220]]}],
  ['Eternity','Prefix','morale',5152102,[761376],{51521020:[75,1,[240,300]],51521021:[50,1,[120,200]]}],
  ['Eternity','Prefix','nightmare',5152103,[245430],{51521030:[75,1,[240,300]],51521031:[50,1,[120,200]]}],
  ['Eternity','Prefix','shadow',5152104,[85666],{51521040:[75,1,[240,300]],51521041:[50,1,[120,200]]}],
  ['Eternity','Suffix','guard',5152105,[845362],{51521050:[75,1,[240,300]],51521051:[50,1,[120,200]]}],
  ['Eternity','Suffix','reign',5152107,[545427],{51521070:[50,2],51521071:[50,1]}],
  ['Eternity','EnchantAffixs','source',3603016,[376079584],{3603016:[]}],
  ['Headless_Cleric_Wand','BaseAffix','armorPen',1503213,[492264],
    {1503213:[[5,7]]}],
  ['Headless_Cleric_Wand','ChipAffix','overload',1601209,[13391733],
    {160547032:[20]}],
  ['Headless_Cleric_Wand','FixedBaseAffix','spell',520020,[101010059],
    {520020:[40]}],
  ['Headless_Cleric_Wand','Prefix','addedFire',1063200,[101010199],
    {106320000:[[82,84],[106,113]],106320001:[[63,65],[82,87]],106320002:[[41,43],[53,58]],106320003:[[30,32],[39,42]],106320004:[[22,24],[29,32]],106320005:[[14,16],[19,22]],106320006:[[10,12],[14,17]],106320007:[[2,3],[5,6]],106320008:[3,3],106320009:[1,2],106320010:[1,1],106320011:[1,1]}],
  ['Headless_Cleric_Wand','Prefix','int',1093200,[101010111],
    {109320000:[[91,117]],109320001:[[64,90]],109320002:[[46,63]],109320003:[[37,45]],109320004:[[30,36]],109320005:[[24,29]],109320006:[[19,23]],109320007:[[15,18]],109320008:[[12,14]],109320009:[[10,11]],109320010:[[13,16]],109320011:[[9,12]]}],
  ['Headless_Cleric_Wand','Prefix','spellLevel',1303200,[101080033],
    {130320000:[[3,4]],130320001:[3],130320002:[2]}],
  ['Headless_Cleric_Wand','Suffix','cast',1103201,[101010041,816339584],
    {110320100:[[37,47]],110320101:[[26,36]],110320102:[[22,25]],110320103:[[16,18]],110320104:[[13,14]],110320105:[[11,12]],110320106:[[9,10]],110320107:[8],110320108:[[6,7]],110320109:[5],110320110:[4],110320111:[3]}],
  ['Headless_Cleric_Wand','Suffix','critPct',1403208,[101010037],
    {140320800:[[181,234]],140320801:[[127,180]],140320802:[[91,126]],140320803:[[73,90]],140320804:[[59,72]],140320805:[[48,58]],140320806:[[37,47]],140320807:[[28,36]]}],
  ['Headless_Cleric_Wand','Suffix','double',1303204,[101080083],
    {130320400:[[41,52]],130320401:[[29,40]],130320402:[[21,28]],130320403:[[17,20]]}],
  ['Immolating_World','FixedBaseAffix','int',650005,[101010111],
    {650005:[24]}],
  ['Immolating_World','Prefix','defense',5152875,[317727104],
    {51528750:[[-8,-7],8],51528751:[[-6,-5],8]}],
  ['Immolating_World','Prefix','grant',5152871,[],
    {51528711:[403007,20,1]}],
  ['Immolating_World','Prefix','sharedCap',5152873,[68850],
    {51528731:[]}],
  ['Immolating_World','Prefix','tenacityCold',5152874,[112799880],
    {51528740:[[10,12],8],51528741:[[6,8],8]}],
  ['Immolating_World','Prefix','trigger',5152872,[100880504],
    {51528720:[20,0.5],51528721:[20,0.6]}],
  ['Israfels_Laws','BaseAffix','tenacity',60064201,[961638],
    {60064201:[1]}],
  ['Israfels_Laws','Prefix','focusCold',5143393,[986175104],
    {51433930:[[18,19]],51433931:[[13,14]]}],
  ['Israfels_Laws','Prefix','focusCrit',5143394,[261574],
    {51433940:[4],51433941:[[1,3]]}],
  ['Israfels_Sorrow','Prefix','intCold',5141554,[462111264],
    {51415540:[600,[449,469],[721,741]],51415541:[600,[297,317],[413,433]]}],
  ['Israfels_Sorrow','Prefix','intPct',5141553,[101010186],
    {51415530:[48],51415531:[36]}],
  ['Magmaskull','Prefix','cataclysm',5142594,[330179744],
    {51425941:[[30,40]]}],
  ['Magmaskull','Prefix','cataclysm',5142594,[330179744,3968477],
    {51425940:[40,[10,12]]}],
  ['Magmaskull','Prefix','magma',5142593,[16012669,16021013,7989645],
    {51425930:[100,[29,31],160,-6],51425931:[[80,100],[20,22],115,-6]}],
  ['Ninth_Apostles_Magic_Shield','BaseAffix','defense',1508214,[658284224],
    {1508214:[[4,5]]}],
  ['Ninth_Apostles_Magic_Shield','Prefix','activeLevel',1308201,[101080088],
    {130820100:[[3,4]],130820101:[3]}],
  ['Ninth_Apostles_Magic_Shield','Prefix','armorPen',1408201,[492264,467574],
    {140820100:[[26,33]],140820101:[[19,25]],140820102:[[14,18]],140820103:[[11,13]]}],
  ['Ninth_Apostles_Magic_Shield','Prefix','defense',1408208,[101010056],
    {140820800:[[341,442]],140820801:[[239,340]],140820802:[[201,238]],140820803:[[143,170]],140820804:[[115,136]],140820805:[[91,109]],140820806:[[74,88]],140820807:[[57,68]]}],
  ['Ninth_Apostles_Magic_Shield','Suffix','cast',1108200,[200000020,200000425],
    {110820000:[[37,47]],110820001:[[26,36]],110820002:[[22,25]],110820003:[[16,18]],110820004:[[13,14]],110820005:[[11,12]],110820006:[[9,10]],110820007:[8],110820008:[[6,7]],110820009:[5],110820010:[4],110820011:[3]}],
  ['Ninth_Apostles_Magic_Shield','Suffix','critDmg',1108203,[101010010],
    {110820300:[[91,117]],110820301:[[64,90]],110820302:[[54,63]],110820303:[[38,45]],110820304:[[31,36]],110820305:[[24,29]],110820306:[[20,23]],110820307:[[18,21]],110820308:[[15,17]],110820309:[[12,14]],110820310:[[9,11]],110820311:[[6,8]]}],
  ['Ninth_Apostles_Magic_Shield','Suffix','defense',1088202,[101010020],
    {108820200:[[41,45]],108820201:[[29,40]],108820202:[[21,28]],108820203:[[17,20]],108820204:[[14,16]],108820205:[[11,13]],108820206:[[9,10]],108820207:[[7,8]],108820208:[[21,24]],108820209:[[16,20]],108820210:[[12,15]],108820211:[[8,11]]}],
  ['Thunder_Tempered_Lightning_Ring','BaseAffix','defense',1502104,[101010020],
    {1502104:[[5,10]]}],
  ['Thunder_Tempered_Lightning_Ring','Prefix','defense',1052102,[101010056],
    {105210200:[[351,455]],105210201:[[245,350]],105210202:[[206,245]],105210203:[[147,175]],105210204:[[118,140]],105210205:[[93,112]],105210206:[[76,91]],105210207:[[59,70]],105210208:[[30,55]],105210209:[[10,20]],105210210:[[36,45]],105210211:[[20,35]]}],
  ['Thunder_Tempered_Lightning_Ring','Prefix','int',1092102,[101010111],
    {109210200:[[61,78]],109210201:[[43,60]],109210202:[[31,42]],109210203:[[25,30]],109210204:[[20,24]],109210205:[[17,19]],109210206:[[13,16]],109210207:[[10,12]],109210208:[[8,9]],109210209:[7],109210210:[[7,8]],109210211:[[5,6]]}],
  ['Thunder_Tempered_Lightning_Ring','Prefix','tenacity',1152108,[961638],
    {115210801:[1]}],
  ['Thunder_Tempered_Lightning_Ring','Suffix','critDmg',1302103,[101010010],
    {130210300:[[61,78]],130210301:[[44,60]],130210302:[[32,43]],130210303:[[23,31]],130210304:[[16,22]],130210305:[[11,15]],130210306:[[7,10]],130210307:[[5,6]]}],
  ['Thunder_Tempered_Lightning_Ring','Suffix','defense',1082102,[101010020],
    {108210200:[[28,35]],108210201:[[19,27]],108210202:[[16,19]],108210203:[[11,14]],108210204:[[9,11]],108210205:[[7,9]],108210206:[[6,7]],108210207:[5],108210208:[[17,21]],108210209:[[11,16]],108210210:[[9,10]],108210211:[[6,8]]}],
  ['Thunder_Tempered_Lightning_Ring','Suffix','double',1402106,[101080083],
    {140210600:[[27,34]],140210601:[[19,26]],140210602:[[14,18]],140210603:[[10,13]]}],
  ['Verdant_Steps','Prefix','defense',5144393,[331614144],
    {51443930:[[15,16]],51443931:[[12,13]]}],
  ['Verdant_Steps','Prefix','origin',5144391,[966307584,858089],
    {51443910:[[15,30]]}],
  ['Verdant_Steps','Prefix','originFire',5144399,[25727104],
    {51443990:[[10,12]],51443991:[[6,8]]}],
  ['Vorax_Limb_Digits','BaseAffix','tenacity',1721029,[961638],
    {172102900:[1]}],
  ['Vorax_Limb_Digits','Prefix','int',2511809,[101010111],
    {251180900:[[61,78]],251180901:[[43,60]],251180902:[[31,42]],251180903:[[25,30]],251180904:[[20,24]],251180905:[[17,19]]}],
  ['Vorax_Limb_Digits','Prefix','tenacity',2511810,[961638,101010117],
    {251181000:[1,5],251181002:[1,-5]}],
  ['Vorax_Limb_Digits','Prefix','tenacity',5452673,[961638],
    {54526731:[1]}],
  ['Vorax_Limb_Digits','Prefix','tenacity',5452673,[961638,101010117],
    {54526730:[1,[5,8]]}],
  ['Vorax_Limb_Digits','Suffix','affliction',2521806,[955137],
    {252180600:[[51,65]],252180601:[[36,50]],252180602:[[26,35]],252180603:[[21,25]],252180604:[[17,20]],252180605:[[14,16]]}],
  ['Vorax_Limb_Digits','Suffix','recovery',2524306,[101010070],
    {252430600:[[27,34]],252430601:[[19,26]],252430602:[[14,18]],252430603:[[11,13]]}],
  ['Vorax_Limb_Digits','Suffix','tenacityFire',5452672,[611804544],
    {54526720:[[25,30],6],54526721:[[15,20],6]}]
];
const rules=new Map();
for(const [slug,family,kind,group,links,tiers] of spellOptionGroups){
  for(const [id,ranges] of Object.entries(tiers))rules.set(+id,{slug,family,kind,group,links,ranges});
}

export function nativeSpellOptions(slug,affixes){
  const counts=new Map();
  const rows=affixes.map(a=>{
    const rule=rules.get(a.id);
    if(!rule||!(Array.isArray(rule.slug)?rule.slug.includes(slug):rule.slug===slug))return null;
    counts.set(rule.group,(counts.get(rule.group)??0)+1);
    if(rule.family!==a.family||a.invalid)return null;
    // Some responses omit DynArgs for a constant modifier. Never reconstruct
    // a partial array, a rolled value or the identity of a missing modifier.
    const fixed=a.args===undefined&&rule.ranges.length>0&&rule.ranges.every(Number.isFinite);
    const args=fixed?rule.ranges.slice():a.args??[];
    if(args.length!==rule.ranges.length)return null;
    if(!rule.ranges.every((range,i)=>{
      const x=args[i];
      return Number.isFinite(x)&&(Array.isArray(range)?x>=range[0]&&x<=range[1]:x===range);
    }))return null;
    return {id:a.id,kind:rule.kind,group:rule.group,args,ranges:rule.ranges,...(fixed?{fixed:true}:{})};
  });
  return rows.map(row=>row&&counts.get(row.group)===1?row:null);
}

export function eternityLimits(build){
  const entry=build.ss14Inputs?.gear?.[6];
  const log=entry?.logGear;
  if(entry?.itemId!=='gear-tlidb-com-cn-eternity'||entry.itemId!==build.gear?.slots?.[6]?.itemId
    ||log?.itemId!==entry.itemId||!Array.isArray(log.affixes))return {};
  const caps={};
  for(const option of nativeSpellOptions('Eternity',log.affixes)){
    if(option?.kind==='morale'||option?.kind==='nightmare')caps[option.kind]=option.args[2];
    if(option?.kind==='reign')caps.reign=10;
  }
  return caps;
}

export function validEternityStacks(build){
  const stacks=build.ss14Inputs?.eternityStacks;
  if(stacks===undefined)return true;
  if(!stacks||typeof stacks!=='object'||Array.isArray(stacks))return false;
  const caps=eternityLimits(build);
  return Object.entries(stacks).every(([k,v])=>Object.hasOwn(caps,k)&&Number.isInteger(v)&&v>=0&&v<=caps[k]);
}

// Most tooltip numbers follow argument order. These SS14 rows contain
// reordered arguments, repeated fields or a literal that is not a roll.
export function nativeDisplayOrder(rule,definition){
  if(!rule||!definition)return definition;
  const {kind}=rule;
  const order=kind==='intCold'?[[1,2,0],[0,1,2]]:kind==='trigger'?[[1,0],[0,1]]:
    kind==='magma'?[[0,1,2,3,4],[0,1,2,4,3]]:
    kind==='cast'&&definition.row.rollFragments.length===2?[[0,0],[0,0]]:null;
  if(!order)return definition;
  const align=(row,argumentOrder)=>row&&row.rollFragments.length===argumentOrder.length?{...row,argumentOrder}:row;
  return {...definition,row:align(definition.row,order[0]),ko:align(definition.ko,order[1])};
}
