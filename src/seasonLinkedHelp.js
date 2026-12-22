// SS14 card-linked help. Two different entries have the same English slug
// "Mark". Pin the numeric link and content digest, never look up by name.
const linked={
  136:{key:'Frost_Spike_Ice_Fission_Noble',slug:'Phantom',sha:'7222aaa74a6b9067275da8fd813bc94e1964750992e21676e2a228feab02a6d2',
    falloff:70},
  387:{key:'Flame_Focus_Flint_Magnificent',slug:'Melting_Strike',sha:'db1b33447949095df5e3464ff69748541c85046ae593fa5a3e6a355da5a7f940',
    hit:20,perSecond:498,seconds:1,critical:0},
  392:{key:'Spectral_Slash',slug:'Mark',sha:'33161693deefad4654ea6d30b29d5c0f691dd12248394d314c293032443fbc4c',
    damageTaken:30,seconds:5},
  639:{key:'Summon_Spider_Tank_Spider_Egg_Noble',slug:'Self-Destruct_Protocol',sha:'c92edbbffcfe7aebc32e89e0da10b6b1f6bd6995a609ce493cad3a099f30a09f',
    coefficient:115,delay:1},
  709:{key:'Wilt_Spike',slug:'Wilt',sha:'e09ab75bae043a2e2e13b884d4b579ba980d54d9cfd0554f60abea65f413c0e6',seconds:1.5,limit:30},
  710:{key:'Burning_Shot',slug:'Ignite',sha:'afd2f6e6420c051fa2bc1be14fb760b22e7bdc2f4ee4e727d068bb528c9a935f',seconds:4,limit:1},
  718:{key:'Marked_Rain_of_Arrows',slug:'Mark',sha:'fc85f5032951c98a23cde665e9e7e7c5cf6a694a46005e645e8a1fbc691b42ac',
    criticalTaken:10,evasion:-20},
  763:{key:'Scorching_Beam_Immolate_Noble',slug:'Self-Destruct',sha:'71bd72878a864597fbd681477991f65a4e176ab9f0e30c2ead5f404e14ac6b1d',
    cost:1,selfIncrease:10},
  764:{key:'Rising_Evil',slug:'Deterioration',sha:'a7fdb8915443a9881f52b9e06d4c150e4b6dc7983555264b68202fb97db8b1f1',
    ratio:60,seconds:1,limit:99},
  10000109:{key:'Rising_Evil',slug:'Profane',sha:'4c38c2b154f323d676283afa6016681d0be66e1a0d865c2e502fd25b5a241ad8',
    erosion:7,duration:7,seconds:10},
  776:{key:'Target_Projection',slug:'Enhanced_Mark',sha:'38c075bdff013133907f17322ce30ce14bbf399831c9a8001c95080cdb084538',
    projectileTaken:15,seconds:3},
};
export function cardHelp(id){
  const {key,slug,sha,...values}=linked[id];
  return {season:'SS14',sourceRecordKey:key,sourceUrl:'https://tlidb.com/en/'+key,
    helpId:id,helpSlug:slug,helpSha256:sha,...values};
}
