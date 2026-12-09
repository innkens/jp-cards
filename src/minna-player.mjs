export function makeMinnaPlayer(audio){
  let active;
  function stop(){
    if(!active)return;
    const previous=active;
    active=null;
    previous.events.abort();
    audio.pause();audio.removeAttribute('src');audio.load();audio.remove();
    previous.button.setAttribute('aria-pressed','false');
    previous.status.textContent='';
  }

  function play({url,button,status,slot,title}){
    stop();
    if(!url){status.textContent='Озвучка пока недоступна';return;}
    const current={button,status,events:new AbortController(),started:false};
    active=current;
    const options={signal:current.events.signal};
    const state=(message,playing=false)=>{
      if(active!==current)return;
      status.textContent=message;
      button.setAttribute('aria-pressed',String(playing));
    };
    const failed=()=>state('Не удалось воспроизвести запись. Нажмите «Прослушать», чтобы повторить.');
    audio.addEventListener('playing',()=>{
      if(audio.paused)return;
      current.started=true;state('Воспроизводится',true);
    },options);
    audio.addEventListener('waiting',()=>{if(!audio.paused)state('Загружаем запись…');},options);
    audio.addEventListener('pause',()=>{if(current.started&&audio.paused&&!audio.ended&&!audio.error)state('На паузе');},options);
    audio.addEventListener('ended',()=>state('Запись завершена'),options);
    audio.addEventListener('error',()=>{if(audio.error)failed();},options);
    state('Загружаем запись…');
    audio.setAttribute('aria-label',title);
    audio.src=url;
    slot.append(audio);
    void audio.play().catch(failed);
  }

  return {play,stop,stopWithin:element=>{if(active&&element.contains(active.button))stop();}};
}
