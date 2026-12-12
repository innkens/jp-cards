import {clean,tokenize} from '../core.mjs';
import * as tts from './tts.mjs';
import {withDeadline} from '../deadline.mjs';
import * as stt from './stt.mjs';
import {mountJapaneseKeyboard} from '../keyboard.mjs';
import {pronunciationGuide} from './pronunciation-guide.mjs';
import {listeningNotes} from './listening-notes.mjs';
import {meanings as kanjiMeanings} from '../kanji-meanings.mjs';
import {hasKanji,readings} from './furigana.mjs';

const ttsKey='jp-speech.tts.v1',sttKey='jp-speech.stt.v1';
const safeHistory=(value,max)=>Array.isArray(value)?value.filter(x=>typeof x?.text==='string'&&Number.isFinite(x.date)).slice(0,max):[];
const previous=tts.readLocal(ttsKey,{})??{},past=tts.readLocal(sttKey,{})??{};
const voiceState={text:typeof previous.text==='string'?previous.text:'',ruby:false,loop:Boolean(previous.loop),pauseAfter:Boolean(previous.pauseAfter),
  showTranslation:false,translationText:typeof previous.translationText==='string'&&!previous.manualTranslation?previous.translationText:'',
  manualText:typeof previous.manualText==='string'?previous.manualText:previous.manualTranslation&&typeof previous.translationText==='string'?previous.translationText:'',
  history:safeHistory(previous.history,20)};
const dictation={text:typeof past.text==='string'?past.text:'',history:safeHistory(past.history,10),ruby:false,
  showTranslation:false,manualText:typeof past.manualText==='string'?past.manualText:''};
