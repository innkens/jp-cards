import {makeMinnaPlayer} from './minna-player.mjs';
import {sharedAudio} from './speech/playback.mjs';

const publisher='https://www.3anet.co.jp';
const catalogue=publisher+'/en/catalogue.html';
const editions=publisher+'/en/minnanonihongo_dai3pan.html';
const book=id=>publisher+'/np/en/books/'+id+'/';
const publishedFile=path=>publisher+'/pdf/'+path;
const freeResource=id=>publisher+'/np/en/resrcs/'+id+'/';
const accessNote='Издатель опубликовал ознакомительный фрагмент. Полное издание доступно у издателя.';

export const minnaVolumes=[
  {id:'elementary-1',jlpt:'N5',title:'Elementary I',stage:'Начальный I',japanese:'初級',reading:'しょきゅう',number:'I',
    description:'Уроки 1–25. Знакомство, повседневные ситуации и базовые грамматические конструкции.',
    books:[['3-е издание',1300],['2-е издание',2300],['2-е издание · ромадзи',2301]],
    audio:[
      ['3-е издание · уроки 0–25',130020,'Вводные записи, диалоги и задания.'],
      ['2-е издание · уроки 1–25',230020,'Записи с диска основного учебника.'],
      ['25 заданий по аудированию · 2-е издание',234421,'Записи к тетради Chōkai Task 25.']
    ],
    materials:[
      ['Темы диалогов и задания по чтению · PDF',publisher+'/np/en/secure/0-0001-03-130000/0-0001-03-130000-1.pdf','Японская версия для 3-го издания.'],
      ['Темы диалогов и задания по чтению · английский PDF',publisher+'/np/en/secure/0-0001-03-130000/0-0001-03-130000-3.pdf','Английская версия для 3-го издания.'],
      ['Изменения в лексике и выражениях · PDF',publishedFile('minnanonihongo_3/goi_shokyu1.pdf'),'Сравнение 2-го и 3-го изданий Elementary I.'],
      ['Исправления к первому тиражу · PDF',publishedFile('errata/minnna_s_1_main_3rd.pdf'),'Таблица исправлений 3-го издания.']
    ],
    supplements:[
      ['Перевод и грамматика · русский · 2-е изд.',2318],['Перевод и грамматика · английский · 3-е изд.',1302],
      ['Сборник упражнений · 3-е изд.',1350],['Тетрадь по кандзи · 3-е изд.',1354],
      ['Сборник упражнений · 2-е изд.',2350],['Грамматические модели · 2-е изд.',2352],['Тетрадь по кандзи · 2-е изд.',2354],
      ['25 текстов для чтения · 2-е изд.',2342],['25 заданий по аудированию · 2-е изд.',2344],['Господин Миллер · книга для чтения I',2470]
    ]},
  {id:'elementary-2',jlpt:'N4',title:'Elementary II',stage:'Начальный II',japanese:'初級',reading:'しょきゅう',number:'II',
    description:'Уроки 26–50. Продолжение начального курса с более сложными диалогами и грамматикой.',
    books:[['3-е издание',1400],['2-е издание',2400]],
    audio:[
      ['3-е издание · уроки 26–50',140020,'Диалоги и задания.'],
      ['2-е издание · уроки 26–50',240020,'Записи с диска основного учебника.']
    ],
    materials:[
      ['Темы диалогов и задания по чтению · PDF',publisher+'/np/en/secure/0-0001-03-140000/0-0001-03-140000-1.pdf','Японская версия для 3-го издания.'],
      ['Темы диалогов и задания по чтению · английский PDF',publisher+'/np/en/secure/0-0001-03-140000/0-0001-03-140000-3.pdf','Английская версия для 3-го издания.'],
      ['Изменения в лексике и выражениях · PDF',publishedFile('minnanonihongo_3/goi_shokyu2.pdf'),'Сравнение 2-го и 3-го изданий Elementary II.'],
      ['Исправления к первому тиражу · PDF',publishedFile('errata/minnna_s_2_main_3rd.pdf'),'Таблица исправлений 3-го издания.']
    ],
    supplements:[
      ['Перевод и грамматика · русский · 2-е изд.',2418],['Перевод и грамматика · английский · 3-е изд.',1402],
      ['Сборник упражнений · 3-е изд.',1450],['Тетрадь по кандзи · 3-е изд.',1454],
      ['Сборник упражнений · 2-е изд.',2450],['Грамматические модели · 2-е изд.',2452],['Тетрадь по кандзи · 2-е изд.',2454],
      ['25 текстов для чтения · 2-е изд.',2442],['25 заданий по аудированию · 2-е изд.',2444],['Господин Миллер · книга для чтения II',2472]
    ]},
  {id:'intermediate-1',jlpt:'N3',title:'Intermediate I',stage:'Средний I',japanese:'中級',reading:'ちゅうきゅう',number:'I',
    description:'Переход к среднему уровню. Разговор, аудирование, чтение и письмо по темам.',
    books:[['Основной учебник',2800]],
    audio:[['Аудио учебника · уроки 1–12',280020,'Диалоги, тексты и задания на аудирование.']],
    supplements:[['Перевод и грамматика · английский',2802],['Сборник упражнений',2850],['Тетрадь по лексике',2852],['Пособие преподавателя',2840]]},
  {id:'intermediate-2',jlpt:'N2',title:'Intermediate II',stage:'Средний II',japanese:'中級',reading:'ちゅうきゅう',number:'II',
    description:'Продолжение среднего курса. Более сложные диалоги, тексты и письменные задания.',
    books:[['Основной учебник',2900]],
    audio:[['Аудио учебника · уроки 13–24',290020,'Записи к урокам.']],
    supplements:[['Перевод и грамматика · английский',2902],['Сборник упражнений',2950],['Тетрадь по лексике',2952],['Пособие преподавателя',2940]]}
];

