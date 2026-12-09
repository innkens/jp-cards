import {clean,tokenize,missingRuby} from '../core.mjs';
import * as tts from './tts.mjs';
import * as stt from './stt.mjs';

const ttsKey='jp-speech.tts.v1',sttKey='jp-speech.stt.v1';
const examples=[
  'おはようございます。きょうはいい天気です。公園へ行きます。\n\n友達とお弁当を食べます。',
  '毎朝、駅まで歩いています。雨の日はバスに乗ります。電車の中で本を読むのが好きです。',
  '最近、朝の時間を有効に使うために、少し早く起きるようにしています。はじめは大変でしたが、少しずつ慣れてきました。',
  '知らない町を歩くと、普段は気づかないような小さな発見があります。道に迷ったおかげで、静かな喫茶店を見つけました。'
];
const safeHistory=(value,max)=>Array.isArray(value)?value.filter(x=>typeof x?.text==='string'&&Number.isFinite(x.date)).slice(0,max):[];
const previous=tts.readLocal(ttsKey,{})??{},past=tts.readLocal(sttKey,{})??{};
const voiceState={text:typeof previous.text==='string'?previous.text:'',ruby:Boolean(previous.ruby),history:safeHistory(previous.history,20),cache:Array.isArray(previous.cache)?previous.cache.filter(x=>typeof x?.hash==='string'&&typeof x?.markup==='string').slice(0,20):[]};
const dictation={text:typeof past.text==='string'?past.text:'',history:safeHistory(past.history,10)};
const e=value=>String(value??'').replace(/[&<>"']/gu,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(label,id,extra='')=>'<button type="button" data-tool="'+id+'" '+extra+'>'+label+'</button>';
const format=value=>Number(value).toLocaleString('ru-RU',{minimumFractionDigits:1,maximumFractionDigits:1});
const rangeLabels={rate:'Скорость · японский',rateRu:'Скорость · русский',pitch:'Тон',volume:'Громкость',sentencePause:'Пауза между предложениями',paragraphPause:'Пауза между абзацами'};
const ranges={rate:[0.5,2,0.1,'×'],rateRu:[0.5,2,0.1,'×'],pitch:[0.5,2,0.1,''],volume:[0,1,0.1,''],sentencePause:[0,2,0.1,' с'],paragraphPause:[0,3,0.1,' с']};
const outputValue=(name,value)=>format(value)+ranges[name][3];
function slider(name){
  const [min,max,step]=ranges[name], value=tts.speechSettings[name];
  return '<label class="speed-control"><span class="row between"><span>'+rangeLabels[name]+'</span><output>'+outputValue(name,value)+'</output></span><input type="range" aria-label="'+rangeLabels[name]+'" data-speech-setting="'+name+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"></label>';
}
function voiceSelect(lang){
  const key=lang==='ja'?'voice':'voiceRu', language=lang==='ja'?'японский':'русский';
  return '<select aria-label="Голос · '+language+'" data-voice="'+lang+'" data-speech-setting="'+key+'">'+voiceOptions(lang)+'</select>';
}
function voiceOptions(lang){
  const key=lang==='ja'?'voice':'voiceRu';
  return '<option value="">Голос автоматически</option>'+tts.voices(lang).map(v=>'<option value="'+e(v.voiceURI)+'" '+(tts.speechSettings[key]===v.voiceURI?'selected':'')+'>'+e(v.name)+' · '+(v.localService?'локальный':'сетевой')+'</option>').join('');
}
tts.onVoices(()=>{
  for(const control of document.querySelectorAll('[data-voice]'))control.innerHTML=voiceOptions(control.dataset.voice);
  for(const warning of document.querySelectorAll('[data-voice-warning]'))warning.textContent=tts.voiceWarning();
});
export function pronunciation(){
  const mobile=globalThis.matchMedia?.('(max-width: 700px)').matches??false;
  return '<section class="panel speech-settings" aria-label="Настройки произношения">'
    +'<p class="muted" data-voice-warning>'+e(tts.voiceWarning())+'</p>'
    +'<details class="compact-disclosure" '+(mobile?'':'open')+'><summary>Скорость · японский <span data-rate-summary>'+outputValue('rate',tts.speechSettings.rate)+'</span></summary>'
    +'<div class="pronunciation compact-settings"><div>'+slider('rate')+voiceSelect('ja')+'</div><div>'+slider('rateRu')+voiceSelect('ru')+'</div></div></details>'
    +'<details class="full-speech"><summary>Все настройки</summary><div class="pronunciation">'+['pitch','volume','sentencePause','paragraphPause'].map(slider).join('')+'</div>'
    +[['highlight','Подсветка'],['scroll','Автопрокрутка']].map(([key,title])=>'<label class="check"><input type="checkbox" data-speech-setting="'+key+'" '+(tts.speechSettings[key]?'checked':'')+'> '+title+'</label>').join('')
    +'</details></section>';
}
function rubyHtml(markup){
  return tokenize(markup).map(({base,reading,bold})=>{
    const text=reading?'<ruby>'+e(base)+'<rt>'+e(reading)+'</rt></ruby>':e(base);
    return bold?'<strong>'+text+'</strong>':text;
  }).join('');
}
function history(items){
  if(!items.length)return '<p class="muted">История пока пуста.</p>';
  return '<ul class="speech-history">'+items.map((item,i)=>'<li class="row between"><div><strong>'+e(Array.from(item.text).slice(0,40).join(''))+'</strong><br><small>'+e(new Date(item.date).toLocaleString('ru-RU'))+'</small></div><div class="row">'+button('Загрузить','history-load','data-index="'+i+'"')+button('Удалить','history-delete','data-index="'+i+'"')+'</div></li>').join('')+'</ul>';
}
function count(text){
  const characters=Array.from(text).length;
  const words=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter('ja',{granularity:'word'}).segment(text)].filter(x=>x.isWordLike).length:text.trim().split(/\s+/u).filter(Boolean).length;
  return {characters,words};
}
function hash(text){
  return crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)).then(buffer=>Array.from(new Uint8Array(buffer),byte=>byte.toString(16).padStart(2,'0')).join(''));
}

