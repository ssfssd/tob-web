import {loginOwner} from './seasonLoginPact.js';

// Only this browser can associate a saved copy with a previously corrected
// character. Neither the storage key nor the character digest travels in a build.
const KEY='tob.ss14.spiritLevels.v1';
const limit=64;
const slots=doc=>doc.targetBuild.pact?.slots??[];
const valid=n=>Number.isInteger(n)&&n>=1&&n<=6;
const fresh=()=>({salt:crypto.randomUUID(),copies:[],characters:[]});

export function createSpiritMemory(storage){
  function load(){
    const raw=storage.getItem(KEY);
    if(!raw)return fresh();
    const data=JSON.parse(raw);
    if(typeof data.salt!=='string'||!Array.isArray(data.copies)||!Array.isArray(data.characters))
      throw Error('정령 레벨 기록을 읽을 수 없습니다.');
    return data;
  }
  function update(edit){
    try{
      if(!storage.getItem(KEY))return;
      const data=load();
      if(edit(data))storage.setItem(KEY,JSON.stringify(data));
    }catch{/* Optional preferences must never prevent applying or saving a build. */}
  }
  return {
    async read(root){
      try{
        const owner=loginOwner(root);
        if(!owner||!globalThis.crypto?.subtle)return null;
        const {salt,characters}=load();
        const bytes=new TextEncoder().encode(salt+owner);
        const hash=await crypto.subtle.digest('SHA-256',bytes);
        const key=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
        const levels=characters.find(c=>c.key===key)?.levels??{};
        return {salt,key,levels};
      }catch{return null;}
    },
    bind(doc,match){
      if(!match)return;
      try{
        const data=storage.getItem(KEY)?load():{salt:match.salt,copies:[],characters:[]};
        if(data.salt!==match.salt)return;
        const key=match.key;
        data.copies=[{id:doc.id,key},...data.copies.filter(c=>c.id!==doc.id)].slice(0,limit);
        // Refresh an existing correction when a current rank is available.
        // Do not promote an assumed maximum or an earlier login to a correction.
        const levels=data.characters.find(c=>c.key===key)?.levels;
        if(levels)for(const slot of slots(doc)){
          const s=slot?.spirit;
          if(s&&!s.assumedMaxLevel&&!s.earlierLogin&&!s.rememberedLevel&&valid(s.level)&&Object.hasOwn(levels,s.spiritId))
            levels[s.spiritId]=s.level;
        }
        storage.setItem(KEY,JSON.stringify(data));
      }catch{/* Private browsing may disable storage. */}
    },
    edited(before,after){
      if(before.id!==after.id)return;
      const changes=[];
      for(const [index,slot] of slots(after).entries()){
        const a=slots(before)[index]?.spirit,b=slot?.spirit;
        if(a&&b&&a.spiritId===b.spiritId&&valid(b.level)&&!b.assumedMaxLevel&&!b.earlierLogin&&!b.rememberedLevel&&
           (a.level!==b.level||a.assumedMaxLevel||a.earlierLogin||a.rememberedLevel))changes.push([b.spiritId,b.level]);
      }
      if(!changes.length)return;
      update(data=>{
        const key=data.copies.find(c=>c.id===after.id)?.key;
        if(!key)return false;
        const levels=data.characters.find(c=>c.key===key)?.levels??{};
        for(const [id,level] of changes)levels[id]=level;
        data.characters=[{key,levels},...data.characters.filter(c=>c.key!==key)].slice(0,limit);
        return true;
      });
    },
    detach(id){
      update(data=>{
        const old=data.copies;
        data.copies=old.filter(c=>c.id!==id);
        return data.copies.length!==old.length;
      });
    },
  };
}