const resource=(label,url,context='')=>'<a href="'+url+'" target="_blank" rel="noopener noreferrer"'+(context?' aria-label="'+label+' · '+context+'"':'')+'>'+label+'</a>';
const resources=(entries,context)=>'<ul class="minna-links">'+entries.map(([label,id])=>'<li class="minna-book row between"><span>'+label+'</span><button type="button" data-minna-book="'+id+'" aria-label="Открыть материал · '+label+' · '+context+'">Открыть</button></li>').join('')+'</ul>';
const publisherResources=entries=>'<ul class="minna-links minna-resources">'+entries.map(([label,url,description])=>'<li><button type="button" data-minna-file="'+url+'">'+label+'</button><p class="muted">'+description+'</p></li>').join('')+'</ul>';
const audioPanel=(volume,inReader=false)=>'<div class="minna-audio" data-minna-audio="'+volume.id+'">'
  +'<label class="field">Записи<select data-minna-collection>'+volume.audio.map(([title,id])=>'<option value="'+id+'">'+title+'</option>').join('')+'</select></label>'
  +'<p class="muted" data-minna-audio-info></p><div class="row" data-minna-selectors hidden><label class="field">Урок<select data-minna-lesson disabled></select></label>'
  +'<label class="field">Дорожка<select data-minna-track disabled></select></label></div>'
  +'<button type="button" class="primary" data-minna-play disabled aria-pressed="false">Прослушать</button><div data-minna-slot></div>'
  +'<p data-minna-audio-status class="muted" role="status">Загружаем список дорожек…</p>'
  +(inReader?'':'<p data-minna-audio-source class="muted"></p>')+'</div>';

export function minnaPage(){
  const groups=minnaVolumes.map(volume=>'<article class="panel minna-volume" id="'+volume.id+'" aria-labelledby="'+volume.id+'-title">'
    +'<div class="row"><span class="badge level" data-level="'+volume.jlpt+'">≈ '+volume.jlpt+'</span><span class="muted">'+volume.stage+'</span></div>'
    +'<h2 id="'+volume.id+'-title">'+volume.title+'</h2><p lang="ja" class="minna-japanese">みんなの<ruby>日本語<rt>にほんご</rt></ruby> <ruby>'+volume.japanese+'<rt>'+volume.reading+'</rt></ruby> '+volume.number+'</p>'
    +'<p>'+volume.description+'</p>'+resources(volume.books,volume.title)
    +'<details open><summary>Бесплатное аудио</summary>'+audioPanel(volume)+'</details>'
    +(volume.id==='elementary-1'?'<details><summary>Практика чтения · дни недели</summary><div data-minna-practice></div></details>':'')
    +(volume.materials?'<details><summary>Бесплатные материалы</summary>'+publisherResources(volume.materials)+'</details>':'')
    +'<details><summary>Грамматика и упражнения</summary>'+resources(volume.supplements,volume.title)+'</details></article>').join('');
  return '<h1>Minna no Nihongo</h1><p class="muted">Бесплатные записи, PDF и ознакомительные фрагменты 3A Corporation. Уровни JLPT указаны как ориентир.</p>'
    +'<section class="panel minna-reader section" data-minna-reader hidden><div class="row between"><h2 tabindex="-1"></h2><button type="button" data-minna-close>Закрыть просмотр</button></div><p class="muted" data-minna-reader-note></p><div data-minna-frame></div></section>'
    +'<div class="grid minna-grid section">'+groups+'</div>'
    +'<p class="muted">Записи и документы загружаются с сайта издателя. Для прослушивания выберите своё издание.</p>'
    +'<div class="row minna-sources">'+resource('Каталог 3A Corporation',catalogue)+resource('Сведения о третьем издании',editions)+'</div>';
}

