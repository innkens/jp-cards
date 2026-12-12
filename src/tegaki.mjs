import {setupInk} from './ink.mjs';
import {tegakiText as label} from './keyboard-text.mjs';

export function setupTegaki(app,{notify,listen,base}){
  let text='';
  let dispose=()=>{};

  function mount(){
    dispose();
    app.innerHTML='<h1>'+label.title+'</h1><p>'+label.help+'</p><section class="panel tegaki">'
      +'<canvas width="400" height="400" aria-label="'+label.canvas+'"></canvas>'
      +'<div class="row tegaki-actions"><button class="primary" type="button" data-ink="find">'+label.find+'</button>'
      +'<button type="button" data-ink="catalog">По всему справочнику</button>'
      +'<button type="button" data-ink="undo">'+label.undo+'</button><button type="button" data-ink="clear">'+label.clear+'</button></div>'
      +'<div class="tegaki-results" aria-label="'+label.candidates+'" role="group"></div><p class="tegaki-status" role="status"></p>'
      +'<label class="field">'+label.text+'<textarea rows="3" lang="ja"></textarea></label>'
      +'<div class="row"><button class="primary" type="button" data-ink="listen">'+label.listen+'</button>'
      +'<button type="button" data-ink="copy">'+label.copy+'</button></div>'
      +'<small class="tegaki-credit">Шаблоны штрихов: <a href="https://kanjivg.tagaini.net/">KanjiVG</a>, Ульрих Апель и соавторы, <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>. Штрихи преобразованы в сетку точек. Расширенные шаблоны: <a href="/tegaki-data/ANIMCJK-COPYING.txt">AnimCJK</a> (<a href="/tegaki-data/ARPHICPL.TXT">Arphic Public License</a>) и контуры Noto CJK (<a href="/tegaki-data/NOTO-OFL.txt">SIL OFL</a>).</small></section>';
    const panel=app.querySelector('.tegaki');
    const canvas=panel.querySelector('canvas');
    const field=panel.querySelector('textarea');
    const results=panel.querySelector('.tegaki-results');
    const status=panel.querySelector('.tegaki-status');
    const controls=Object.fromEntries([...panel.querySelectorAll('[data-ink]')].map(button=>[button.dataset.ink,button]));
    let pending=null;
    field.value=text;

    function updateButtons(){
      controls.find.disabled=controls.catalog.disabled=!ink.length||ink.drawing||Boolean(pending);
      controls.undo.disabled=!ink.length;
      controls.listen.disabled=controls.copy.disabled=!text.trim();
    }
    function invalidate(){
      pending?.abort();pending=null;
      status.textContent='';results.replaceChildren();
    }
    const ink=setupInk(canvas,{onStart:invalidate,onChange:updateButtons});
    function clear(){invalidate();ink.clear();}
    controls.undo.addEventListener('click',()=>{invalidate();ink.undo();});
    controls.clear.addEventListener('click',clear);
    field.addEventListener('input',()=>{text=field.value;updateButtons();});
    controls.listen.addEventListener('click',()=>{if(text.trim())listen(text);});
    controls.copy.addEventListener('click',async()=>{
      try{await navigator.clipboard.writeText(text);notify(label.copied);}
      catch{field.select();notify(label.copyFallback);}
    });
    async function recognize(mode){
      if(!ink.length||ink.drawing||pending)return;
      invalidate();
      const job=new AbortController();pending=job;updateButtons();
      status.textContent=label.loading;
      const timer=setTimeout(()=>job.abort(),9500);
      try{
        const response=await fetch(base+'/api/tegaki',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...ink.rawDrawing(),mode}),signal:job.signal
        });
        if(!response.ok)throw Error();
        const candidates=await response.json();
        if(pending!==job)return;
        const signs=Array.isArray(candidates)?candidates.filter(sign=>typeof sign==='string'&&sign.trim()&&!sign.includes('~')).slice(0,mode==='catalog'?10:5):[];
        status.textContent=signs.length?(mode==='catalog'?'Расширенный поиск: для редких знаков совпадение по форме приблизительное.':''):label.failure;
        for(const sign of signs){
          const button=document.createElement('button');
          button.type='button';button.lang='ja';button.textContent=sign;
          button.addEventListener('click',()=>{
            field.value=text+=sign;clear();controls.find.focus();
          });
          results.append(button);
        }
      }catch{
        if(pending===job)status.textContent=label.failure;
      }finally{
        clearTimeout(timer);
        if(pending===job){pending=null;updateButtons();}
      }
    }
    controls.find.addEventListener('click',()=>recognize('standard'));
    controls.catalog.addEventListener('click',()=>recognize('catalog'));
    dispose=()=>{invalidate();ink.dispose();};
    updateButtons();
  }
  return {mount,leave:()=>dispose()};
}
