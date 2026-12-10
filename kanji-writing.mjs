import {setupInk} from './ink.mjs';

export function setupKanjiWriting(section){
  const board=section.querySelector('.kanji-board');
  const canvas=board.querySelector('canvas');
  const paths=[...board.querySelectorAll('.kanji-animated path')];
  const sample=section.querySelector('[data-kanji-sample]');
  const order=section.querySelector('[data-kanji-order]');
  const start=section.querySelector('[data-kanji-start]');
  const play=section.querySelector('[data-kanji-play]');
  const clear=section.querySelector('[data-kanji-clear]');
  const status=section.querySelector('[role=status]');
  const lifetime=new AbortController();
  const options={signal:lifetime.signal};
  let playing=null;
  const ink=setupInk(canvas,{coordinateSize:109,lineWidth:3.3,onChange:()=>{clear.disabled=!ink.length;}});
  function updateHints(){
    board.querySelector('.kanji-guide').toggleAttribute('hidden',!sample.checked);
    board.querySelector('.kanji-numbers').toggleAttribute('hidden',!order.checked);
  }
  for(const control of [sample,order])control.addEventListener('change',updateHints,options);
  function resetPlayback(){
    playing?.abort();playing=null;
    for(const path of paths){path.getAnimations().forEach(animation=>animation.cancel());path.style.visibility='hidden';}
    play.setAttribute('aria-pressed','false');play.textContent='Показать написание';
  }
  start.addEventListener('click',()=>{
    resetPlayback();canvas.hidden=false;ink.refresh();canvas.focus();
    start.setAttribute('aria-pressed','true');status.textContent='Можно писать на холсте.';
  },options);
  clear.addEventListener('click',()=>{
    ink.clear();status.textContent='Холст очищен.';
  },options);
  play.addEventListener('click',async()=>{
    resetPlayback();
    const job=new AbortController();playing=job;
    play.setAttribute('aria-pressed','true');play.textContent='Начать показ заново';
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    try{
      for(const [i,path] of paths.entries()){
        if(job.signal.aborted)return;
        status.textContent='Черта '+(i+1)+' из '+paths.length;
        path.style.visibility='visible';
        const length=path.getTotalLength();
        const animation=path.animate([{strokeDasharray:length,strokeDashoffset:length},{strokeDasharray:length,strokeDashoffset:0}],
          {duration:reduced?170:360+Math.min(240,length*2),fill:'both',easing:'linear'});
        await animation.finished;
      }
      if(playing===job){play.setAttribute('aria-pressed','false');play.textContent='Повторить написание';status.textContent='Показ завершён.';}
    }catch(error){if(!job.signal.aborted)throw error;}
  },options);
  updateHints();
  return ()=>{lifetime.abort();resetPlayback();ink.dispose();};
}
