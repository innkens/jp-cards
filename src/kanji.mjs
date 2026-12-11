import {standaloneReading} from './speech/furigana.mjs';
import {meanings} from './kanji-meanings.mjs';
import {setupKanjiWriting} from './kanji-writing.mjs';

export const isKanji=value=>/^\p{Script=Han}$/u.test(value);
export const unicodeKanji=sign=>'U+'+sign.codePointAt(0).toString(16).toUpperCase().padStart(4,'0');
const escape=value=>String(value??'').replace(/[&<>"']/gu,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const sources='<p class="kanji-sources muted">Чтения и словарные данные: <a href="https://www.edrdg.org/wiki/KANJIDIC_Project.html">KANJIDIC2, EDRDG</a> (<a href="https://www.edrdg.org/edrdg/licence.html">CC BY-SA 4.0</a>). Траектории: <a href="https://kanjivg.tagaini.net/">KanjiVG, Ульрих Апель и соавторы</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>). SVG-траектории извлечены в JSON, номера привязаны к началу черт.</p>';

export function kanjiQuery(value,known){
  const sign=value.trim();
  if(!sign)return {message:'Введите один кандзи.'};
  if(Array.from(sign).length!==1)return {message:'Введите только один знак.'};
  if(!isKanji(sign)||!known.has(sign))return {message:'Кандзи не найден в каталоге.'};
  return {sign};
}

function writingMarkup(sign,strokes){
  const lines=strokes.map(([d])=>'<path d="'+escape(d)+'"/>').join('');
  const numbers=strokes.map(([,x,y],i)=>'<text x="'+Math.max(4,x-4)+'" y="'+Math.max(6,y-3)+'">'+(i+1)+'</text>').join('');
  return '<section class="panel kanji-writing"><h2>Порядок черт</h2><div class="kanji-board">'
    +'<svg viewBox="0 0 109 109" role="img" aria-label="Порядок черт '+sign+'"><g class="kanji-guide">'+lines+'</g><g class="kanji-animated">'+lines+'</g><g class="kanji-numbers">'+numbers+'</g></svg>'
    +'<canvas width="400" height="400" hidden tabindex="0" aria-label="Холст для письма"></canvas></div>'
    +'<div class="row kanji-actions"><button type="button" class="primary" data-kanji-start aria-pressed="false">Начать писать</button>'
    +'<button type="button" data-kanji-play aria-pressed="false">Показать написание</button><button type="button" data-kanji-clear disabled>Очистить</button></div>'
    +'<div class="row kanji-hints"><label class="check"><input type="checkbox" data-kanji-order> Показать порядок черт</label>'
    +'<label class="check"><input type="checkbox" data-kanji-sample> Показать образец</label></div>'
    +'<p class="kanji-status muted" role="status"></p></section>';
}

export function setupKanji(app,{base,open,speak}){
  let catalog,active=null,stopWriting=null;
  const dataRoot=new URL('./kanji-data/',import.meta.url);
  const cache=new Map();
  async function json(name,signal){
    if(cache.has(name))return cache.get(name);
    const response=await fetch(new URL(name+'.json',dataRoot),{signal});
    if(!response.ok)throw Error();
    const value=await response.json();
    cache.set(name,value);return value;
  }
  const path=(sign='')=>base+'/kanji'+(sign?'/'+encodeURIComponent(sign):'');
  const link=(sign,text=sign)=>'<a href="'+path(sign)+'" data-kanji-sign="'+escape(sign)+'"'+(text===sign?' lang="ja"':'')+'>'+escape(text)+'</a>';
  const groupHref=count=>path()+'#kanji-strokes-'+count;
  function leave(){
    active?.abort();active=null;stopWriting?.();stopWriting=null;
  }
  function catalogMarkup(groups){
    const navigation=Object.keys(groups).map(count=>'<a href="#kanji-strokes-'+count+'" data-kanji-group="'+count+'">'+count+'</a>').join('');
    const items=Object.entries(groups).map(([count,signs])=>'<details class="kanji-group panel" id="kanji-strokes-'+count+'" data-count="'+count+'"><summary>'+count+' · число черт <small>('+Array.from(signs).length+' знаков)</small></summary><div class="kanji-glyphs"></div></details>').join('');
    return '<h1>Порядок черт кандзи</h1><form class="kanji-search panel" novalidate>'
      +'<label class="field">Поиск по одному кандзи<input type="search" name="character" placeholder="日" autocomplete="off"></label>'
      +'<button class="primary" type="submit">Найти</button><p class="kanji-status error" role="status"></p></form>'
      +'<nav class="kanji-counts" aria-label="По числу черт">'+navigation+'</nav><div class="kanji-groups">'+items+'</div>'+sources;
  }
  function expandGroup(count,scroll=false){
    const details=app.querySelector('#kanji-strokes-'+count);
    if(!details)return;
    details.open=true;
    const row=details.querySelector('.kanji-glyphs');
    if(!row.hasChildNodes())row.innerHTML=Array.from(catalog[count],sign=>link(sign)).join('');
    if(scroll){details.scrollIntoView({block:'start'});details.querySelector('summary').focus({preventScroll:true});}
  }
  function cardMarkup(sign,card){
    const related=[...new Set(['文','日',...Array.from(catalog[card.count]??'')])]
      .filter(item=>item!==sign&&catalog[card.count]?.includes(item)).slice(0,8);
    const meaningsRu=meanings[sign], reading=standaloneReading(card);
    return '<nav class="row kanji-back">'+link('','К каталогу')+'</nav>'
      +'<div class="kanji-card"><section class="panel kanji-details"><h1 lang="ja">'+sign+'</h1>'
      +'<div class="row"><span class="badge">Черт: '+card.count+'</span>'+(card.joyo?'<span class="badge" lang="ja">常用漢字</span>':'')+'</div>'
      +'<dl><div hidden><dt>Unicode</dt><dd>'+unicodeKanji(sign)+'</dd></div>'
      +'<dt>Онъёми</dt><dd lang="ja">'+escape(card.on.join('、')||'—')+'</dd>'
      +'<dt>Кунъёми</dt><dd lang="ja">'+escape(card.kun.join('、')||'—')+'</dd>'
      +'<dt>Чтение для фуриганы</dt><dd'+(reading?' lang="ja"':'')+'>'+escape(reading||'Чтение для отдельного знака не указано в словаре.')+'</dd>'
      +'<dt>Значение</dt><dd data-kanji-meaning>'+escape(meaningsRu||'Русское значение пока не добавлено.')+'</dd></dl>'
      +(!meaningsRu&&card.en.length?'<p lang="en" class="muted">'+escape(card.en.join('; '))+'</p>':'')
      +(sign==='日'?'<p><a href="https://kanji.reader.bz/shodo/%E6%97%A5">Каллиграфия 日</a></p>':'')
      +'<button type="button" data-kanji-speak>Озвучить</button>'
      +'</section>'+(card.strokes?.length?writingMarkup(sign,card.strokes):'<section class="panel"><h2>Порядок черт</h2><p>Схема написания пока недоступна</p></section>')+'</div>'
      +'<section class="panel section"><h2>Другие кандзи с таким числом черт</h2><div class="kanji-glyphs">'+related.map(item=>link(item)).join('')
      +'</div><a href="'+groupHref(card.count)+'" data-kanji-count-back="'+card.count+'">Все кандзи · '+card.count+' черт</a></section>'+sources;
  }
  async function setupTranslation(card,signal){
    if(!globalThis.Translator||!card.en.length)return;
    const options={sourceLanguage:'en',targetLanguage:'ru'};
    let translator;
    try{
      if(await globalThis.Translator.availability(options)!=='available'||signal.aborted)return;
      const value=app.querySelector('[data-kanji-meaning]');
      translator=await globalThis.Translator.create({...options,signal});
      const result=await translator.translate(card.en.join('; '),{signal});
      if(!signal.aborted&&value.isConnected&&/\p{Script=Cyrillic}/u.test(result))value.textContent='Автоматический перевод словарного значения: '+result;
    }catch{}finally{translator?.destroy();}
  }
  function focusHeading(){
    const heading=app.querySelector('h1');
    heading.tabIndex=-1;heading.focus({preventScroll:true});
  }
  async function mount(sign,group='',focus=false){
    leave();
    active=new AbortController();
    const {signal}=active;
    app.innerHTML='<h1>Порядок черт кандзи</h1><p role="status">Загружаем справочник…</p>';
    try{
      catalog=await json('catalog',signal);
      const known=new Set(Array.from(Object.values(catalog).join('')));
      signal.throwIfAborted();
      if(sign){
        if(!isKanji(sign)||!known.has(sign)){
          app.innerHTML='<h1>Кандзи не найден</h1><p>'+link('','Вернуться в каталог')+'</p>'+sources;
        }else{
          const bucket=await json((sign.codePointAt(0)>>8).toString(16),signal);
          signal.throwIfAborted();
          const card=bucket[sign];
          app.innerHTML=cardMarkup(sign,card);
          app.querySelector('[data-kanji-speak]').addEventListener('click',()=>{
            const reading=standaloneReading(card);
            speak(sign,reading?'{'+sign+'|'+reading+'}':null,meanings[sign]??'');
          },{signal});
          const writing=app.querySelector('.kanji-writing');
          if(writing)stopWriting=setupKanjiWriting(writing);
          if(!meanings[sign])void setupTranslation(card,signal);
        }
      }else{
        app.innerHTML=catalogMarkup(catalog);
        const form=app.querySelector('.kanji-search'),field=form.elements.character;
        form.addEventListener('submit',event=>{
          event.preventDefault();
          const {sign,message}=kanjiQuery(field.value,known);
          form.querySelector('[role=status]').textContent=message??'';
          field.setAttribute('aria-invalid',String(Boolean(message)));
          if(sign)open(sign);else field.focus();
        },{signal});
        for(const item of app.querySelectorAll('.kanji-group'))item.addEventListener('toggle',()=>{
          if(item.open)expandGroup(item.dataset.count);
        },{signal});
        expandGroup(group||Object.keys(catalog)[0],Boolean(group));
      }
      if(focus&&!group)focusHeading();
    }catch{
      if(!signal.aborted)app.innerHTML='<h1>Порядок черт кандзи</h1><p>Не удалось загрузить справочник. Обновите страницу и попробуйте снова.</p>';
    }
  }
  app.addEventListener('click',event=>{
    const anchor=event.target.closest('a[data-kanji-sign],a[data-kanji-group],a[data-kanji-count-back]');
    if(!anchor||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    if(anchor.dataset.kanjiGroup){
      history.replaceState(history.state,'',groupHref(anchor.dataset.kanjiGroup));
      expandGroup(anchor.dataset.kanjiGroup,true);
    }else open(anchor.dataset.kanjiSign??'',anchor.dataset.kanjiCountBack??'');
  });
  return {mount,leave};
}
