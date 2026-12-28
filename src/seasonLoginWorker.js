import {scanLogin} from './seasonLoginFile.js?v=7be5bb119b80';

// One job per worker. No storage or network access is needed for the log.
self.onmessage=async({data:file})=>{
  try{
    const result=await scanLogin(file,undefined,progress=>self.postMessage({progress}));
    self.postMessage({result});
  }catch(error){
    self.postMessage({error:/^[가-힣]|^128MB/u.test(error?.message)?error.message:'게임 로그를 읽지 못했습니다.'});
  }
};