export function setupTools({app,notify,go,getDecks,onCard,onScore,browseCard}){
  let view='', origin=null, markup='', markupText='', annotateJob=null, annotationMessage='', statisticsTimer, writeTimer;
  let playingText='', step=-1, boundary=null, playing='idle', itemList=[], exampleIndex=0;
  let mode=null,mic='idle',recordMessage='',errorCode='',timer=null,started=0,fragments=[],spoken='',interim='',target=null,result=null;
  function saveSoon(){
    clearTimeout(writeTimer);writeTimer=setTimeout(persist,200);
  }
  function persist(){
    clearTimeout(writeTimer);tts.writeLocal(ttsKey,voiceState);tts.writeLocal(sttKey,dictation);
  }
  function addHistory(list,text,max){
    if(!text.trim())return;
    const index=list.findIndex(x=>x.text===text);
    if(index>=0)list.splice(index,1);
    list.unshift({text,date:Date.now()});list.splice(max);
    persist();
  }
  function mount(next){
    view=next;
    if(view==='tts')renderTts();else if(view==='stt')renderStt();else if(view==='dictation')renderPractice();
  }
  function leave(){
    view='';origin=null;
    tts.stopSpeech();stt.stopRecognition({immediate:true});
    clearInterval(timer);clearTimeout(statisticsTimer);annotateJob?.abort();annotateJob=null;
    persist();mode=null;target=null;result=null;
  }
  function renderTts(){
    app.innerHTML='<h1>Текст в речь</h1><div class="tools-grid"><section class="panel">'
      +'<label class="field">Японский текст<textarea id="speech-draft" rows="9" lang="ja" placeholder="Вставьте японский текст: хирагана, катакана, кандзи">'+e(voiceState.text)+'</textarea></label>'
      +'<p class="muted" id="speech-stats"></p><div class="row">'+button('Вставить пример','example')+button('Очистить','tts-clear')+(navigator.clipboard?.readText?button('Вставить из буфера','paste'):'')+'</div>'
      +'<label class="check"><input type="checkbox" id="show-ruby" '+(voiceState.ruby?'checked':'')+'> Показать с фуриганой</label><div id="annotation-status" role="status"></div>'
      +'<div id="speak-preview" class="speech-preview jp" lang="ja"></div></section>'
      +'<aside>'+pronunciation()+'<section class="panel section"><div class="row between"><h2>История</h2>'+button('Очистить историю','history-clear')+'</div><div id="tool-history">'+history(voiceState.history)+'</div></section></aside></div>'
      +'<section class="panel tool-player"><div class="row">'+button('Воспроизвести','play','class="primary" id="tool-play"')+button('Стоп','stop','id="tool-stop"')+'<span role="status" id="play-status"></span></div><progress id="speech-progress" value="0" max="1" aria-label="Прогресс чтения"></progress>'
      +'<small>Скачивание аудио появится, когда будет подключён серверный синтез; встроенный голос браузера воспроизводится только в реальном времени.</small></section>';
    updateTts();
    if(voiceState.ruby)requestRuby();
  }
  function updateStats(){
    const stats=app.querySelector('#speech-stats');
    if(!stats)return;
    const {characters,words}=count(voiceState.text), parts=tts.sentences(voiceState.text);
    const seconds=Math.round(characters/6.5+parts.slice(0,-1).reduce((n,x)=>n+(x.paragraphEnd?tts.speechSettings.paragraphPause:tts.speechSettings.sentencePause),0));
    stats.textContent=characters+' / 5000 символов · '+words+' слов · около '+Math.floor(seconds/60)+' мин '+seconds%60+' с';
    if(characters>5000)stats.textContent+=' · Сократите текст перед воспроизведением.';
    const play=app.querySelector('#tool-play');
    if(play)play.disabled=playing==='idle'&&(!tts.speechAvailable()||characters>5000||!voiceState.text.trim());
  }
  function markedItems(){
    if(!voiceState.ruby||markupText!==voiceState.text)return [];
    const parts=tts.sentences(markup);
    return parts.length===itemList.length&&parts.every((part,i)=>clean(part.text)===itemList[i].text)?parts.map(part=>part.text):[];
  }
  function paintPreview(scrollToActive=false){
    const preview=app.querySelector('#speak-preview');
    if(!preview)return;
    const marked=markedItems();
    preview.innerHTML=itemList.map((item,i)=>{
      const current=i===step&&playing!=='idle', mark=current&&tts.speechSettings.highlight, source=marked[i];
      let text;
      if(source&&mark&&boundary){
        let offset=0;
        text=tokenize(source).map(token=>{
          const end=offset+token.base.length;
          const start=Math.max(0,boundary.index-offset), finish=Math.min(token.base.length,boundary.index+boundary.length-offset);
          const hit=start<finish&&boundary.index<end;
          offset=end;
          if(token.reading){
            const japanese='<ruby>'+e(token.base)+'<rt>'+e(token.reading)+'</rt></ruby>';
            return hit?'<u>'+japanese+'</u>':japanese;
          }
          return hit?e(token.base.slice(0,start))+'<u>'+e(token.base.slice(start,finish))+'</u>'+e(token.base.slice(finish)):e(token.base);
        }).join('');
      }else if(source)text=rubyHtml(source);
      else if(mark&&boundary){
        const {index,length}=boundary;
        text=e(item.text.slice(0,index))+'<u>'+e(item.text.slice(index,index+length))+'</u>'+e(item.text.slice(index+length));
      }else text=e(item.text);
      return '<button type="button" lang="ja" class="sentence '+(mark?'reading-now':'')+'" data-tool="sentence" data-index="'+i+'">'+text+'</button>'+(item.paragraphEnd?'<br>':' ');
    }).join('');
    if(scrollToActive&&tts.speechSettings.scroll&&step>=0){
      preview.querySelector('[data-index="'+step+'"]')?.scrollIntoView({block:'nearest',behavior:'instant'});
    }
  }
  function playbackUi(){
    const play=app.querySelector('#tool-play');
    if(!play)return;
    play.textContent={idle:'Воспроизвести',playing:'Пауза',paused:'Продолжить'}[playing];
    play.classList.toggle('speaking',playing==='playing');play.setAttribute('aria-pressed',String(playing==='playing'));
    app.querySelector('#tool-stop').disabled=playing==='idle';
    const progress=app.querySelector('#speech-progress');
    progress.max=Math.max(1,itemList.length);progress.value=step<0?0:step+1;
    app.querySelector('#play-status').textContent=step<0?'':'Предложение '+(step+1)+' из '+itemList.length+(playing==='paused'?' · пауза':'');
    updateStats();
  }
  function updateTts(){
    itemList=tts.sentences(playing==='idle'?voiceState.text:playingText);
    updateStats();paintPreview();playbackUi();
    const message=app.querySelector('#annotation-status');
    if(message){
      message.textContent=annotationMessage;
      if(annotationMessage&&!annotateJob&&voiceState.ruby)message.insertAdjacentHTML('beforeend',' '+button('Повторить','ruby-retry'));
    }
  }
  function setText(text,known){
    if(playing!=='idle')tts.stopSpeech();
    voiceState.text=text;
    annotateJob?.abort();annotateJob=null;annotationMessage='';
    if(known){markup=known;markupText=text;}else{markup='';markupText='';}
    const field=app.querySelector('#speech-draft');
    if(field)field.value=text;
    saveSoon();
    if(view==='tts'){updateTts();if(voiceState.ruby)requestRuby();}
  }
  async function requestRuby(){
    const text=voiceState.text;
    if(!voiceState.ruby||!text.trim()||Array.from(text).length>5000||markupText===text||annotateJob)return;
    const job=new AbortController();annotateJob=job;annotationMessage='Размечаем чтение…';updateTts();
    let model;
    try{
      const key=await hash(text);
      job.signal.throwIfAborted();
      const cached=voiceState.cache.find(item=>item.hash===key);
      if(cached){markup=cached.markup;markupText=text;annotationMessage='';return;}
      if(!globalThis.LanguageModel)throw Error('Модель недоступна.');
      const opts={expectedInputs:[{type:'text',languages:['en','ja']}],expectedOutputs:[{type:'text',languages:['ja']}]};
      if(await LanguageModel.availability(opts)==='unavailable')throw Error('Модель недоступна.');
      model=await LanguageModel.create({...opts,signal:job.signal});
      const textBody=await model.prompt('Annotate every kanji group with contextual hiragana using {漢字|かんじ}. Keep the original exactly including newlines, emoji, digits and Latin letters. Return JSON only. Text: '+JSON.stringify(text),{signal:job.signal,responseConstraint:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false}});
      const value=JSON.parse(textBody).text;
      job.signal.throwIfAborted();
      if(typeof value!=='string'||clean(value)!==text||missingRuby(value))throw Error('Некорректная разметка.');
      markup=value;markupText=text;annotationMessage='';
      voiceState.cache.unshift({hash:key,markup:value});voiceState.cache.splice(20);persist();
    }catch{
      if(!job.signal.aborted)annotationMessage='Фуригана недоступна. Исходный текст остаётся доступен для озвучки.';
    }finally{
      model?.destroy();
      if(annotateJob===job){annotateJob=null;if(view==='tts')updateTts();}
    }
  }
  function startTts(index=0,only=false){
    const text=voiceState.text;
    if(!text.trim()||Array.from(text).length>5000){notify('Введите до 5000 символов.');return;}
    stt.stopRecognition({immediate:true});
    playingText=text;step=-1;boundary=null;
    const items=tts.sentences(text);
    if(!items.length)return;
    tts.playQueue(items,{start:index,only,onState:state=>{playing=state;playbackUi();},onStep:(_item,pos)=>{
      step=pos;boundary=null;itemList=items;paintPreview(true);playbackUi();
    },onBoundary:(position,length)=>{
      const chunk=items[step]?.text??'';
      boundary={index:position,length:length||chunk.slice(position).match(/^[\p{L}\p{N}]+/u)?.[0].length||1};
      if(tts.speechSettings.highlight)paintPreview();
    },onFinish:()=>{playing='idle';step=-1;boundary=null;if(view==='tts')updateTts();}});
    if(playing!=='idle'){addHistory(voiceState.history,text,20);paintHistory();}
  }
  function transcribe(text,known=null,play=false,level=null){
    go('tts');
    if(level)voiceState.ruby=['N5','N4','N3'].includes(level);
    setText(text,known);renderTts();
    if(play)startTts();
  }
  function paintHistory(){
    const node=app.querySelector('#tool-history');
    if(node)node.innerHTML=history(view==='tts'?voiceState.history:dictation.history);
  }

  const micLabels={idle:'Готов',recording:'Слушаю',processing:'Обрабатываю'};
  function micPanel(){
    const warning=!globalThis.isSecureContext?'Для записи нужен HTTPS.':!stt.recognitionAvailable()?'Браузер не поддерживает распознавание речи. Откройте в Chrome или Edge, либо введите текст вручную.':'';
    return (warning?'<p class="panel muted">'+e(warning)+'</p>':'')+'<div class="row mic-row">'
      +button('Микрофон','microphone','class="primary mic-button" id="mic-button" aria-pressed="false" '+(warning?'disabled':''))
      +'<span id="mic-state" role="status">Готов</span><span id="mic-time">0:00</span><meter id="mic-level" min="0" max="1" value="0" aria-label="Громкость микрофона"></meter></div>'
      +'<p id="mic-message" role="status"></p><div id="mic-interim" lang="ja" aria-live="polite"></div>';
  }
  function renderStt(){
    app.innerHTML='<h1>Речь в текст</h1><div class="tools-grid"><section class="panel">'+micPanel()
      +'<label class="field">Расшифровка<textarea lang="ja" id="transcript" rows="9" placeholder="Продиктуйте японский текст или введите его вручную">'+e(dictation.text)+'</textarea></label>'
      +'<p id="transcript-stats" class="muted"></p><div class="row">'+button('Копировать','copy')+button('Очистить','stt-clear')+button('Отменить последнее','undo')+button('Вставить как карточку','make-card')+button('Озвучить','transcript-tts')+'</div>'
      +'<p class="muted section">Распознавание выполняет браузер. В Chrome звук может отправляться на серверы поставщика браузера — проверьте политику, если текст конфиденциальный.</p></section>'
      +'<section class="panel"><h2>История</h2><div id="tool-history">'+history(dictation.history)+'</div></section></div>';
    updateMic();transcriptStats();
  }
  function transcriptNode(){return app.querySelector('#transcript');}
  function transcriptStats(){
    const node=app.querySelector('#transcript-stats');
    if(!node)return;
    const {characters,words}=count(transcriptNode()?.value??'');
    node.textContent=words+' слов · '+characters+' символов';
  }
  function updateMic(){
    const status=app.querySelector('#mic-state'),control=app.querySelector('#mic-button');
    if(!status||!control)return;
    status.textContent=errorCode&&errorCode!=='no-speech'&&mic==='idle'?'Ошибка':micLabels[mic];
    control.textContent=mic==='recording'?'Стоп':mic==='processing'?'Обрабатываю':'Микрофон';
    control.disabled=mic==='processing'||!globalThis.isSecureContext||!stt.recognitionAvailable();
    control.setAttribute('aria-pressed',String(mic==='recording'));control.classList.toggle('speaking',mic==='recording');
    app.querySelector('#mic-interim').textContent=interim;
    const message=app.querySelector('#mic-message');
    message.textContent=recordMessage;
    if(['not-allowed','service-not-allowed'].includes(errorCode))message.insertAdjacentHTML('beforeend',' '+button('Как разрешить микрофон','mic-help'));
    if(mic!=='recording')clearInterval(timer);
  }
  function toggleMic(){
    if(mic==='recording'){stopMic();return;}
    if(mic==='processing')return;
    tts.stopSpeech();
    const recordingView=view;
    errorCode='';recordMessage='';interim='';spoken='';started=Date.now();
    const ok=stt.record({onState:value=>{mic=value;if(view===recordingView)updateMic();},
      onFinal:fragment=>{
        if(view!==recordingView)return;
        if(mode==='pronounce'){spoken+=fragment;return;}
        const field=transcriptNode();
        if(!field)return;
        const start=field.value.length, added=(start?'\n':'')+fragment.trim();
        if(!added.trim())return;
        field.value+=added;
        if(view==='stt'){fragments.push({start,added});dictation.text=field.value;saveSoon();}
        transcriptStats();
      },onInterim:text=>{interim=text;if(view===recordingView)updateMic();},
      onLevel:value=>{const meter=app.querySelector('#mic-level');if(view===recordingView&&meter)meter.value=value;},
      onError:(code,message)=>{errorCode=code;recordMessage=message;if(view===recordingView)updateMic();},
      onEnd:()=>{
        if(view!==recordingView)return;
        if(mode==='pronounce'){if(spoken.trim())checkPronunciation();return;}
        if(view==='stt'){addHistory(dictation.history,dictation.text,10);paintHistory();}
        transcriptNode()?.focus();
      }
    });
    if(ok){clearInterval(timer);timer=setInterval(()=>{
      const clock=app.querySelector('#mic-time'),seconds=Math.floor((Date.now()-started)/1000);
      if(clock)clock.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    },250);}
  }
  function stopMic(){stt.stopRecognition();}
  function checkPronunciation(){
    result=stt.compareSpeech(clean(target.word),target.reading,spoken.slice(0,500));
    onScore(target,result.score);
    renderPracticeBody();
  }
  function practice(card,kind,from){
    if(!card)return;
    leave();origin=from;view='dictation';mode=kind;target=card;recordMessage='';errorCode='';interim='';spoken='';result=null;
    renderPractice();
    if(kind==='pronounce')toggleMic();
  }
  function renderPractice(){
    const title=mode==='pronounce'?'Проверить произношение':'Диктант';
    app.innerHTML='<div class="study">'+button('Назад','practice-back')+'<div class="panel section"><h1>'+title+'</h1><div id="practice-body"></div></div></div>';
    renderPracticeBody();
  }
  function renderPracticeBody(){
    const body=app.querySelector('#practice-body');
    if(!body||!target)return;
    if(mode==='pronounce'){
      body.innerHTML='<p class="word" lang="ja">'+rubyHtml(target.word)+'</p>'+micPanel()+button('Прослушать эталон','reference')
        +(result?'<section class="answer"><div><h2>'+result.label+'</h2><p>Браузер услышал <span lang="ja">'+e(spoken)+'</span></p><p class="muted">'+(result.approximate?'Браузер распознал кандзи, сравнение приблизительное.':'Браузер слышит приблизительно.')+'</p>'+(!result.approximate?alignment(result):'')+'</div></section>':'');
    }else{
      const previous=transcriptNode()?.value??'';
      body.innerHTML='<div class="row">'+button('Повторить','reference')+button('Медленнее','slow-reference')+'</div>'+micPanel()
        +'<label class="field">Что вы услышали<textarea id="transcript" lang="ja" rows="4">'+e(previous)+'</textarea></label>'
        +'<div class="row">'+button('Проверить','dictation-check')+(result?button(result.show?'Скрыть текст':'Показать текст','dictation-reveal'):'')+'</div>'
        +(result?'<section class="answer"><div><h2>'+result.label+'</h2><p class="muted">Проверено примеров · '+result.attempts+'</p>'+alignment(result)+(result.show?'<p class="jp" lang="ja">'+rubyHtml(target.example)+'</p>':'')+'</div></section>':'');
    }
    updateMic();
  }
  function alignment(value){
    return '<p class="jp aligned" lang="ja" aria-label="Сравнение посимвольно">'+value.alignment.map(token=>'<span class="'+(token.match?'match':'mismatch')+'" title="'+e(token.expected&&token.heard?'Ожидалось '+token.expected:token.expected?'Пропущено':'Лишний знак')+'">'+e(token.heard||'□')+'</span>').join('')+'</p>';
  }
  async function click(event){
    const control=event.target.closest('[data-tool]');
    if(!control)return;
    const {tool,index}=control.dataset;
    const i=Number(index);
    switch(tool){
      case 'play':if(playing==='idle')startTts();else tts.toggleSpeech();break;
      case 'stop':tts.stopSpeech();break;
      case 'sentence':if(Array.from(voiceState.text).length<=5000)startTts(i,event.shiftKey);break;
      case 'example':setText(examples[exampleIndex++%examples.length]);break;
      case 'tts-clear':setText('');break;
      case 'ruby-retry':requestRuby();break;
      case 'paste':try{setText(await navigator.clipboard.readText());}catch{notify('Буфер недоступен. Используйте Ctrl+V.');}break;
      case 'history-load':if(view==='tts')setText(voiceState.history[i].text);else setTranscript(dictation.history[i].text);break;
      case 'history-delete':(view==='tts'?voiceState.history:dictation.history).splice(i,1);persist();paintHistory();break;
      case 'history-clear':voiceState.history.length=0;persist();paintHistory();break;
      case 'microphone':toggleMic();break;
      case 'mic-help':notify('Нажмите значок рядом с адресом сайта и выберите «Микрофон» → «Разрешить».');break;
      case 'copy':try{await navigator.clipboard.writeText(dictation.text);notify('Текст скопирован');}catch{transcriptNode()?.select();notify('Нажмите Ctrl+C, чтобы скопировать выделенный текст.');}break;
      case 'stt-clear':setTranscript('');break;
      case 'undo':{
        const last=fragments.pop();
        if(last&&dictation.text.slice(last.start,last.start+last.added.length)===last.added){
          const field=transcriptNode();field.value=dictation.text.slice(0,last.start)+dictation.text.slice(last.start+last.added.length);dictation.text=field.value;saveSoon();transcriptStats();
        }else notify('Нет фрагмента, который можно отменить.');
        break;
      }
      case 'transcript-tts':if(dictation.text.trim())transcribe(dictation.text,null,true);break;
      case 'make-card':chooseDeck();break;
      case 'practice-back':if(origin)browseCard(origin);else go('home');break;
      case 'reference':case 'slow-reference':
        stt.stopRecognition({immediate:true});tts.speak(clean(mode==='pronounce'?target.word:target.example),'ja-JP',{rateScale:tool==='slow-reference'?0.7:1},control);break;
      case 'dictation-check':{
        const heard=transcriptNode()?.value.trim();
        if(!heard){notify('Введите или продиктуйте услышанное.');break;}
        const expected=clean(target.example);
        const kana=tokenize(target.example).map(token=>token.reading||token.base).join('');
        result={...stt.compareSpeech(expected,kana,heard.slice(0,500)),attempts:(result?.attempts??0)+1,show:false};
        renderPracticeBody();break;
      }
      case 'dictation-reveal':result.show=!result.show;renderPracticeBody();break;
    }
  }
  function setTranscript(text){
    dictation.text=text;fragments=[];transcriptNode().value=text;transcriptStats();saveSoon();
  }
  function chooseDeck(){
    const field=transcriptNode();
    const selected=field.value.slice(field.selectionStart,field.selectionEnd).trim();
    const text=(selected||field.value.trim()).split(/\r?\n/u)[0]?.trim();
    if(!text){notify('Выделите строку или введите японский текст.');return;}
    onCard(text,getDecks());
  }
  app.addEventListener('click',click);
  app.addEventListener('input',event=>{
    const control=event.target;
    if(control.dataset.speechSetting){
      const name=control.dataset.speechSetting;
      const value=control.type==='checkbox'?control.checked:control.type==='range'?Number(control.value):control.value;
      tts.saveSpeech({[name]:value});
      if(ranges[name])control.closest('label').querySelector('output').value=outputValue(name,value);
      if(name==='rate')app.querySelectorAll('[data-rate-summary]').forEach(node=>{node.textContent=outputValue(name,value);});
      if(view==='tts'){updateStats();if(name==='highlight')paintPreview();}
      return;
    }
    if(control.id==='speech-draft'){
      voiceState.text=control.value;annotateJob?.abort();annotateJob=null;annotationMessage='';saveSoon();
      if(playing!=='idle')tts.stopSpeech();
      clearTimeout(statisticsTimer);statisticsTimer=setTimeout(()=>{updateTts();if(voiceState.ruby)requestRuby();},300);
    }
    if(control.id==='transcript'&&view==='stt'){dictation.text=control.value;fragments=[];saveSoon();transcriptStats();}
  });
  app.addEventListener('change',event=>{
    if(event.target.id!=='show-ruby')return;
    voiceState.ruby=event.target.checked;saveSoon();
    if(voiceState.ruby)requestRuby();else{annotateJob?.abort();annotateJob=null;annotationMessage='';updateTts();}
    updateTts();
  });
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.repeat||event.ctrlKey||event.altKey||event.metaKey||document.querySelector('dialog[open]'))return;
    if(view==='tts'&&event.key==='Escape'){tts.stopSpeech();return;}
    if(event.target.closest?.('input,textarea,select,button,[contenteditable]'))return;
    if(view==='tts'&&event.code==='Space'){event.preventDefault();if(playing==='idle')startTts();else tts.toggleSpeech();}
    if(view==='stt'&&event.code==='KeyM'){event.preventDefault();toggleMic();}
  });
  window.addEventListener('pagehide',()=>{persist();tts.stopSpeech();stt.stopRecognition({immediate:true});});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){persist();tts.stopSpeech();stt.stopRecognition({immediate:true});}
  });
  return {mount,leave,transcribe,practice};
}
