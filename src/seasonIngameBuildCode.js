import { readBoundedBuildCode } from './seasonBuildCode.js';
import { validGameNumber } from './seasonFarming.js';

const origin = 'https://tools.winterer.dev';
const decoder = new TextDecoder('utf-8', {fatal:true});
const readJson = async stream => JSON.parse(decoder.decode(await readBoundedBuildCode(stream)), (key,value)=>{
  if (['__proto__','constructor','prototype'].includes(key)) throw new Error('빌드 데이터 형식이 올바르지 않습니다.');
  return value;
});

export function parseIngameBuildCode(raw) {
  let code = typeof raw === 'string' && raw.length <= 2048 ? raw.trim() : '';
  if (code.startsWith('https://')) {
    const url = URL.parse(code);
    const key = url?.pathname === '/tli/ingame/' ? 'id' : url?.pathname === '/tli/view/' ? 'ingame' : '';
    if (key && url.origin === origin && !url.username && !url.password && url.searchParams.getAll(key).length === 1
      && !url.searchParams.has('code') && !url.searchParams.has(key === 'id' ? 'ingame' : 'id')) code = url.searchParams.get(key);
    else code = '';
    code = code.replaceAll(' ', '+');
  }
  if (!validGameNumber(code))
    throw new Error('게임에서 복사한 빌드코드 또는 미니토치 인게임 링크를 입력하세요.');
  return code;
}

export function localMinitorchCode(raw) {
  if(typeof raw!=='string'||raw.length>2700000)return null;
  const text=raw.trim();
  if(/^TLP[01]\./u.test(text))return text;
  if(!text.startsWith(origin+'/'))return null;
  const link=URL.parse(text);
  if(link?.origin!==origin||link.username||link.password||!/^\/tli\/(?:ss14\/)?view\/$/u.test(link.pathname)
      ||link.searchParams.has('ingame')||link.searchParams.getAll('code').length!==1)return null;
  return link.searchParams.get('code');
}

export async function decodeMinitorchBuild(code,meta={}) {
  if(typeof code!=='string'||code.length>2700000||!/^TLP[01]\.[A-Za-z0-9_-]+$/u.test(code))
    throw Error('미니토치 빌드 코드를 확인하세요.');
  try {
    const bytes=Uint8Array.from(atob(code.slice(5).replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
    const stream=new Blob([bytes]).stream();
    const payload=await readJson(code.startsWith('TLP1.')?stream.pipeThrough(new DecompressionStream('deflate')):stream);
    if(payload?.v!==3)throw Error();
    const text=value=>typeof value==='string'?value.slice(0,160):'';
    return {title:text(meta.title)||text(payload.name),main:text(meta.main),season:text(payload.se),payload};
  } catch {
    throw Error('미니토치에서 받은 빌드 형식을 확인할 수 없습니다.');
  }
}

// A game number is a server-side reference, never a compressed build.
// Only the documents explicitly saved on this device can identify a local match.
export function savedGameReferences(raw, documents, type) {
  const code = parseIngameBuildCode(raw);
  if (!['character','farm'].includes(type)) throw Error('불러올 빌드 종류를 확인하세요.');
  return documents.filter(doc => {
    const inputs = doc.targetBuild.ss14Inputs;
    return (type === 'farm' ? inputs.farming?.gameCode : inputs.characterCode) === code;
  }).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
}