const e=value=>String(value??'').replace(/[&<>"']/gu,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(label,id,extra='')=>'<button type="button" data-tool="'+id+'" '+extra+'>'+label+'</button>';
const format=value=>Number(value).toLocaleString('ru-RU',{minimumFractionDigits:1,maximumFractionDigits:1});
const rangeLabels={rate:'Скорость · японский',rateRu:'Скорость · русский',pitch:'Тон',volume:'Громкость',sentencePause:'Пауза между предложениями/строками',paragraphPause:'Пауза между абзацами'};
const ranges={rate:[tts.japaneseRateMinimum,2,0.1,'×'],rateRu:[0.5,2,0.1,'×'],pitch:[0.5,2,0.1,''],volume:[0,1,0.1,''],sentencePause:[0,2,0.1,' с'],paragraphPause:[0,3,0.1,' с']};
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
export function pronunciation({showHighlight=true}={}){
  const mobile=globalThis.matchMedia?.('(max-width: 700px)').matches??false;
  return '<section class="panel speech-settings" aria-label="Настройки произношения">'
    +'<p class="muted" data-voice-warning>'+e(tts.voiceWarning())+'</p>'
    +'<details class="compact-disclosure" '+(mobile?'':'open')+'><summary>Скорость · японский <span data-rate-summary>'+outputValue('rate',tts.speechSettings.rate)+'</span></summary>'
    +'<div class="pronunciation compact-settings"><div>'+slider('rate')+voiceSelect('ja')+'</div><div>'+slider('rateRu')+voiceSelect('ru')+'</div></div></details>'
    +'<details class="full-speech"><summary>Все настройки</summary><div class="pronunciation">'+['pitch','volume','sentencePause','paragraphPause'].map(slider).join('')+'</div>'
    +(showHighlight?[['highlight','Подсветка']].map(([key,title])=>'<label class="check"><input type="checkbox" data-speech-setting="'+key+'" '+(tts.speechSettings[key]?'checked':'')+'> '+title+'</label>').join(''):'')
    +'</details></section>';
}
function rubyHtml(markup){
  return rubyTokens(tokenize(markup));
}
function rubyTokens(tokens){
  return tokens.map(({base,reading,bold})=>{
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

export function setupTools({app,notify,go,onScore,browseCard}){
  let view='', origin=null, markup=[], markupText='', annotateJob=null, annotationMessage='', statisticsTimer, writeTimer;
  let transcriptRevision=0, transcriptTimer, transcriptManualOpen=false;
  let playingText='', step=-1, boundary=null, playing='idle', itemList=[];
  let inlineKeyboard;
  let selectedStep=0, translating=null, translationTimer, translationMessage='', presentedShare='', returnFocus=null;
  let mode=null,mic='idle',recordMessage='',errorCode='',timer=null,started=0,fragments=[],spoken='',interim='',target=null,result=null;
  function saveSoon(){
    clearTimeout(writeTimer);writeTimer=setTimeout(persist,200);
  }
  function persist(){
    clearTimeout(writeTimer);
    const {ruby:voiceRuby,showTranslation:voiceTranslation,...savedVoice}=voiceState;
    const {ruby:dictationRuby,showTranslation:dictationTranslation,...savedDictation}=dictation;
    tts.writeLocal(ttsKey,savedVoice);tts.writeLocal(sttKey,savedDictation);
  }
  function addHistory(list,text,max){
    if(!text.trim())return;
    const index=list.findIndex(x=>x.text===text);
    if(index>=0)list.splice(index,1);
    list.unshift({text,date:Date.now()});list.splice(max);
    persist();
  }
  function mount(next){
    if(next==='tts'&&view!=='tts'){voiceState.ruby=false;voiceState.showTranslation=false;}
    if(next==='stt'&&view!=='stt'){dictation.ruby=false;dictation.showTranslation=false;transcriptManualOpen=false;}
    view=next;
    if(view==='tts'&&globalThis.location){
      const shared=new URLSearchParams(location.hash.slice(1)).get('text');
      if(shared&&shared!==presentedShare&&Array.from(shared).length<=5000){
        cancelTranslation();presentedShare=shared;voiceState.text=shared;voiceState.translationText='';voiceState.manualText='';selectedStep=0;saveSoon();
      }
    }
    if(view==='tts')renderTts();else if(view==='stt')renderStt();else if(view==='dictation')renderPractice();
  }
  function leave(){
    inlineKeyboard?.flush();inlineKeyboard=null;
    view='';origin=null;
    tts.stopSpeech();stt.stopRecognition({immediate:true});
    clearInterval(timer);clearTimeout(statisticsTimer);clearTimeout(transcriptTimer);transcriptRevision++;annotateJob?.abort();annotateJob=null;annotationMessage='';
    cancelTranslation();app.classList.remove('speech-fullscreen');returnFocus=null;
    persist();mode=null;target=null;result=null;
  }
  function renderTts(){
    app.innerHTML='<h1>Текст в речь</h1><p class="muted">Введите или вставьте японский текст в поле ниже, затем нажмите «Озвучить», чтобы его прослушать.</p><div class="tools-grid tts-layout"><section class="panel tts-editor">'
      +'<div class="tts-entry"><label class="field">Японский текст<textarea id="speech-draft" rows="7" lang="ja" placeholder="Вставьте японский текст: хирагана, катакана, кандзи">'+e(voiceState.text)+'</textarea></label></div>'
      +'<div class="row speech-display-options tts-entry"><label class="check"><input type="checkbox" id="show-translation" '+(voiceState.showTranslation?'checked':'')+'> Показать перевод на русский</label>'
      +'<label class="check"><input type="checkbox" id="show-ruby" '+(voiceState.ruby?'checked':'')+'> Показать с фуриганой</label></div><div id="annotation-status" role="status"></div>'
      +'<div id="speak-preview" class="speech-preview jp" lang="ja" aria-label="Предпросмотр японского текста"></div>'
      +'<div class="tts-entry">'
      +'<p class="muted" id="speech-stats"></p><div class="row">'+button('Очистить','tts-clear')+(navigator.clipboard?.readText?button('Вставить из буфера','paste'):'')+'</div>'
      +'<details class="section"><summary>Японская клавиатура</summary><div class="jp-keyboard" data-jp-keyboard></div></details>'
      +'<div id="translation-controls" '+(voiceState.showTranslation?'':'hidden')+'><div class="muted" id="translation-status" role="status"></div><details><summary>Ввести перевод вручную</summary><label class="field">Русский перевод, по одному предложению на строку<textarea id="manual-translation" lang="ru" rows="3">'+e(voiceState.manualText)+'</textarea></label></details></div></div>'
      +'<section class="tool-player tts-player" aria-label="Плеер"><div class="row">'+button('Озвучить','play','class="primary" id="tool-play"')+button('Стоп','stop','id="tool-stop"')
      +button('Предыдущее','previous-sentence')+button('Повторить','repeat-sentence')+button('Следующее','next-sentence')
      +button('На весь экран','fullscreen','id="tts-fullscreen" aria-pressed="false"')+button('Поделиться','share-text')+'<span role="status" id="play-status"></span></div>'
      +'<progress id="speech-progress" value="0" max="1" aria-label="Прогресс чтения"></progress>'
      +'<input id="speech-share" type="url" aria-label="Ссылка на японский текст" readonly hidden>'
      +'<div class="row tts-modes"><label class="check"><input type="checkbox" data-tts-option="loop" '+(voiceState.loop?'checked':'')+'> Повторять весь текст</label>'
      +'<label class="check"><input type="checkbox" data-tts-option="pauseAfter" '+(voiceState.pauseAfter?'checked':'')+'> Останавливаться после каждого предложения</label></div>'
      +'<details class="tts-shortcuts"><summary>Сочетания клавиш</summary><p class="muted">Пробел или Ctrl+Enter — пуск и пауза. S или Esc — стоп. Стрелки ← → — соседнее предложение. R — повтор. F — полноэкранное чтение. + и − — скорость.</p></details></section></section>'
      +'<aside class="tts-options"><section class="panel"><h2>Темп чтения</h2><div class="tts-ranges">'+slider('rate')+slider('sentencePause')+slider('paragraphPause')+'</div>'
      +'<details class="full-speech"><summary>Дополнительные настройки</summary><div class="pronunciation">'+slider('pitch')+slider('volume')+'</div>'
      +[['highlight','Подсветка']].map(([key,title])=>'<label class="check"><input type="checkbox" data-speech-setting="'+key+'" '+(tts.speechSettings[key]?'checked':'')+'> '+title+'</label>').join('')
      +'</details><small>Для японского можно использовать голос устройства или серверную озвучку Chirp 3: HD, если она настроена. Готовые записи воспроизводятся отдельно. Если звука нет, проверьте, что на устройстве доступен японский голос.</small></section>'
      +'<section class="panel section"><div class="row between"><h2>История</h2>'+button('Очистить историю','history-clear')+'</div><div id="tool-history">'+history(voiceState.history)+'</div></section></aside></div>'+pronunciationGuide()+listeningNotes();
    inlineKeyboard=mountJapaneseKeyboard(app.querySelector('[data-jp-keyboard]'),app.querySelector('#speech-draft'),{
      notify,listen:()=>startTts(0)
    });
    paintTranslationStatus();
    updateTts();
    if(voiceState.ruby)requestRuby();
    scheduleTranslation();
  }
  function paintTranslationStatus(){
    const status=app.querySelector('#translation-status');
    if(!status)return;
    status.textContent=translationMessage;
  }
  function cancelTranslation(){
    clearTimeout(translationTimer);
    translating?.abort();translating=null;translationMessage='';
  }
  function usableTranslation(lines,parts){
    return Array.isArray(lines)&&lines.length===parts.length&&lines.every((line,index)=>
      typeof line==='string'&&/\p{Script=Cyrillic}/u.test(line)&&line.normalize('NFKC').trim()!==parts[index].text.normalize('NFKC').trim());
  }
  function scheduleTranslation(delay=0){
    clearTimeout(translationTimer);
    if(view!=='tts'||!voiceState.showTranslation||!voiceState.text.trim()||voiceState.manualText.trim())return;
    const sign=voiceState.text.trim();
    if(/^\p{Script=Han}$/u.test(sign)){
      const meaning=Object.hasOwn(kanjiMeanings,sign)?kanjiMeanings[sign]:'';
      if(voiceState.translationText!==meaning)setTranslation(meaning);
      translationMessage=meaning?'Значение из справочника.':'Русское значение этого знака пока не добавлено. Можно ввести его вручную.';
      paintTranslationStatus();paintPreview();return;
    }
    if(usableTranslation(voiceState.translationText.split(/\r?\n/u),tts.sentences(voiceState.text)))return;
    if(voiceState.translationText){setTranslation('');paintPreview();}
    if(Array.from(voiceState.text).length>5000){
      translationMessage='Автоматический перевод доступен для текста до 5000 символов.';
      paintTranslationStatus();return;
    }
    if(delay)translationTimer=setTimeout(translateText,delay);
    else void translateText();
  }
  function setTranslation(value){
    voiceState.translationText=value;
    saveSoon();
  }
  async function translateText(){
    const transcript=view==='stt';
    const source=transcript?dictation.text:voiceState.text;
    const parts=tts.sentences(source);
    const status=transcript?app.querySelector('#transcript-translation-status'):null;
    if(!parts.length||translating)return;
    const job=new AbortController();
    translating=job;translationMessage='Подготавливаем перевод…';paintTranslationStatus();
    if(status)status.textContent=translationMessage;
    const options={sourceLanguage:'ja',targetLanguage:'ru'};
    let translator;
    try{
      let lines;
      try{
        lines=await withDeadline(6500,job.signal,async signal=>{
          if(!globalThis.Translator||await globalThis.Translator.availability(options)!=='available')throw Error();
          signal.throwIfAborted();
          const instance=await globalThis.Translator.create({...options,signal});
          if(signal.aborted){instance.destroy();signal.throwIfAborted();}
          translator=instance;
          const output=[];
          for(const part of parts)output.push(await translator.translate(part.text,{signal}));
          if(!usableTranslation(output,parts))throw Error('No Russian translation');
          return output;
        });
      }catch{
        job.signal.throwIfAborted();
        lines=await withDeadline(18000,job.signal,async signal=>{
          const response=await fetch('/api/learning/translation',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({lines:parts.map(part=>part.text)}),signal});
          if(!response.ok)throw Error();
          return response.json();
        });
      }
      job.signal.throwIfAborted();
      if(!usableTranslation(lines,parts))throw Error('No Russian translation');
      const translated=lines.map(line=>line.replace(/\s+/gu,' ').trim()).join('\n');
      translationMessage='Перевод готов.';
      if(transcript){
        app.querySelector('#transcript-translation').textContent=translated;
        status.textContent=translationMessage;
      }else{setTranslation(translated);paintPreview();}
    }catch{
      if(!job.signal.aborted){
        translationMessage='Автоматический перевод недоступен. Можно ввести перевод вручную.';
        if(status)status.textContent=translationMessage;
        if(!transcript)app.querySelector('#translation-controls details').open=true;
      }
    }finally{
      translator?.destroy();
      if(translating===job){translating=null;paintTranslationStatus();}
    }
  }
  function showTranslation(show){
    voiceState.showTranslation=show;
    app.querySelector('#translation-controls').hidden=!show;
    if(show)scheduleTranslation();
    else cancelTranslation();
    saveSoon();paintPreview();
  }
  function toggleFullscreen(){
    const active=app.classList.toggle('speech-fullscreen');
    const control=app.querySelector('#tts-fullscreen');
    control.textContent=active?'Выйти из полноэкранного режима':'На весь экран';
    control.setAttribute('aria-pressed',String(active));
    if(active){returnFocus=document.activeElement;control.focus({preventScroll:true});paintPreview();}
    else{(returnFocus??control).focus({preventScroll:true});returnFocus=null;}
  }
  function moveSentence(offset,only=false){
    const length=tts.sentences(voiceState.text).length;
    if(length)startTts(Math.max(0,Math.min(length-1,selectedStep+offset)),only);
  }
  function togglePlayback(){
    if(playing==='idle')startTts();
    else tts.toggleSpeech();
  }
  function changeRate(delta){
    const rate=app.querySelector('[data-speech-setting="rate"]');
    rate.value=String(Number(rate.value)+delta);
    rate.dispatchEvent(new Event('input',{bubbles:true}));
  }
  async function shareText(){
    const shared=new URL(location.href);
    shared.hash=new URLSearchParams({text:voiceState.text}).toString();
    try{
      await navigator.clipboard.writeText(shared.href);
      notify('Ссылка с текстом скопирована.');
    }catch{
      const field=app.querySelector('#speech-share');
      if(!field)return;
      field.hidden=false;field.value=shared.href;field.focus();field.select();
      notify('Нажмите Ctrl+C, чтобы скопировать ссылку.');
    }
  }
  function updateStats(){
    const stats=app.querySelector('#speech-stats');
    if(!stats)return;
    const {characters,words}=count(voiceState.text), parts=tts.sentences(voiceState.text);
    const seconds=Math.round(characters/(6.5*tts.speechSettings.rate)+parts.slice(0,-1).reduce((n,x)=>n+(x.paragraphEnd?tts.speechSettings.paragraphPause:tts.speechSettings.sentencePause),0));
    stats.textContent=characters+' / 5000 символов · '+words+' слов · около '+Math.floor(seconds/60)+' мин '+seconds%60+' с';
    if(characters>5000)stats.textContent+=' · Сократите текст перед воспроизведением.';
    const play=app.querySelector('#tool-play');
    if(play)play.disabled=playing==='idle'&&(!tts.speechAvailable()||characters>5000||!voiceState.text.trim());
    for(const key of ['fullscreen','share-text','previous-sentence','next-sentence','repeat-sentence']){
      const control=app.querySelector('[data-tool="'+key+'"]');
      if(control)control.disabled=!parts.length||(characters>5000&&key!=='fullscreen');
    }
  }
  function markedItems(){
    if(!voiceState.ruby||markupText!==voiceState.text)return [];
    return markup.length===itemList.length&&markup.every((part,i)=>part.map(token=>token.base).join('')===itemList[i].text)?markup:[];
  }
  function paintPreview(){
    const preview=app.querySelector('#speak-preview');
    if(!preview)return;
    const marked=markedItems();
    preview.toggleAttribute('data-furigana',marked.some(tokens=>tokens.some(token=>token.reading)));
    const automatic=voiceState.translationText.split(/\r?\n/u);
    const translations=voiceState.manualText.trim()?voiceState.manualText.split(/\r?\n/u):usableTranslation(automatic,itemList)?automatic:[];
    preview.innerHTML=itemList.map((item,i)=>{
      const current=i===step&&playing!=='idle', mark=current&&tts.speechSettings.highlight, source=marked[i];
      let text;
      if(source&&mark&&boundary){
        let offset=0;
        text=source.map(token=>{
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
      }else if(source)text=rubyTokens(source);
      else if(mark&&boundary){
        const {index,length}=boundary;
        text=e(item.text.slice(0,index))+'<u>'+e(item.text.slice(index,index+length))+'</u>'+e(item.text.slice(index+length));
      }else text=e(item.text);
      const line='<button type="button" lang="ja" class="sentence '+(mark?'reading-now':'')+'" '+(mark?'aria-current="true" ':'')+'data-tool="sentence" data-index="'+i+'">'+text+'</button>';
      if(voiceState.showTranslation)return '<div class="tts-bilingual-line'+(item.paragraphEnd?' tts-paragraph-end':'')+'">'+line+(translations[i]?'<div lang="ru" class="tts-translation">'+e(translations[i])+'</div>':'')+'</div>';
      return line+(item.paragraphEnd?'<br>':' ');
    }).join('');
  }
  function playbackUi(){
    const play=app.querySelector('#tool-play');
    if(!play)return;
    play.textContent={idle:'Озвучить',playing:'Пауза',paused:'Продолжить'}[playing];
    play.classList.toggle('speaking',playing==='playing');play.setAttribute('aria-pressed',String(playing==='playing'));
    app.querySelector('#tool-stop').disabled=playing==='idle';
    const progress=app.querySelector('#speech-progress');
    progress.max=Math.max(1,itemList.length);progress.value=step<0?0:step+1;
    app.querySelector('#play-status').textContent=step<0?'':'Предложение '+(step+1)+' из '+itemList.length+(playing==='paused'?' · пауза':'');
    updateStats();
  }
  function updateTts(){
    itemList=tts.sentences(playing==='idle'?voiceState.text:playingText);
    paintPreview();playbackUi();paintTranslationStatus();
    const message=app.querySelector('#annotation-status');
    if(message){
      const kanaOnly=voiceState.ruby&&/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(voiceState.text)&&!hasKanji(voiceState.text);
      message.textContent=kanaOnly?'Текст написан каной (хираганой или катаканой). Фуригана показывает чтение кандзи.':annotationMessage;
      if(annotationMessage==='Не удалось загрузить словарь фуриганы.'&&!annotateJob&&voiceState.ruby)message.insertAdjacentHTML('beforeend',' '+button('Повторить','ruby-retry'));
    }
  }
  function setText(text,known,translation='',editing=false){
    clearTimeout(statisticsTimer);
    if(playing!=='idle')tts.stopSpeech();
    cancelTranslation();selectedStep=0;
    setTranslation(translation);
    if(!editing){
      voiceState.manualText='';
      const manual=app.querySelector('#manual-translation');
      if(manual)manual.value='';
    }
    const share=app.querySelector('#speech-share');
    if(share)share.hidden=true;
    voiceState.text=text;
    annotateJob?.abort();annotateJob=null;annotationMessage='';
    markup=known?tts.sentences(known).map(item=>tokenize(item.text)):[];
    markupText=known?text:'';
    const field=app.querySelector('#speech-draft');
    if(field&&field.value!==text){field.value=text;inlineKeyboard?.reset();}
    saveSoon();
    if(view==='tts'){
      updateTts();
      scheduleTranslation(editing?400:0);
      if(voiceState.ruby){
        if(editing)statisticsTimer=setTimeout(requestRuby,300);
        else requestRuby();
      }
    }
  }
  async function requestRuby(){
    const text=voiceState.text;
    if(!voiceState.ruby||!hasKanji(text)||Array.from(text).length>5000||markupText===text||annotateJob)return;
    const job=new AbortController();annotateJob=job;annotationMessage='Размечаем чтение…';updateTts();
    try{
      const value=await readings(tts.sentences(text).map(item=>item.text));
      job.signal.throwIfAborted();
      markup=value;markupText=text;annotationMessage=value.flat().some(token=>token.reading)?'':'Чтение для этого текста не найдено в словаре.';
    }catch{
      if(!job.signal.aborted)annotationMessage='Не удалось загрузить словарь фуриганы.';
    }finally{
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
    tts.playQueue(items,{start:index,only,loop:()=>voiceState.loop,pauseBetween:()=>voiceState.pauseAfter,onState:state=>{playing=state;playbackUi();},onStep:(_item,pos)=>{
      step=pos;selectedStep=pos;boundary=null;itemList=items;paintPreview();playbackUi();
    },onBoundary:(position,length)=>{
      const chunk=items[step]?.text??'';
      boundary={index:position,length:length||chunk.slice(position).match(/^[\p{L}\p{N}]+/u)?.[0].length||1};
      if(tts.speechSettings.highlight)paintPreview();
    },onFinish:()=>{playing='idle';step=-1;boundary=null;if(view==='tts')updateTts();}});
    if(playing!=='idle'){addHistory(voiceState.history,text,20);paintHistory();}
  }
  function transcribe(text,known=null,play=false,translation=''){
    go('tts');
    setText(text,known,translation);renderTts();
    if(play)startTts();
  }
  function paintHistory(){
    const node=app.querySelector('#tool-history');
    if(node)node.innerHTML=history(view==='tts'?voiceState.history:dictation.history);
  }

  const micLabels={idle:'Готов',preparing:'Подготавливаю японское распознавание',recording:'Слушаю',processing:'Обрабатываю'};
  function micPanel(){
    const warning=!globalThis.isSecureContext?'Для записи нужен HTTPS.':!stt.recognitionAvailable()?'Браузер не поддерживает распознавание речи. Откройте сайт в Chrome или Edge.':'';
    return (warning?'<p class="panel muted">'+e(warning)+'</p>':'')+'<div class="row mic-row">'
      +button('Микрофон','microphone','class="primary mic-button" id="mic-button" aria-pressed="false" '+(warning?'disabled':''))
      +'<span id="mic-state" role="status">Готов</span><span id="mic-time">0:00</span><meter id="mic-level" min="0" max="1" value="0" aria-label="Громкость микрофона"></meter></div>'
      +'<p id="mic-message" role="status"></p><div id="mic-interim" lang="ja" aria-live="polite"></div>';
  }
  function renderStt(){
    app.innerHTML='<h1>Речь в текст</h1><p class="muted">Нажмите «Микрофон» и говорите по-японски. Расшифровку можно скопировать или озвучить.</p><div class="tools-grid"><section class="panel">'+micPanel()
      +'<label class="field">Расшифровка<textarea lang="ja" id="transcript" rows="9" placeholder="Здесь появится надиктованный текст">'+e(dictation.text)+'</textarea></label>'
      +'<div class="row speech-display-options"><label class="check"><input type="checkbox" id="transcript-ruby" '+(dictation.ruby?'checked':'')+'> Показать с фуриганой</label>'
      +'<label class="check"><input type="checkbox" id="transcript-show-translation" '+(dictation.showTranslation?'checked':'') +'> Показать перевод на русский</label>'+button('Ввести свой перевод','transcript-manual','id="transcript-manual-toggle" aria-controls="transcript-manual-controls" aria-expanded="false"')+'</div>'
      +'<p id="transcript-ruby-status" role="status"></p><div id="transcript-reading" class="speech-preview jp transcript-reading" lang="ja" hidden></div>'
      +'<div id="transcript-translation-controls" '+(dictation.showTranslation?'':'hidden')+'><p id="transcript-translation-status" class="muted" role="status"></p><div id="transcript-translation" class="transcript-reading" lang="ru"></div></div>'
      +'<div id="transcript-manual-controls" '+(transcriptManualOpen?'':'hidden')+'><label class="field">Ваш перевод<textarea id="transcript-manual-translation" lang="ru" rows="3">'+e(dictation.manualText)+'</textarea></label></div>'
      +'<p id="transcript-stats" class="muted"></p><div class="row">'+button('Копировать','copy')+button('Очистить','stt-clear')+button('Отменить последнее','undo')+button('Озвучить','transcript-tts')+'</div>'
      +'<p class="muted section">Если браузер поддерживает локальное распознавание, он подготовит японский языковой пакет. В остальных случаях звук может обрабатываться сервисом браузера.</p></section>'
      +'<section class="panel"><h2>История</h2><div id="tool-history">'+history(dictation.history)+'</div></section></div>';
    updateMic();transcriptStats();updateTranscriptTranslation();
  }
  function transcriptNode(){return app.querySelector('#transcript');}
  function transcriptStats(){
    const node=app.querySelector('#transcript-stats');
    if(!node)return;
    const {characters,words}=count(transcriptNode()?.value??'');
    node.textContent=words+' слов · '+characters+' символов';
    updateTranscriptReading();
  }
  function updateTranscriptReading(){
    const output=app.querySelector('#transcript-reading'),status=app.querySelector('#transcript-ruby-status');
    if(!output)return;
    const revision=++transcriptRevision,text=transcriptNode()?.value??dictation.text;
    clearTimeout(transcriptTimer);
    output.hidden=true;status.textContent='';
    if(!dictation.ruby)return;
    if(!text.trim()){status.textContent='Фуригана появится после распознавания текста с кандзи.';return;}
    if(!hasKanji(text)){status.textContent='В распознанном тексте нет кандзи. Кана уже показывает чтение.';return;}
    if(Array.from(text).length>5000){status.textContent='Фуригана доступна для текста до 5000 символов.';return;}
    transcriptTimer=setTimeout(async()=>{
      status.textContent=hasKanji(text)?'Размечаем чтение…':'';
      try{
        const [tokens]=await withDeadline(10000,null,()=>readings([text]));
        if(revision!==transcriptRevision)return;
        output.innerHTML=rubyTokens(tokens);output.hidden=false;
        status.textContent=tokens.some(token=>!token.reading&&hasKanji(token.base))?'Словарь не определил чтение отдельных кандзи.':'';
      }catch{
        if(revision===transcriptRevision)status.textContent='Не удалось загрузить словарь. Чтобы повторить, включите фуригану ещё раз.';
      }
    },250);
  }
  function updateMic(){
    const status=app.querySelector('#mic-state'),control=app.querySelector('#mic-button');
    if(!status||!control)return;
    status.textContent=errorCode&&errorCode!=='no-speech'&&mic==='idle'?'Ошибка':micLabels[mic];
    control.textContent=mic==='recording'||mic==='preparing'?'Стоп':mic==='processing'?'Обрабатываю':'Микрофон';
    control.disabled=mic==='processing'||!globalThis.isSecureContext||!stt.recognitionAvailable();
    control.setAttribute('aria-pressed',String(mic==='recording'));control.classList.toggle('speaking',mic==='recording');
    app.querySelector('#mic-interim').textContent=interim;
    const message=app.querySelector('#mic-message');
    message.textContent=recordMessage;
    if(['not-allowed','service-not-allowed'].includes(errorCode))message.insertAdjacentHTML('beforeend',' '+button('Как разрешить микрофон','mic-help'));
    if(mic!=='recording')clearInterval(timer);
  }
  function toggleMic(){
    if(mic==='recording'||mic==='preparing'){stopMic();return;}
    if(mic==='processing')return;
    tts.stopSpeech();
    const recordingView=view;
    errorCode='';recordMessage='';interim='';spoken='';started=Date.now();
    const ok=stt.record({preferLocal:recordingView==='stt',onState:value=>{
      if(value==='recording'&&mic!=='recording')started=Date.now();
      mic=value;if(view===recordingView)updateMic();
    },
      onFinal:fragment=>{
        if(view!==recordingView)return;
        if(mode==='pronounce'){spoken+=fragment;return;}
        const field=transcriptNode();
        if(!field)return;
        const start=field.value.length, added=(start?'\n':'')+fragment.trim();
        if(!added.trim())return;
        field.value+=added;
        if(view==='stt'){fragments.push({start,added});dictation.text=field.value;updateTranscriptTranslation();saveSoon();}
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
      const clock=app.querySelector('#mic-time'),seconds=mic==='preparing'?0:Math.floor((Date.now()-started)/1000);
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
      case 'play':togglePlayback();break;
      case 'stop':tts.stopSpeech();break;
      case 'sentence':if(Array.from(voiceState.text).length<=5000)startTts(i,event.shiftKey);break;
      case 'previous-sentence':moveSentence(-1);break;
      case 'next-sentence':moveSentence(1);break;
      case 'repeat-sentence':moveSentence(0,true);break;
      case 'fullscreen':toggleFullscreen();break;
      case 'share-text':await shareText();break;
      case 'say-example':tts.speak(control.dataset.reading,'ja-JP',{},control);break;
      case 'tts-clear':setText('');break;
      case 'ruby-retry':requestRuby();break;
      case 'paste':try{setText(await navigator.clipboard.readText());}catch{notify('Буфер недоступен. Используйте Ctrl+V.');}break;
      case 'history-load':if(view==='tts')setText(voiceState.history[i].text);else setTranscript(dictation.history[i].text);break;
      case 'history-delete':(view==='tts'?voiceState.history:dictation.history).splice(i,1);persist();paintHistory();break;
      case 'history-clear':voiceState.history.length=0;persist();paintHistory();break;
      case 'transcript-manual':{
        transcriptManualOpen=!transcriptManualOpen;
        if(transcriptManualOpen)dictation.showTranslation=false;
        updateTranscriptTranslation();
        if(transcriptManualOpen)app.querySelector('#transcript-manual-translation').focus();
        break;
      }
      case 'microphone':toggleMic();break;
      case 'mic-help':notify('Нажмите значок рядом с адресом сайта и выберите «Микрофон» → «Разрешить».');break;
      case 'copy':try{await navigator.clipboard.writeText(dictation.text);notify('Текст скопирован');}catch{transcriptNode()?.select();notify('Нажмите Ctrl+C, чтобы скопировать выделенный текст.');}break;
      case 'stt-clear':setTranscript('');break;
      case 'undo':{
        const last=fragments.pop();
        if(last&&dictation.text.slice(last.start,last.start+last.added.length)===last.added){
          const field=transcriptNode();field.value=dictation.text.slice(0,last.start)+dictation.text.slice(last.start+last.added.length);dictation.text=field.value;saveSoon();transcriptStats();updateTranscriptTranslation();
        }else notify('Нет фрагмента, который можно отменить.');
        break;
      }
      case 'transcript-tts':if(dictation.text.trim())transcribe(dictation.text,null,true);break;
      case 'practice-back':if(origin)browseCard(origin);else go('home');break;
      case 'reference':case 'slow-reference':
        stt.stopRecognition({immediate:true});tts.speak(clean(mode==='pronounce'?target.word:target.example),'ja-JP',{rateScale:tool==='slow-reference'?0.7:1,reading:mode==='pronounce'?target.reading:undefined},control);break;
      case 'dictation-check':{
        const heard=transcriptNode()?.value.trim();
        if(!heard){notify('Введите или продиктуйте услышанное.');break;}
        tts.stopSpeech();
        const expected=clean(target.example);
        const kana=tokenize(target.example).map(token=>token.reading||token.base).join('');
        result={...stt.compareSpeech(expected,kana,heard.slice(0,500)),attempts:(result?.attempts??0)+1,show:false};
        renderPracticeBody();break;
      }
      case 'dictation-reveal':result.show=!result.show;renderPracticeBody();break;
    }
  }
  function setTranscript(text){
    if(text!==dictation.text){
      dictation.manualText='';
      const manual=app.querySelector('#transcript-manual-translation');
      if(manual)manual.value='';
    }
    dictation.text=text;fragments=[];transcriptNode().value=text;transcriptStats();updateTranscriptTranslation();saveSoon();
  }
  function updateTranscriptTranslation(){
    cancelTranslation();
    const output=app.querySelector('#transcript-translation'),status=app.querySelector('#transcript-translation-status');
    if(!output||!status)return;
    const toggle=app.querySelector('#transcript-manual-toggle');
    toggle.setAttribute('aria-expanded',String(transcriptManualOpen));
    toggle.textContent=transcriptManualOpen?'Скрыть поле перевода':'Ввести свой перевод';
    app.querySelector('#transcript-manual-controls').hidden=!transcriptManualOpen;
    app.querySelector('#transcript-show-translation').checked=dictation.showTranslation;
    app.querySelector('#transcript-translation-controls').hidden=!dictation.showTranslation;
    output.textContent='';status.textContent='';
    if(!dictation.showTranslation)return;
    if(!dictation.text.trim()){status.textContent='Перевод появится после расшифровки речи.';return;}
    if(Array.from(dictation.text).length>5000){status.textContent='Автоматический перевод доступен для текста до 5000 символов.';return;}
    translationTimer=setTimeout(translateText,400);
  }
  app.addEventListener('beforeinput',event=>{
    if(view==='stt'&&event.target.id==='transcript'&&!event.inputType?.startsWith('delete'))event.preventDefault();
  });
  app.addEventListener('click',click);
  document.addEventListener('input',event=>{
    const control=event.target;
    if(!app.contains(control)&&!control.closest?.('dialog'))return;
    if(view==='stt'&&control.id==='transcript'){setTranscript(control.value);return;}
    if(control.dataset.ttsOption){
      voiceState[control.dataset.ttsOption]=control.checked;saveSoon();return;
    }
    if(control.id==='manual-translation'){
      cancelTranslation();voiceState.manualText=control.value;saveSoon();paintPreview();paintTranslationStatus();scheduleTranslation(400);return;
    }
    if(control.id==='transcript-manual-translation'){
      dictation.manualText=control.value;
      saveSoon();return;
    }
    if(control.dataset.speechSetting){
      const name=control.dataset.speechSetting;
      const value=control.type==='checkbox'?control.checked:control.type==='range'?Number(control.value):control.value;
      if(!control.name)tts.saveSpeech({[name]:value});
      if(ranges[name])control.closest('label').querySelector('output').value=outputValue(name,value);
      if(name==='rate')document.querySelectorAll('[data-rate-summary]').forEach(node=>{node.textContent=outputValue(name,value);});
      if(view==='tts'){updateStats();if(name==='highlight')paintPreview();}
      return;
    }
    if(control.id==='speech-draft'&&voiceState.text!==control.value){
      setText(control.value,null,'',true);
    }
  });
  app.addEventListener('change',event=>{
    if(event.target.id==='show-translation'){
      showTranslation(event.target.checked);
      return;
    }
    if(event.target.id==='transcript-show-translation'){
      dictation.showTranslation=event.target.checked;
      if(dictation.showTranslation)transcriptManualOpen=false;
      updateTranscriptTranslation();
      saveSoon();return;
    }
    if(event.target.id==='transcript-ruby'){
      dictation.ruby=event.target.checked;saveSoon();updateTranscriptReading();return;
    }
    if(event.target.id!=='show-ruby')return;
    voiceState.ruby=event.target.checked;saveSoon();
    if(voiceState.ruby){updateTts();void requestRuby();}
    else{annotateJob?.abort();annotateJob=null;annotationMessage='';updateTts();}
    updateTts();
  });
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.isComposing||event.keyCode===229||event.repeat||event.altKey||document.querySelector('dialog[open]'))return;
    if(view==='tts'&&(event.ctrlKey||event.metaKey)&&event.key==='Enter'){
      event.preventDefault();togglePlayback();return;
    }
    if(event.ctrlKey||event.metaKey)return;
    if(view==='tts'&&event.key==='Escape'){
      if(app.classList.contains('speech-fullscreen'))toggleFullscreen();else tts.stopSpeech();
      return;
    }
    if(event.target.closest?.('input,textarea,select,button,[contenteditable]'))return;
    if(view==='tts'){
      const keys={Space:togglePlayback,KeyS:()=>tts.stopSpeech(),ArrowLeft:()=>moveSentence(-1),ArrowRight:()=>moveSentence(1),
        KeyR:()=>moveSentence(0,true),KeyF:()=>{if(itemList.length)toggleFullscreen();}};
      const action=keys[event.code]??({'+':()=>changeRate(0.1),'-':()=>changeRate(-0.1)})[event.key];
      if(action){event.preventDefault();action();}
    }
    if(view==='stt'&&event.code==='KeyM'){event.preventDefault();toggleMic();}
  });
  window.addEventListener('pagehide',()=>{persist();tts.stopSpeech();stt.stopRecognition({immediate:true});});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){persist();tts.stopSpeech();stt.stopRecognition({immediate:true});}
  });
  return {mount,leave,transcribe,practice};
}
