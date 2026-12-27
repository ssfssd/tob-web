import {scanLogin} from './seasonLoginFile.js';

export async function readLoginSnapshot(file,current=()=>true,{signal,progress}={}){
  const active=()=>!signal?.aborted&&current();
  if(!active())return null;
  // Tiny inputs, test streams, and file:// offline builds need no worker.
  if(file?.size>=512*1024&&typeof Worker==='function'&&typeof File==='function'
    &&file instanceof File&&globalThis.location?.protocol!=='file:'){
    let worker;
    try{
      // Use the versioned, same-origin URL from the page. Module workers
      // do not receive the document's import map.
      const source=document.querySelector('script[data-worker-src]')?.dataset.workerSrc;
      const url=source&&new URL(source,document.baseURI);
      if(url&&url.origin===location.origin)worker=new Worker(url,{type:'module'});
    }catch{ /* A browser may disallow module workers. */ }
    if(worker){
      const result=await new Promise((resolve,reject)=>{
        const finish=(value,error)=>{
          signal?.removeEventListener('abort',cancel);
          worker.terminate();
          if(error)reject(error);
          else resolve(value);
        };
        const cancel=()=>finish(null);
        signal?.addEventListener('abort',cancel,{once:true});
        worker.onmessage=({data})=>{
          if(!active())return cancel();
          if(data.error)return finish(null,new Error(data.error));
          if(data.progress!==undefined)return progress?.(data.progress);
          finish(data.result);
        };
        worker.onerror=event=>{event.preventDefault();finish(undefined);};
        worker.onmessageerror=()=>finish(undefined);
        try{worker.postMessage(file);}catch{finish(undefined);}
      });
      if(result!==undefined)return result;
    }
  }
  return scanLogin(file,active,progress);
}