export function setupMinna(app){
  let media, request;
  let clips=new Map(), practiceRequest, readerRequest=0;
  const player=makeMinnaPlayer(sharedAudio());
  const {stop}=player;
  const cache=()=>request??=fetch(new URL('./minna-media.json',import.meta.url)).then(response=>{
    if(!response.ok)throw Error('Каталог недоступен');
    return response.json();
  }).then(result=>{media=result;return result;}).catch(error=>{request=null;throw error;});
  function configure(panel,resetLesson=false,resetTrack=false) {
    const volume=minnaVolumes.find(item=>item.id===panel.dataset.minnaAudio);
    const collection=panel.querySelector('[data-minna-collection]');
    const lesson=panel.querySelector('[data-minna-lesson]');
    const track=panel.querySelector('[data-minna-track]');
    const source=panel.querySelector('[data-minna-audio-source]');
    const status=panel.querySelector('[data-minna-audio-status]');
    const selected=volume.audio.find(item=>String(item[1])===collection.value);
    const lessons=media?.audio?.[collection.value]??[];
    panel.querySelector('[data-minna-audio-info]').textContent=selected?.[2]??'';
    if(source)source.innerHTML='<button type="button" data-minna-player="'+collection.value+'">Открыть все дорожки здесь</button>';
    if(resetLesson)lesson.innerHTML=lessons.map(([number],index)=>'<option value="'+index+'">'+(number===0?'Введение':'Урок '+number)+'</option>').join('');
    const tracks=lessons[Number(lesson.value)]?.[1]??[];
    if(resetLesson||resetTrack)track.innerHTML=tracks.map((_,index)=>'<option value="'+index+'">Дорожка '+(index+1)+'</option>').join('');
    lesson.disabled=!lessons.length;
    track.disabled=!tracks.length;
    panel.querySelector('[data-minna-selectors]').hidden=!lessons.length;
    const path=tracks[Number(track.value)];
    panel.querySelector('[data-minna-play]').disabled=!path;
    status.textContent=path?'':'Озвучка пока недоступна';
  }
  const practiceData=()=>practiceRequest??=Promise.all(['records','assets'].map(async name=>{
    const response=await fetch(new URL('./minna-audio/'+name+'.json',import.meta.url));
    if(!response.ok)throw Error();
    return response.json();
  })).catch(error=>{practiceRequest=null;throw error;});
  async function mountPractice(panel){
    try{
      const [records,assets]=await practiceData();
      if(!panel.isConnected)return;
      clips=new Map(records.map(record=>[record.id,assets[record.id]?.file]));
      for(const record of records){
        const item=document.createElement('div');item.className='minna-practice-item';
        item.innerHTML='<p lang="ja"></p><button type="button" data-minna-record aria-pressed="false">Прослушать</button><div data-minna-slot></div><p data-minna-audio-status role="status" class="muted"></p>';
        item.querySelector('p').textContent=record.text+(record.reading?'（'+record.reading+'）':'');
        const button=item.querySelector('button');
        button.dataset.minnaRecord=record.id;
        button.setAttribute('aria-label','Прослушать '+record.text+(record.reading?' '+record.reading:''));
        if(!clips.get(record.id))item.querySelector('[role=status]').textContent='Озвучка пока недоступна';
        panel.append(item);
      }
    }catch{if(panel.isConnected)panel.textContent='Озвучка пока недоступна';}
  }
  async function mount(){
    stop();readerRequest++;
    app.innerHTML=minnaPage();
    const panels=[...app.querySelectorAll('[data-minna-audio]')];
    void mountPractice(app.querySelector('[data-minna-practice]'));
    try { await cache(); }
    catch {}
    for(const panel of panels)if(panel.isConnected)configure(panel,true);
  }
  let readerTrigger;
  function reader(label,url,note,source,trigger){
    const panel=app.querySelector('[data-minna-reader]');
    if(!panel)return;
    stop();readerTrigger=trigger;
    panel.querySelector('h2').textContent=label;
    panel.querySelector('[data-minna-reader-note]').textContent=note;
    const frame=panel.querySelector('[data-minna-frame]');
    frame.replaceChildren();
    if(url){
      const iframe=document.createElement('iframe');
      iframe.src=url;iframe.title=label;iframe.referrerPolicy='no-referrer';
      frame.append(iframe);
    }
    frame.insertAdjacentHTML('beforeend','<p class="muted" data-minna-external>'+resource('Открыть оригинал у издателя',source)+'</p>');
    panel.hidden=false;
    panel.querySelector('h2').focus();
    panel.scrollIntoView({block:'start'});
    return frame;
  }
  window.addEventListener('pagehide',stop);
  app.addEventListener('toggle',event=>{
    if(event.target.matches('.minna-volume details')&&!event.target.open)player.stopWithin(event.target);
  },true);
  app.addEventListener('change',event=>{
    const eventTarget=event.target;
    const panel=eventTarget.closest('[data-minna-audio]');
    if(panel){stop();configure(panel,eventTarget.hasAttribute('data-minna-collection'),eventTarget.hasAttribute('data-minna-lesson'));}
  });
  app.addEventListener('click',async event=>{
    if(event.target.closest('[data-minna-external] a,.minna-sources a'))stop();
    const control=event.target.closest('[data-minna-book],[data-minna-file],[data-minna-player],[data-minna-close],[data-minna-play],[data-minna-record]');
    if(!control)return;
    if(control.hasAttribute('data-minna-play')||control.hasAttribute('data-minna-record')){
      const panel=control.closest('.minna-audio,.minna-practice-item');
      const status=panel.querySelector('[data-minna-audio-status]'),slot=panel.querySelector('[data-minna-slot]');
      let url,title;
      if(control.hasAttribute('data-minna-play')){
        const [collection,lesson,track]=[...panel.querySelectorAll('select')];
        const entry=media?.audio?.[collection.value]?.[Number(lesson.value)]?.[1]?.[Number(track.value)];
        if(entry)url=publisher+entry;
        title=[collection,lesson,track].map(field=>field.selectedOptions[0]?.textContent).filter(Boolean).join(' · ');
      }else{
        const file=clips.get(control.dataset.minnaRecord);
        if(typeof file==='string'&&/^[a-z0-9-]+\.[a-f0-9]{16}\.mp3$/u.test(file))url=new URL('./minna-audio/'+file,import.meta.url).href;
        title=control.getAttribute('aria-label');
      }
      player.play({url,title,button:control,status,slot});
      return;
    }
    const readerJob=++readerRequest;
    if(control.hasAttribute('data-minna-close')){
      const panel=control.closest('[data-minna-reader]');
      player.stopWithin(panel);
      panel.hidden=true;panel.querySelector('[data-minna-frame]').replaceChildren();readerTrigger?.focus();
    }else if(control.dataset.minnaPlayer){
      stop();
      const panel=control.closest('[data-minna-audio]');
      const label=panel.querySelector('[data-minna-collection]').selectedOptions[0].textContent;
      const source=freeResource(control.dataset.minnaPlayer);
      const volume=minnaVolumes.find(item=>item.id===panel.dataset.minnaAudio);
      const frame=reader(label,null,'Выберите урок и дорожку из записей 3A Corporation.',source,control);
      frame.insertAdjacentHTML('afterbegin',audioPanel(volume,true));
      const nested=frame.querySelector('[data-minna-audio]');
      nested.querySelector('[data-minna-collection]').value=control.dataset.minnaPlayer;configure(nested,true);
    }else if(control.dataset.minnaFile){
      reader(control.textContent,control.dataset.minnaFile,'PDF от 3A Corporation.',control.dataset.minnaFile,control);
    }else{
      const id=control.dataset.minnaBook;
      const [title]=minnaVolumes.flatMap(volume=>[...volume.books,...volume.supplements]).find(item=>String(item[1])===id);
      const volume=control.closest('article').querySelector('h2').textContent;
      try {await cache();}catch {}
      if(!control.isConnected||readerJob!==readerRequest)return;
      const path=media?.previews?.[id];
      reader(volume+' · '+title,path?publisher+path:null,path?accessNote:'У этого издания нет доступного встроенного фрагмента.',book(id),control);
    }
  });
  return {mount,stop};
}
