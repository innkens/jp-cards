import {gradeAnswers,groupLessons,hasJapanese,japaneseWords,alignReading,lessonMetadata,levels,limit,parseLessons,passage,topics} from './reading-model.mjs';
import {mountJapaneseKeyboard} from './keyboard.mjs';
import {playQueue,readLocal,sentences,speechSettings,stopSpeech,toggleSpeech,writeLocal} from './speech/tts.mjs';
import {claimPlayback,resetAudio,sharedAudio} from './speech/playback.mjs';
import {hasKanji,readings} from './speech/furigana.mjs';
import {record,stopRecognition} from './speech/stt.mjs';

const escape=value=>String(value).replace(/[&<>"']/gu,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(label,action,classes='')=>'<button type="button" class="'+classes+'" data-read-action="'+action+'">'+label+'</button>';
const stateKey='jp-reading.catalog.v1';
const ownKey='jp-reading.draft.v1';
const rubyKey='jp-reading.ruby.v1';
const previousLevels={A1:'N5',A2:'N4',B1:'N3',B2:'N2',C1:'N1'};
const option=(id,label,selected)=>'<option value="'+id+'"'+(id===selected?' selected':'')+'>'+label+'</option>';
const textAsset=(name,signal)=>fetch(new URL('./reading-data/'+name,import.meta.url),{signal}).then(response=>{
  if(!response.ok)throw Error();
  return response;
});

export function setupReading(app,{base,notify,open}){
  let lessons,active,saveMedia,setup,attempt,loadedClip,readingMode='idle',playMode='idle',fragment=0;
  let saved=readLocal(stateKey,{})??{};
  const level=previousLevels[saved.level]??saved.level;
  const filter={level:levels.includes(level)?level:'',topic:Object.hasOwn(topics,saved.topic)?saved.topic:'',group:saved.group==='topic'?'topic':'level'};
  const draft=readLocal(ownKey,'');
  let own=typeof draft==='string'?draft:'';
  let ruby=readLocal(rubyKey,false)===true,rubyRevision=0,rubyTimer;
  const originals=new WeakMap();
  const route=base+'/reading';
  const link=(target,label,style='')=>'<a class="'+style+'" href="'+route+(target?'/'+target:'')+'" data-read-link="'+target+'">'+label+'</a>';
  const rubyControl=()=>'<label class="check"><input type="checkbox" data-reading-ruby-switch '+(ruby?'checked':'')+'> Показать с фуриганой</label>'+
    '<p class="muted" role="status" data-reading-ruby-status></p>';
  const playbackControls=()=>'<div class="row">'+button('Слушать','listen','primary')+button('Пауза','pause')+button('С начала','repeat')+button('Стоп','stop')+
    button('Предыдущее предложение','previous')+button('Следующее предложение','next')+'</div>'+
    '<div data-reading-audio></div><p role="status" data-reading-playstatus></p><div class="row">'+button('Читать вслух','record')+'</div>'+
    '<p class="muted" data-reading-micstatus role="status"></p><div data-reading-alignment></div>';
  function leave(){
    const previous=active;active=null;previous?.abort();
    clearTimeout(rubyTimer);rubyRevision++;
    stopRecognition({discard:true,immediate:true});stopSpeech();
    setup=null;attempt=null;readingMode='idle';playMode='idle';loadedClip=null;fragment=0;
  }
  function lessonCards(){
    const results=app.querySelector('[data-reading-results]');
    if(!results)return;
    const groups=groupLessons(lessons,filter);
    results.innerHTML=groups.map(([key,items])=>'<section class="section"><h2>'+escape(filter.group==='topic'?topics[key]:key)+'</h2><div class="grid">'+items.map(lesson=>{
      const text=lesson.body.join(' ');
      const clip=Array.from(text).slice(0,78).join('');
      return '<article class="panel reading-card"><div class="row"><span class="badge">'+lesson.level+'</span><small>'+topics[lesson.topic]+'</small></div>'+
        '<h3 lang="ja">'+escape(lesson.title)+'</h3><p lang="ja">'+escape(clip)+(clip.length<text.length?'…':'')+'</p>'+
        '<p class="muted">'+lessonMetadata(lesson)+'</p>'+link(lesson.id,'Читать','reading-link')+'</article>';
    }).join('')+'</div></section>').join('')||'<p class="panel">По этому фильтру текстов нет.</p>';
  }
  function tabs(ownMode){
    return '<nav class="row reading-tabs" aria-label="Режим чтения">'+link('','Готовые тексты',ownMode?'reading-link':'reading-link selected')+
      link('own','Свой текст',ownMode?'reading-link selected':'reading-link')+'</nav>';
  }
  function catalog(){
    app.innerHTML='<h1>Чтение</h1>'+tabs(false)+'<div class="panel row reading-filters">'+
      '<label class="field">Группировать<select data-reading-filter="group">'+option('level','По уровню',filter.group)+option('topic','По теме',filter.group)+'</select></label>'+
      '<label class="field">Уровень<select data-reading-filter="level">'+option('','Все уровни',filter.level)+levels.map(level=>option(level,level,filter.level)).join('')+'</select></label>'+
      '<label class="field">Тема<select data-reading-filter="topic">'+option('','Все темы',filter.topic)+Object.entries(topics).map(([key,label])=>option(key,label,filter.topic)).join('')+
      '</select></label></div><div data-reading-results></div>';
    lessonCards();
  }
  function printPassage(text,element){
    const {items,paragraphs}=passage(text);
    element.innerHTML=paragraphs.map(({speaker,fragments})=>'<p lang="ja">'+(speaker?'<strong data-reading-ruby>'+escape(speaker)+'：</strong>':'')+
      fragments.map(item=>'<span data-reading-ruby data-reading-fragment="'+item.index+'">'+escape(item.text)+'</span>').join('')+'</p>').join('');
    return items;
  }
  function updateRuby(delay=0){
    clearTimeout(rubyTimer);
    const revision=++rubyRevision;
    const status=app.querySelector('[data-reading-ruby-status]');
    if(!active||!status)return;
    status.textContent='';
    const nodes=Array.from(app.querySelectorAll('[data-reading-ruby]'),node=>{
      if(!originals.has(node))originals.set(node,node.textContent);
      return [node,originals.get(node)];
    }).filter(([,text])=>hasKanji(text));
    if(!ruby){
      for(const [node,text] of nodes)node.textContent=text;
      return;
    }
    if(!nodes.length)return;
    const render=async()=>{
      status.textContent='Загружаем чтения…';
      try{
        const groups=await readings(nodes.map(([,text])=>text));
        if(revision!==rubyRevision||!status.isConnected)return;
        groups.forEach((tokens,i)=>{
          const node=nodes[i][0];
          node.innerHTML=tokens.map(({base,reading})=>reading?'<ruby>'+escape(base)+'<rt>'+escape(reading)+'</rt></ruby>':escape(base)).join('');
        });
        status.textContent=groups.some(tokens=>tokens.some(token=>!token.reading&&hasKanji(token.base)))?'Для некоторых кандзи чтение не найдено.':'';
      }catch{
        if(revision===rubyRevision)status.textContent='Не удалось загрузить чтения. Включите фуригану ещё раз.';
      }
    };
    if(delay)rubyTimer=setTimeout(render,delay);else void render();
  }
  function ownPreview(text){
    const element=app.querySelector('[data-reading-passage]');
    if(!text.trim()||Array.from(text).length>limit){element.replaceChildren();updateRuby();return [];}
    const items=printPassage(text.split(/\r?\n/u),element);
    updateRuby(180);
    return items;
  }
  function quiz(lesson){
    return '<form data-reading-quiz class="panel section"><h2>Вопросы на понимание</h2>'+lesson.questions.map((question,index)=>
      '<fieldset><legend lang="ja" data-reading-ruby">'+(index+1)+'. '+escape(question.prompt)+'</legend>'+question.answers.map((answer,i)=>
        '<label class="check" lang="ja"><input type="radio" name="q'+index+'" value="'+i+'"> <span data-reading-ruby>'+escape(answer)+'</span></label>').join('')+'</fieldset>'
    ).join('')+'<div class="row"><button type="submit" class="primary">Проверить</button><button type="reset">Новая попытка</button></div>'+
    '<div data-reading-grade role="status"></div></form>';
  }
  function lessonPage(lesson){
    app.innerHTML='<nav class="row reading-tabs">'+link('','К каталогу','reading-link')+'</nav><article class="panel reading-passage">'+
      '<div class="row"><span class="badge">'+lesson.level+'</span><span class="muted">'+topics[lesson.topic]+' · '+lessonMetadata(lesson)+'</span></div>'+
      '<h1 lang="ja" data-reading-ruby>'+escape(lesson.title)+'</h1>'+rubyControl()+playbackControls()+'<div data-reading-passage></div>'+
      '<small>'+escape(lesson.source)+'</small></article>'+quiz(lesson);
    const items=printPassage(lesson.body,app.querySelector('[data-reading-passage]'));
    setup={lesson,items,target:items.map(item=>item.text).join('。')};
    updateButtons();updateRuby();
  }
  function ownPage(){
    app.innerHTML='<h1>Чтение</h1>'+tabs(true)+'<section class="panel reading-passage"><label class="field">Японский текст'+
      '<textarea data-reading-input rows="6" lang="ja" placeholder="Введите или вставьте японский текст">'+escape(own)+'</textarea></label>'+
      '<p class="muted" data-reading-count role="status"></p><details><summary>Японская клавиатура</summary><div class="jp-keyboard" data-reading-keyboard></div></details>'+
      rubyControl()+playbackControls()+'<div data-reading-passage></div></section>';
    const field=app.querySelector('[data-reading-input]');
    const count=app.querySelector('[data-reading-count]');
    const refresh=()=>{
      const size=Array.from(field.value).length;
      count.textContent=size+' / '+limit+(size>limit?' · Сократите текст.':'');
      count.classList.toggle('error',size>limit);
    };
    const keyboard=mountJapaneseKeyboard(app.querySelector('[data-reading-keyboard]'),field,{notify,listen:()=>play()});
    field.addEventListener('input',()=>{
      own=field.value;writeLocal(ownKey,own);
      stopSpeech();stopRecognition({discard:true,immediate:true});attempt=null;
      playMode='idle';readingMode='idle';fragment=0;
      if(ruby)ownPreview(own);
      else app.querySelector('[data-reading-passage]').replaceChildren();
      app.querySelector('[data-reading-alignment]').replaceChildren();
      setStatus('mic','');setStatus('play','');
      refresh();updateButtons();
    },{signal:active.signal});
    setup={field,keyboard};
    refresh();updateButtons();if(ruby)ownPreview(own);
  }
  async function mount(id){
    leave();const controller=new AbortController();active=controller;
    if(id==='own'){ownPage();return;}
    app.innerHTML='<h1>Чтение</h1><p role="status">Загружаем материалы…</p>';
    try{
      lessons??=(await Promise.all(['basic.txt','advanced.txt'].map(async name=>parseLessons(await (await textAsset(name,controller.signal)).text())))).flat();
      if(active!==controller)return;
      if(!id){catalog();return;}
      const lesson=lessons.find(item=>item.id===id);
      if(lesson){lessonPage(lesson);return;}
      app.innerHTML='<h1>Текст не найден</h1>'+link('','К каталогу','reading-link');
    }catch{
      if(active===controller)app.innerHTML='<h1>Чтение</h1><p role="status">Не удалось загрузить материалы. Обновите страницу, чтобы повторить.</p>';
    }
  }
  function setStatus(kind,message){
    const element=app.querySelector('[data-reading-'+kind+'status]');
    if(element)element.textContent=message;
  }
  function mark(index){
    for(const node of app.querySelectorAll('[data-reading-fragment]')){
      const current=Number(node.dataset.readingFragment)===index;
      node.classList.toggle('reading-now',current);
      if(current)node.setAttribute('aria-current','true');else node.removeAttribute('aria-current');
    }
  }
  function updateButtons(){
    for(const action of ['pause','stop']){
      const control=app.querySelector('[data-read-action='+action+']');
      if(control)control.disabled=playMode==='idle';
    }
    const pause=app.querySelector('[data-read-action=pause]');
    if(pause)pause.textContent=playMode==='paused'?'Продолжить':'Пауза';
    const mic=app.querySelector('[data-read-action=record]');
    if(mic){
      mic.disabled=readingMode==='processing';
      mic.textContent=readingMode==='idle'?'Читать вслух':readingMode==='processing'?'Обрабатываем…':'Завершить чтение';
    }
  }
  function source(kind){
    if(!setup?.field)return setup;
    setup.keyboard.flush();
    const target=setup.field.value;
    if(!target.trim()||Array.from(target).length>limit||!hasJapanese(target)){
      setStatus(kind,!target.trim()?'Введите японский текст.':!hasJapanese(target)?'Нужен текст на японском.':'Допустимо до '+limit+' символов.');
      return null;
    }
    const items=ownPreview(target);
    return {target,items};
  }
  function queued(items,start=0){
    playQueue(items.map(item=>({...item,chunks:sentences(item.text).flatMap(part=>part.chunks)})),{start,onState:state=>{playMode=state;updateButtons();},onStep:(_item,index)=>{
      fragment=index;
      mark(index);setStatus('play','Фрагмент '+(index+1)+' из '+items.length);
    },onFinish:completed=>{
      playMode='idle';mark(-1);updateButtons();setStatus('play',completed?'Озвучка завершена.':'');
    }});
  }
  function mediaPlayback(asset,items,start){
    const audio=sharedAudio();
    const events=new AbortController();
    const stop=()=>{
      events.abort();release();resetAudio(audio);loadedClip=null;
      playMode='idle';mark(-1);setStatus('play','');updateButtons();
    };
    const release=claimPlayback(stop);
    loadedClip={audio,cues:asset.cues};
    audio.controls=true;audio.preload='auto';
    audio.setAttribute('aria-label','Запись японского текста');
    audio.src=new URL('./reading-data/'+asset.file,import.meta.url);
    audio.playbackRate=speechSettings.rate;audio.volume=speechSettings.volume;
    app.querySelector('[data-reading-audio]').append(audio);
    playMode='loading';setStatus('play','Загружаем запись…');updateButtons();
    const sync=()=>{
      const cue=asset.cues.findIndex(([start,end])=>audio.currentTime>=start&&audio.currentTime<end);
      if(cue>=0)fragment=cue;
      mark(cue);
    };
    audio.addEventListener('loadedmetadata',()=>{if(start)audio.currentTime=asset.cues[start][0];},{once:true,signal:events.signal});
    for(const event of ['timeupdate','seeking','seeked'])audio.addEventListener(event,sync,{signal:events.signal});
    audio.addEventListener('playing',()=>{playMode='playing';setStatus('play','Воспроизводится');updateButtons();sync();},{signal:events.signal});
    audio.addEventListener('pause',()=>{if(!audio.ended){playMode='paused';setStatus('play','На паузе');updateButtons();}},{signal:events.signal});
    audio.addEventListener('ended',()=>{playMode='paused';mark(-1);setStatus('play','Запись завершена.');updateButtons();},{signal:events.signal});
    const failed=()=>{
      if(events.signal.aborted)return;
      stop();queued(items,start);
    };
    audio.addEventListener('error',failed,{signal:events.signal});
    void audio.play().catch(error=>{if(error.name!=='AbortError')failed();});
  }
  function play(index=0){
    if(loadedClip){
      const {audio,cues}=loadedClip;
      audio.currentTime=cues[Math.min(cues.length-1,Math.max(0,index))][0];
      void audio.play().catch(()=>setStatus('play','Не удалось продолжить запись.'));return;
    }
    const material=source('play');
    if(!material)return;
    if(readingMode!=='idle')stopRecognition({discard:true,immediate:true});
    const start=Math.min(material.items.length-1,Math.max(0,index));
    if(!material.lesson){queued(material.items,start);return;}
    const request=new AbortController();
    const release=claimPlayback(()=>{request.abort();playMode='idle';setStatus('play','');updateButtons();});
    playMode='loading';setStatus('play','Загружаем запись…');updateButtons();
    void (async()=>{
      try{
        saveMedia??=await (await textAsset('audio.json',request.signal)).json();
      }catch{}
      if(request.signal.aborted)return;
      release();
      const asset=saveMedia?.[material.lesson.id];
      if(asset&&/^[a-z0-9-]+\.[a-f0-9]{12}\.wav$/u.test(asset.file)&&asset.text===material.items.map(i=>i.text).join('\n')
        &&asset.cues?.length===material.items.length){
        mediaPlayback(asset,material.items,start);return;
      }
      queued(material.items,start);
    })();
  }
  async function showAlignment(target,heard,job){
    const expected=japaneseWords(target),recognized=japaneseWords(heard);
    let keys;
    try{keys=await readings([...expected,...recognized]);}catch{}
    if(attempt!==job||!active)return;
    const kana=keys?.map(tokens=>tokens.map(token=>token.reading??token.base).join(''));
    const steps=alignReading(expected,recognized,kana?.slice(0,expected.length),kana?.slice(expected.length));
    const counts=Object.fromEntries(['match','missing','replace','added'].map(kind=>[kind,steps.filter(step=>step.kind===kind).length]));
    app.querySelector('[data-reading-alignment]').innerHTML='<h2>Сверка распознавания с текстом</h2>'+
      '<p>Совпадения: '+counts.match+' · пропуски: '+counts.missing+' · замены: '+counts.replace+' · добавления: '+counts.added+'</p>'+
      '<p class="muted">Сверка показывает различия в распознанном тексте. Распознавание может ошибаться.</p>'+
      '<p lang="ja" class="reading-alignment">'+steps.map(step=>'<span class="reading-'+step.kind+'">'+
        (step.kind==='match'?escape(step.expected):step.kind==='missing'?'Пропуск: '+escape(step.expected):step.kind==='added'?'Лишнее: '+escape(step.heard):
          escape(step.expected)+' → '+escape(step.heard))+'</span>').join(' ')+'</p>';
  }
  function speak(){
    if(readingMode!=='idle'){stopRecognition();return;}
    const material=source('mic');
    if(!material)return;
    stopSpeech();app.querySelector('[data-reading-alignment]').replaceChildren();
    let final='',interim='',failed=false;
    const job={};attempt=job;
    record({preferLocal:true,onState:state=>{
      if(attempt!==job)return;
      readingMode=state;updateButtons();
      if(state!=='idle')setStatus('mic',({preparing:'Подготавливаем распознавание…',recording:'Слушаю. Читайте текст по-японски.',processing:'Обрабатываем…'})[state]);
    },onFinal:text=>{final+=' '+text;interim='';},onInterim:text=>{if(text)interim=text;},
    onError:(_code,message)=>{if(attempt===job){failed=true;setStatus('mic',message);}},
    onEnd:()=>{
      if(attempt!==job)return;
      const heard=Array.from((final||interim).trim()).slice(0,2000).join('');
      if(!heard){if(!failed)setStatus('mic','Речь не распознана. Попробуйте прочитать текст ещё раз.');return;}
      setStatus('mic','Речь распознана.');
      void showAlignment(material.target,heard,job);
    }});
  }
  app.addEventListener('click',event=>{
    if(!active)return;
    const to=event.target.closest('[data-read-link]');
    if(to&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){event.preventDefault();open(to.dataset.readLink);return;}
    const action=event.target.closest('[data-read-action]')?.dataset.readAction;
    if(!action)return;
    if(action==='record')speak();
    if(action==='stop')stopSpeech();
    if(action==='listen'||action==='repeat')play();
    if(action==='previous'||action==='next')play(fragment+(action==='next'?1:-1));
    if(action==='pause'){
      if(playMode==='loading'){stopSpeech();return;}
      if(loadedClip){
        if(loadedClip.audio.paused)void loadedClip.audio.play().catch(()=>setStatus('play','Не удалось продолжить запись.'));
        else loadedClip.audio.pause();
      }else toggleSpeech();
    }
  });
  app.addEventListener('change',event=>{
    if(!active)return;
    if(event.target.matches('[data-reading-ruby-switch]')){
      ruby=event.target.checked;writeLocal(rubyKey,ruby);
      if(ruby&&setup?.field)ownPreview(setup.field.value);else updateRuby();
      return;
    }
    const key=event.target.dataset.readingFilter;
    if(!key)return;
    filter[key]=event.target.value;writeLocal(stateKey,filter);lessonCards();
  });
  app.addEventListener('submit',event=>{
    if(!event.target.matches('[data-reading-quiz]')||!setup?.lesson)return;
    event.preventDefault();
    const form=event.target,data=new FormData(form),questions=setup.lesson.questions;
    const results=gradeAnswers(questions,questions.map((_,i)=>data.has('q'+i)?Number(data.get('q'+i)):-1));
    form.querySelector('[data-reading-grade]').innerHTML='<h3>Результат: '+results.filter(item=>item.correct).length+' из '+questions.length+'</h3><ol>'+
      results.map(result=>'<li><strong>'+escape(result.prompt)+'</strong><p>Ваш ответ: '+escape(result.answers[result.chosen]??'без ответа')+
      '<br>Правильный ответ: <strong lang="ja" data-reading-ruby>'+escape(result.answers[result.answer])+'</strong><br>В тексте: <span lang="ja" data-reading-ruby>'+escape(result.evidence)+'</span></p></li>').join('')+'</ol>';
    updateRuby();
  });
  app.addEventListener('reset',event=>{
    if(event.target.matches('[data-reading-quiz]'))event.target.querySelector('[data-reading-grade]').replaceChildren();
  });
  return {mount,leave};
}
