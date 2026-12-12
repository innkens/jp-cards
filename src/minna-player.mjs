import {claimPlayback,resetAudio,stopPlayback} from './speech/playback.mjs';
import {speechSettings} from './speech/tts.mjs';

export function makeMinnaPlayer(audio){
  let active;
  function stop(){
    if(!active)return;
    const previous=active;
    active=null;
    previous.release();
    previous.events.abort();
    resetAudio(audio);
    previous.button.setAttribute('aria-pressed','false');
    previous.status.textContent='';
  }

  function play({url,button,status,slot,title}){
    stopPlayback();
    if(!url){status.textContent='Озвучка пока недоступна';return;}
    const current={button,status,events:new AbortController(),started:false};
    current.release=claimPlayback(stop,button);
    active=current;
    const options={signal:current.events.signal};
    const state=(message,playing=false)=>{
      if(active!==current)return;
      status.textContent=message;
      button.setAttribute('aria-pressed',String(playing));
    };
    const failed=error=>{
      if(active!==current)return;
      if(error?.name==='NotAllowedError'){
        state('Браузер ждёт касания. Нажмите «Прослушать» ещё раз.');return;
      }
      state('Запись не загрузилась. Можно повторить попытку.');
      try {
        const source=new URL(url,document.baseURI);
        if(source.origin!=='https://www.3anet.co.jp')return;
        const link=document.createElement('a');
        link.href=source.href;link.target='_blank';link.rel='noopener noreferrer';
        link.textContent='Открыть запись у издателя';
        status.append(' ',link);
      } catch {}
    };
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
    audio.setAttribute('controlslist','nodownload');
    audio.className='minna-shared-audio';
    audio.controls=true;audio.preload='none';
    audio.src=url;
    audio.playbackRate=speechSettings.rate;
    audio.volume=speechSettings.volume;
    slot.append(audio);
    void audio.play().catch(failed);
  }

  return {play,stop,stopWithin:element=>{if(active&&element.contains(active.button))stop();}};
}
