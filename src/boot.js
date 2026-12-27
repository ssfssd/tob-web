// Leave a working reload link even if this entry module cannot be fetched.
const splash=document.querySelector('[data-role=startup]');
document.querySelector('#app').append(splash);
const hint=splash.querySelector('p');
const retry=splash.querySelector('a');
retry.href=location.href;
retry.addEventListener('click',event=>{event.preventDefault();location.reload();});
const slow=setTimeout(()=>{hint.textContent='자료를 불러오는 데 시간이 걸립니다. 연결 상태를 확인하거나 다시 열어 주세요.';},12000);
try{
  const {startSeasonEditor}=await import('./seasonApp.js');
  await startSeasonEditor();
}catch{
  hint.setAttribute('role','alert');
  hint.textContent='편집기를 열지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요.';
  retry.textContent='다시 시도';
  document.querySelector('#app').replaceChildren(splash);
}finally{clearTimeout(slow);}
