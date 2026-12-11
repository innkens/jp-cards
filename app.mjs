import * as core from './core.mjs';
import {speak, stopSpeech, setSpeechError, playSequence, pauseSequence, initializeSpeech, speechAvailable, sentences, speechSettings, saveSpeech} from './speech/tts.mjs';
import {stopRecognition} from './speech/stt.mjs';
import {setupTools, pronunciation} from './speech/tools.mjs';
import {setupDecoration} from './sakura.mjs';
import {setupKeyboard} from './keyboard.mjs';
import {setupTegaki} from './tegaki.mjs';
import {setupKanji} from './kanji.mjs';
import {setupReading} from './reading.mjs';
import {setupMinna} from './minna.mjs';
import {stopPlaybackWithin} from './speech/playback.mjs';
import {versionHistory,showVersion,showWhatsNew} from './version.mjs';
import {generateCards} from './generate.mjs';
import {dictionaryCard,fallbackCard,knownCard} from './card-fallback.mjs';
import {topics,wordLists} from './ready-cards.mjs';

const {levels, clean, due, isNew, learned, status, makeCard, makeDeck, fields, migrate, merge, review} = core;
const app=document.querySelector('#app');
const dialog=document.querySelector('#dialog');
const toast=document.querySelector('#toast');
const header=document.querySelector('#header');
const toolsMenu=header.querySelector('.speech-nav details');

/** @typedef {ReturnType<typeof migrate>} Library */
/** @type {Library} */
let library=migrate({decks:[],cards:[]});
let loadError='';
try {
  const saved=localStorage.getItem(core.storageKey) ?? localStorage.getItem('jp-cards.v2') ?? localStorage.getItem('jp-cards.v1');
  if (saved) library=migrate(JSON.parse(saved));
} catch {
  loadError='Не удалось прочитать библиотеку. Исходная запись сохранена. Импортируйте исправленную копию в режиме замены.';
}
let page='home', deckId=null, filter='Все', query='', deckQuery='', sort='new';
let selected=new Set(), session=null, listen=null;
let toastTimer, saveTimer, generation=null;
let importData=null, openingButton=null;
let dismissForm=null, backdropPress=false;
const openCards=new Set();

setSpeechError(message=>notify(message));
initializeSpeech(library.decks[0]?.settings);
function notify(message,undo) {
  clearTimeout(toastTimer);
  toast.replaceChildren(document.createTextNode(message));
  if (undo) {
    const button=document.createElement('button');
    button.textContent='Отменить';
    button.onclick=()=>{undo();toast.replaceChildren();};
    toast.append(' ',button);
  }
  toastTimer=setTimeout(()=>toast.replaceChildren(),undo?5000:6200);
}
function flush() {
  clearTimeout(saveTimer);
  if (loadError) return;
  try { localStorage.setItem(core.storageKey,JSON.stringify(library)); }
  catch { notify('Не удалось сохранить данные. Скачайте резервную копию JSON.'); }
}
function changed() {
  clearTimeout(saveTimer);
  saveTimer=setTimeout(flush,180);
}
window.addEventListener('pagehide',flush);
document.addEventListener('visibilitychange',()=>{if(document.hidden) flush();});
const deck=()=>library.decks.find(d=>d.id===deckId);
const deckCards=(id=deckId)=>library.cards.filter(c=>c.deckId===id);
const card=id=>library.cards.find(c=>c.id===id);
const available=()=>{
  const cards=deckCards(), active=[...selected].filter(level=>cards.some(c=>c.level===level));
  return cards.filter(c=>!active.length||active.includes(c.level));
};
const reviewable=()=>available().filter(c=>!c.draft&&(isNew(c)||due(c)));
const listenable=()=>available().filter(c=>!c.draft);
const count=(cards,predicate)=>cards.filter(predicate).length;
const stamp=now=>new Date(now).toLocaleDateString('sv-SE');
const dateLabel=now=>new Date(now).toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'numeric'});
const esc=value=>String(value??'').replace(/[&<>"']/gu,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const tag=(label,action,id='',className='',extra='')=>'<button class="'+className+'" data-action="'+action+'" data-id="'+esc(id)+'" '+extra+'>'+label+'</button>';
const select=(name,options,value)=>'<select name="'+name+'" aria-label="'+esc(name)+'">'+options.map(([id,label])=>'<option value="'+esc(id)+'" '+(String(id)===String(value)?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select>';
const levelOptions=levels.map(level=>[level,level]);
function levelBadge(level) {
  return levels.includes(level)?'<span class="badge level" data-level="'+level+'">'+level+'</span>':'<span class="badge muted">Смешанный</span>';
}
function statusBadge(c) {
  const label=status(c);
  const color={'К повторению':'due','Выучено':'learned','Трудно':'hard'}[label];
  return '<span class="badge card-status"'+(color?' data-status="'+color+'"':'')+'>'+esc(label)+'</span>';
}
function ruby(value,context='word',settings=deck()?.settings) {
  const mode=settings?.ruby==='default'||!settings?.ruby?(context==='example'?'hover':'always'):settings.ruby;
  const html=core.tokenize(value).map(({base,reading,bold})=>{
    const text=reading?'<ruby>'+esc(base)+'<rt>'+esc(reading)+'</rt></ruby>':esc(base);
    return bold?'<strong>'+text+'</strong>':text;
  }).join('');
  return '<span lang="ja" class="ruby-'+mode+'" '+(mode==='hover'?'tabindex="0" data-action="ruby"':'')+'>'+html+'</span>';
}
const cardRuby=c=>ruby(c.word,'word',['N5','N4','N3'].includes(c.level)?{ruby:'always'}:deck()?.settings);
function levelsText(cards) {
  return levels.map(level=>[level,count(cards,c=>c.level===level)]).filter(([,n])=>n).map(([level,n])=>level+' '+n).join(' · ');
}
const isRussianSpeech=field=>field==='explanationTranslation'||field==='exampleTranslation';
const speakButton=(what,c,label)=>tag('◖)) '+esc(label),'speak',c.id,'','data-what="'+what+'" aria-label="'+esc(label)+'" '+(!speechAvailable(isRussianSpeech(what)?'ru-RU':'ja-JP')||!c[what]?.trim()?'disabled':''));
const quickActions=c=>'<div class="row">'+tag('Озвучить пример','example-tool',c.id)+tag('Проверить произношение','pronounce',c.id)+'</div>';
function answer(c) {
  if(c.simple&&!c.dictionary)return '<div class="answer"><section><h3>Перевод</h3><p>'+esc(c.explanationTranslation)+'</p></section></div>';
  if(c.dictionary&&!c.explanation&&!c.example)return '<div class="answer"><section><h3>Значение</h3><p>'+esc(c.explanationTranslation)+'</p>'
    +'<p class="muted"><a href="https://ru.wiktionary.org/wiki/'+encodeURIComponent(c.dictionary)+'">Викисловарь</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></p>'
    +tag('Проверить произношение','pronounce',c.id)+'</section></div>';
  const settings=['N5','N4','N3'].includes(c.level)?{ruby:'always'}:deck().settings;
  const example=sentences(c.example).map(part=>'<span data-example-sentence>'+ruby(part.text,'example',settings)+'</span>').join(' ');
  return '<div class="answer"><section><h3>Значение</h3><p class="jp">'+ruby(c.explanation,'explanation',settings)+'</p>'
    +'<details open><summary class="muted">Русская транскрипция</summary><p class="muted">'+esc(c.explanationRu)+'</p></details>'
    +'<p><strong>Перевод</strong> · '+esc(c.explanationTranslation)+'</p>'+ '<div class="row">'+speakButton('explanation',c,'Прослушать объяснение на японском')+'</div>'+'</section>'
    +'<section><h3>Пример</h3><p class="jp" data-example-line>'+example+'</p><div class="row">'+speakButton('example',c,'Прослушать пример на японском')+'</div>'
    +'<details><summary>Показать перевод</summary><p>'+esc(c.exampleTranslation)+'</p></details></section>'+quickActions(c)+'</div>';
}
function chips() {
  const present=levels.filter(level=>deckCards().some(c=>c.level===level));
  if(present.length<2)return '';
  return '<div class="row section" role="group" aria-label="Фильтр по уровню">'+tag('Все уровни','level','all','','aria-pressed="'+(!selected.size)+'"')
    +present.map(level=>tag(level,'level',level,'','aria-pressed="'+selected.has(level)+'"')).join('')+'</div>';
}
function home() {
  return '<div class="home-brand"><p lang="ja">おはよう</p><h1>Охаёшечки</h1><p class="muted">Тетрадь японского языка</p></div>'
    +'<section class="section"><h2>Списки слов</h2>'+readyGrid(wordLists)+'</section>'
    +'<h2>Мои колоды</h2>'
    +'<details><summary>Как пользоваться карточками</summary><ol>'
    +'<li>Нажмите «Новая колода» и задайте название.</li>'
    +'<li>На главной рядом с нужной колодой нажмите «Добавить карточку» и введите японское слово и перевод.</li>'
    +'<li>Откройте карточку, вспомните значение и покажите ответ. Кнопка «Следующая карточка» продолжает просмотр этой колоды.</li>'
    +'</ol></details>'
    +(loadError?'<p class="error">'+esc(loadError)+'</p>':'')
    +'<div class="row toolbar">'+tag('Новая колода','new','','primary')+'</div>'
    +'<div class="row toolbar"><input type="search" id="deck-search" value="'+esc(deckQuery)+'" placeholder="Поиск по названию" aria-label="Поиск по названию колоды">'
    +select('Сортировка',[['new','Сначала новые'],['title','По названию'],['due','По количеству к повторению']],sort)+'</div><div id="results">'+homeResults()+'</div>'
    +'<section class="section" id="ready-decks"><h2>Готовые колоды <span class="muted">· '+topics.length+'</span></h2>'+readyGrid(topics)
    +'</section>';
}
const isWordList=id=>wordLists.some(item=>'ready:'+item.id===id);
function readyGrid(entries){
  const dictionaries=entries===wordLists;
  return '<div class="ready-grid '+(dictionaries?'dictionary-grid':'theme-grid')+'">'+entries.map(item=>{
    const id='ready:'+item.id, active=dictionaries&&page==='study'&&deckId===id;
    return '<article class="deck ready-tile'+(active?' ready-tile-active':'')+'">'
      +'<div class="ready-tile-count">'+(item.count??item.rows.length)+(active?'<small>Открыта</small>':'')+'</div>'
      +'<h3>'+esc(item.title)+'</h3>'
      +tag(dictionaries?'Открыть карточки':'Открыть колоду','ready-deck',item.id,'ready-tile-link','aria-label="Открыть колоду '+esc(item.title)+'"')
      +'</article>';
  }).join('')+'</div>';
}
let readyWords;
async function openReady(id){
  const entry=[...wordLists,...topics].find(item=>item.id===id);
  if(!entry)return;
  const deckId='ready:'+id;
  const expected=entry.count??entry.rows.length;
  const show=()=>{if(entry.rows)go('deck',deckId);else beginPreview(deckId);};
  if(library.decks.some(deck=>deck.id===deckId)&&deckCards(deckId).length>=expected){show();return;}
  const sourcePage=page;
  try{
    readyWords??=fetch(new URL('./ready-words.json',import.meta.url),{signal:AbortSignal.timeout(8000)}).then(response=>{
      if(!response.ok)throw Error();
      return response.json();
    }).catch(error=>{readyWords=null;throw error;});
    const data=await readyWords;
    const rows=entry.rows?data.phrases[id]:id==='verbs'?data.verbs:data.vocabulary.slice(0,entry.count);
    if(page!==sourcePage)return;
    const existing=new Set(deckCards(deckId).map(card=>clean(card.word)));
    const history=new Map(library.cards.filter(card=>card.deckId.startsWith('ready:')&&card.dictionary)
      .map(card=>[core.duplicateKey(card),card]));
    if(!library.decks.some(deck=>deck.id===deckId))library.decks.push({...makeDeck(entry.title,'mixed'),id:deckId});
    for(const [source,word,reading,meaning] of rows){
      if(existing.has(clean(word)))continue;
      const row={...Object.fromEntries(fields.map(key=>[key,''])),word,reading,explanationTranslation:meaning,level:'N5',simple:true,...(source?{dictionary:source}:{})};
      const created=makeCard(row,deckId);
      const prior=history.get(core.duplicateKey(created));
      if(prior)for(const key of Object.keys(core.initialProgress))created[key]=prior[key];
      library.cards.push(created);
    }
    changed();
    show();
  }catch{notify('Не удалось открыть готовую колоду. Попробуйте ещё раз.');}
}
function homeResults() {
  const personal=library.decks.filter(d=>!d.id.startsWith('ready:'));
  const decks=personal.filter(d=>d.title.toLocaleLowerCase('ru').includes(deckQuery.trim().toLocaleLowerCase('ru')));
  decks.sort((a,b)=>sort==='title'?a.title.localeCompare(b.title,'ru'):sort==='due'?count(deckCards(b.id),c=>due(c))-count(deckCards(a.id),c=>due(c)):new Date(b.createdAt)-new Date(a.createdAt));
  if (!decks.length) return '<div class="panel empty"><h2>'+(personal.length?'Колоды не найдены':'Начните с первой колоды')+'</h2><p class="muted">'+(personal.length?'Попробуйте изменить запрос.':'Создайте колоду, чтобы добавить слова.')+'</p>'+(!personal.length?tag('Создать колоду','new','','primary'):'')+'</div>';
  return '<div class="grid">'+decks.map(d=>{
    const cards=deckCards(d.id), done=count(cards,learned);
    return '<article class="deck"><div class="row">'+levelBadge(d.level)+'</div><h2>'+esc(d.title)+'</h2>'
      +'<p class="muted">'+cards.length+' карточек · '+count(cards,c=>due(c))+' к повторению</p><div><progress max="'+Math.max(cards.length,1)+'" value="'+done+'" aria-label="Выучено"></progress><small>Выучено '+done+' / '+cards.length+'</small></div>'
      +'<div class="row">'+tag('Открыть','deck',d.id,'primary')+tag('Добавить карточку','manual',d.id)+tag('Скачать CSV','csv',d.id)+tag('Удалить колоду','remove',d.id,'danger')+'</div></article>';
  }).join('')+'</div>';
}
const shuffledDecks=new Map();
function shuffleItems(items){
  for(let i=items.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}
function orderedDeckCards(id=deckId){
  const cards=deckCards(id), order=shuffledDecks.get(id);
  if(!order)return cards;
  return cards.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));
}
function deckMeta(d,cards){
  if(d.id.startsWith('ready:')){
    const topic=topics.some(item=>'ready:'+item.id===d.id);
    return '<span class="badge">'+(topic?'Тематическая колода':'Словарный список')+'</span><span>'+cards.length+' карточек</span>';
  }
  const breakdown=levels.map(level=>[level,count(cards,c=>c.level===level)]).filter(([,n])=>n);
  if(breakdown.length<2)return levelBadge(breakdown[0]?.[0]??d.level)+'<span>'+cards.length+' карточек</span>';
  return breakdown.map(([level,n])=>'<span class="deck-level-count">'+levelBadge(level)+' '+n+'</span>').join('');
}
function deckPage() {
  const d=deck(), cards=deckCards();
  return tag('К колодам','home','','bare')+'<div class="row between section"><h1>'+esc(d.title)+'</h1>'+'</div>'
    +'<div class="row deck-meta muted">'+deckMeta(d,cards)+'</div>'
    +'<div class="row deck-filters"><input type="search" id="card-search" aria-label="Поиск по карточкам" placeholder="Слово, чтение или перевод" value="'+esc(query)+'">'
    +select('Статус',['Все','Новые','К повторению','Выучено'].map(x=>[x,x]),filter)+tag('Перемешать','shuffle-deck',d.id,'',cards.filter(c=>!c.draft).length<2?'disabled':'')+'</div>'+(d.id.startsWith('ready:')?'':chips())+'<div id="results">'+cardResults()+'</div>';
}
let manageCards=false;
function cardResults() {
  const rules={'Все':()=>true,'Новые':isNew,'К повторению':c=>due(c),'Выучено':learned};
  const needle=query.trim().normalize('NFKC').toLowerCase();
  const visible=new Set(available().map(c=>c.id));
  const cards=orderedDeckCards().filter(c=>visible.has(c.id)&&rules[filter](c)&&[clean(c.word),c.reading,c.readingRu,c.explanationTranslation].some(x=>x.normalize('NFKC').toLowerCase().includes(needle)));
  if (!cards.length) return '<div class="panel empty"><h2>'+(deckCards().length?'Нет карточек по фильтру':'В колоде пока нет карточек')+'</h2></div>';
  const phrases=topics.some(topic=>'ready:'+topic.id===deckId);
  if(!manageCards)return '<ul class="deck-words'+(phrases?' deck-phrases':'')+'">'+cards.map(c=>
    '<li>'+tag('<span class="deck-word jp">'+ruby(c.word,'word',{ruby:'always'})+'</span><span class="deck-open-label" aria-hidden="true">'+(phrases?'Открыть →':'›')+'</span>',
      c.draft?'edit':'open-card',c.id,'deck-word-button','aria-label="'+esc((c.draft?'Заполнить карточку: ':'Открыть карточку: ')+clean(c.word))+'"')+'</li>').join('')+'</ul>';
  return '<div class="cards">'+cards.map(c=>'<details class="card" data-card="'+esc(c.id)+'" '+(openCards.has(c.id)?'open':'')+'><summary><span class="row"><strong class="jp">'+cardRuby(c)+'</strong><span class="muted">'+esc(c.reading)+'</span>'+levelBadge(c.level)+statusBadge(c)+speakButton('word',c,'Прослушать слово')+'</span></summary>'
    +(c.draft?'<p class="muted">Добавьте чтение, объяснение и пример, чтобы учить эту карточку.</p>':answer(c))+'<div class="row">'+tag(c.draft?'Заполнить карточку':'Редактировать','edit',c.id)
    +(c.draft?tag('Дополнить автоматически','complete-draft',c.id):'')
    +tag('Сбросить прогресс','reset',c.id)+tag('Удалить','remove-card',c.id,'danger')+'</div><p class="muted">Следующее повторение · '+(c.dueAt===null?'ещё не назначено':dateLabel(c.dueAt))+'</p></details>').join('')+'</div>';
}
const normalizeAnswer=text=>text.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/\p{Punctuation}/gu,' ').replace(/\s+/gu,' ').trim();
const currentCard=()=>card(session.preview?session.queue[session.index??0]:session.queue[0]);
function beginPreview(id,cardId){
  const cards=orderedDeckCards(id).filter(item=>!item.draft);
  const index=cardId?cards.findIndex(item=>item.id===cardId):0;
  if(!cards.length||index<0)return;
  session={queue:cards.map(item=>item.id),index,total:cards.length,log:[],revealed:false,preview:true};
  resetAnswer();
  go('study',id);
}
function answerOptions(c){
  const correct=c.explanationTranslation.trim();
  if(!correct)return [];
  const equivalents=new Set([correct,...correct.split(/[·;,]/u)].map(normalizeAnswer));
  const alternatives=new Map();
  for(const item of deckCards(c.deckId)){
    const label=item.explanationTranslation.trim(),key=normalizeAnswer(label);
    if(item.id!==c.id&&!item.draft&&key&&!equivalents.has(key))alternatives.set(key,label);
  }
  const shuffle=items=>{
    for(let i=items.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[items[i],items[j]]=[items[j],items[i]];}
    return items;
  };
  if(!alternatives.size)return [];
  return shuffle([correct,...shuffle([...alternatives.values()]).slice(0,3)]);
}
function resetAnswer(){
  session.revealed=false;session.match=null;session.response='';session.mode='choice';session.options=answerOptions(currentCard());
}
function checkAnswer(response){
  const expected=currentCard().explanationTranslation;
  session.response=response;
  const value=normalizeAnswer(response);
  session.match=[expected,...expected.split(/[·;,]/u)].some(meaning=>normalizeAnswer(meaning)===value&&value!=='');
  if(session.preview&&session.match)creditAnswer();
  actions.reveal();
}
function creditAnswer(){
  const c=currentCard();
  session.credited??=[];
  if(session.credited.includes(c.id))return;
  session.credited.push(c.id);
  saveReview(c,2);
  if(history.state?.notebook)history.replaceState(historyEntry(),'');
}
function questionMarkup(c){
  if(session.revealed){
    const feedback=typeof session.match!=='boolean'?'':session.match?'<p role="status">Ответ засчитан.</p>':
      '<div role="status"><p><strong>Ваш ответ:</strong> '+esc(session.response)+'</p><p><strong>Ответ в карточке:</strong> '+esc(c.explanationTranslation)+'</p></div>';
    return feedback+answer(c)+(session.match===false?'<div class="row">'+tag('Исправить и проверить снова','retry-answer')+tag('Мой ответ был правильным','accept-answer')+'</div>':'');
  }
  const options=session.options??=[];
  const typing=session.mode==='typing'||!options.length;
  const input='<form id="study-answer" class="study-answer section"><label>Введите ответ <input name="answer" required value="'+esc(session.response??'')+'"></label><button type="submit">Проверить</button></form>';
  const choices='<div class="study-choices section" role="group" aria-label="Варианты ответа">'+options.map((option,i)=>tag(esc(option),'choose-answer',i)).join('')+'</div>';
  return tag('Показать ответ','reveal','','primary')+(typing?input:choices)
    +(options.length?tag(typing?'Выбрать вариант':'Ввести ответ','answer-mode','','bare'):'');
}
function sessionPage() {
  const homeLink='<a class="brand" href="'+base+'/" data-action="home" aria-label="おはよう — на главную"><span class="mark" lang="ja">おはよう</span></a>';
  if (page==='result') {
    const done=session.log.filter(x=>x.grade!==0), strong=done.filter(x=>x.grade>=2);
    const per=levels.map(l=>[l,count(done,x=>x.level===l)]).filter(([,n])=>n).map(([l,n])=>l+' '+n).join(' · ');
    const accuracy=session.log.length?Math.round(strong.length/session.log.length*100):0;
    return '<div class="study"><nav class="row">'+homeLink+'</nav><div class="panel"><h1>Итоги подхода</h1><p>Пройдено '+done.length+' · выучено уверенно '+strong.length+' · осталось на сегодня '+reviewable().length+'</p><p>Точность '+accuracy+'% · '+esc(per||'Нет пройденных карточек')+'</p><div class="row">'+tag('Ещё подход','start',deckId,'primary')+tag('К колодам','home')+'</div></div></div>';
  }
  const exit='<nav class="row between">'+homeLink+tag(session?.preview&&page==='study'?'К колоде':'Выйти','exit','','bare')+'</nav>';
  if (page==='study-setup') {
    const n=reviewable().length;
    return '<div class="study">'+exit+'<div class="panel"><h1>Учить</h1><p class="muted">'+esc(deck().title)+'</p>'+chips()
      +(n?'<p>Карточек на сегодня · '+n+'</p>'+tag('Начать подход','start',deckId,'primary'):'<p>Для выбранных уровней сегодня нет новых карточек и повторений.</p>'+tag('Добавить карточку','manual',deckId,'primary'))+'</div></div>';
  }
  const c=currentCard(), dictionary=isWordList(deckId);
  const done=session.preview?(session.index??0):session.total-session.queue.length;
  const next=(!session.preview||done<session.total-1)?tag('Следующая карточка','next-card','','primary'):'';
  const previous=session.preview&&done>0?tag('Предыдущая карточка','previous-card'):'';
  const shuffle=session.preview&&session.total>1?tag('Перемешать','shuffle-deck',deckId):'';
  const navigation=previous||next||shuffle?'<div class="row section card-navigation">'+previous+next+shuffle+'</div>':'';
  return '<div class="study'+(dictionary?' dictionary-study':'')+'">'+exit+'<progress max="'+session.total+'" value="'+done+'" aria-label="Прогресс подхода"></progress><p class="muted" aria-live="polite">'+(done+1)+' / '+session.total+'</p>'
    +'<div class="panel study-card">'+(dictionary?'<p class="dictionary-study-title muted">'+esc(deck().title)+'</p>':'')+'<div class="front" aria-live="polite"><div class="word '+(Array.from(clean(c.word)).length>10?'word-phrase':'')+'">'+cardRuby(c)+'</div><p><span lang="ja">'+esc(c.reading)+'</span> · '+esc(c.readingRu)+'</p>'
    +'<div class="row" style="justify-content:center">'+(session.revealed&&!c.deckId.startsWith('ready:')?levelBadge(c.level)+'<span>'+esc(c.partOfSpeech)+'</span>':'')+speakButton('word',c,'Прослушать')+'</div></div>'
    +questionMarkup(c)+(session.preview||session.revealed?navigation:'')+'</div>'+pronunciation()+(dictionary?'<section class="section"><h2>Списки слов</h2>'+readyGrid(wordLists)+'</section>':'')+'</div>';
}
function listeningPage() {
  const queue=listenable(), c=queue[listen.index];
  return tag('К колоде','deck',deckId,'bare')+'<div class="section"><h1>Слушать</h1><p class="muted">'+esc(deck().title)+'</p></div>'+chips()
    +(!c?'<div class="panel empty"><p>Для выбранных уровней нет карточек.</p>'+tag('Добавить карточку','manual',deckId,'primary')+'</div>':
      '<div class="panel current"><p aria-live="polite" class="muted">'+(listen.index+1)+' / '+queue.length+'</p><div class="word">'+cardRuby(c)+'</div><p><span lang="ja">'+esc(c.reading)+'</span> · '+esc(c.readingRu)+'</p><div class="row">'
      +tag(listen.playing?'Пауза':'Воспроизвести','play','','primary')+tag('Назад','step','-1','',listen.index===0?'disabled':'')+tag('Вперёд','step','1','',listen.index===queue.length-1?'disabled':'')
      +select('Режим',[['full','Слово, объяснение и пример'],['word','Только слова'],['translation','С переводом объяснения']],listen.mode)
      +'</div>'+answer(c)+'</div>'+pronunciation()+'<div class="row section" aria-label="Очередь">'+queue.map((item,i)=>tag(ruby(item.word),'jump',i,'','aria-pressed="'+(i===listen.index)+'"')).join('')+'</div>');
}
const toolsPage=()=>page==='tts'||page==='stt'||page==='dictation';
const base=document.documentElement.dataset.base??'';
const routes={tts:'/speak',stt:'/listen',keyboard:'/keyboard',tegaki:'/ru/japanese/tegaki',kanji:'/kanji',minna:'/minna',reading:'/reading',versions:'/versions'};
const routePath=()=>location.pathname.replace(/\/$/u,'');
const kanjiRoute=()=>routePath().slice((base+routes.kanji+'/').length);
const libraryPages=new Set(['deck','study','study-setup','result','listen']);
const historyEntry=()=>({notebook:true,page,deckId,session:page==='study'||page==='result'?session:null});
const routedPage=()=>['kanji','reading'].find(key=>routePath().startsWith(base+routes[key]+'/'))??Object.keys(routes).find(key=>base+routes[key]===routePath())??'home';
function render(focus=false) {
  document.documentElement.dataset.theme=library.theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  decoration.update(page==='home');
  const studying=['study','study-setup','result'].includes(page);
  header.hidden=studying;
  if(page==='dictation')return;
  if(page==='keyboard')keyboard.mount();
  else if(page==='tegaki')tegaki.mount();
  else if(page==='reading')void reading.mount(routePath().slice((base+routes.reading+'/').length));
  else if(page==='kanji'){
    let sign;
    try{sign=decodeURIComponent(kanjiRoute());}catch{sign=kanjiRoute();}
    const group=/^#kanji-strokes-(\d+)$/u.exec(location.hash)?.[1];
    void kanji.mount(sign,group,focus);return;
  }
  else if(page==='minna'){minna.stop();void minna.mount();}
  else if(page==='versions')app.innerHTML=versionHistory();
  else if(toolsPage())tools.mount(page);
  else app.innerHTML=page==='home'?home():page==='deck'?deckPage():page==='listen'?listeningPage():sessionPage();
  if (focus) {
    const target=app.querySelector('h1,[data-action=reveal],.word');
    if (target) {target.tabIndex=-1;target.focus({preventScroll:true});}
  }
}
function results() {
  const area=document.querySelector('#results');
  if (area) {
    stopPlaybackWithin(area);
    area.innerHTML=page==='home'?homeResults():cardResults();
  }
}
function go(next,id=deckId,updateHistory=true,detail='') {
  if(page==='keyboard')keyboard.leave();
  if(page==='minna')minna.stop();
  if(page==='tegaki')tegaki.leave();
  if(page==='kanji')kanji.leave();
  if(page==='reading')reading.leave();
  if(toolsPage())tools.leave();
  toolsMenu.open=false;
  stopRecognition({immediate:true});
  pauseSequence();
  stopSpeech();
  if (next==='home'||id!==deckId) {
    selected=new Set();filter='Все';query='';openCards.clear();
  }
  manageCards=false;
  deckId=id;page=next;
  const path=base+(routes[next]??'/')+detail;
  const currentPath=routePath()+(next==='kanji'?location.hash:'');
  if(updateHistory&&location.protocol!=='file:'){
    const previous=history.state;
    if(currentPath!==path.replace(/\/$/u,'')||previous?.page!==next||
      (libraryPages.has(next)&&previous.deckId!==id))history.pushState(historyEntry(),'',path);
    else history.replaceState(historyEntry(),'');
  }
  if (next==='listen') listen={index:0,mode:deck().settings.translation||deckCards().some(card=>card.simple)?'translation':'full',playing:false};
  render(true);window.scrollTo(0,0);
}
function openDialog(title,body,submit) {
  backdropPress=false;
  if(!dialog.open)openingButton=document.activeElement;
  dialog.innerHTML='<form><h2>'+esc(title)+'</h2><div data-dialog-fields>'+body+'<p class="error" data-error role="status"></p></div>'
    +'<section data-dialog-confirm hidden aria-labelledby="dialog-confirm-title"><h3 id="dialog-confirm-title">Сохранить изменения?</h3><div class="row">'
    +'<button type="button" class="primary" data-dialog-save>Сохранить</button>'
    +'<button type="button" data-dialog-discard>Выйти без сохранения</button>'
    +'<button type="button" data-dialog-continue>Продолжить редактирование</button></div></section></form>';
  const form=dialog.querySelector('form'), editor=form.querySelector('[data-dialog-fields]'), prompt=form.querySelector('[data-dialog-confirm]');
  const save=prompt.querySelector('[data-dialog-save]');
  const submitter=editor.querySelector('button:not([type]),button[type=submit]');
  if(submitter)save.textContent=submitter.textContent.trim();
  const snapshot=()=>JSON.stringify([...new FormData(form)]);
  const initial=snapshot();
  let previousFocus;
  function showEditor() {
    prompt.hidden=true;
    editor.hidden=false;
  }
  dismissForm=()=>{
    if(!dialog.open)return;
    if(generation) {generation.abort();dialog.close();return;}
    if(!editor.isConnected||initial===snapshot()){dialog.close();return;}
    if(!prompt.hidden)return;
    previousFocus=editor.contains(document.activeElement)?document.activeElement:editor.querySelector('input,textarea,select,button');
    editor.hidden=true;prompt.hidden=false;save.focus();
  };
  save.onclick=()=>{showEditor();if(submitter)form.requestSubmit(submitter);else form.requestSubmit();};
  prompt.querySelector('[data-dialog-discard]').onclick=()=>dialog.close();
  prompt.querySelector('[data-dialog-continue]').onclick=()=>{showEditor();previousFocus?.focus();};
  form.onsubmit=event=>{
    event.preventDefault();
    try { submit(new FormData(form),event.submitter); }
    catch(error) { form.querySelector('[data-error]').textContent=error.message; }
  };
  if (!dialog.open) dialog.showModal();
}
dialog.addEventListener('close',()=>openingButton?.isConnected&&openingButton.focus());
function outsideDialog(event) {
  if(event.target!==dialog)return false;
  const {left,right,top,bottom}=dialog.getBoundingClientRect();
  return event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom;
}
dialog.addEventListener('pointerdown',event=>{backdropPress=outsideDialog(event);});
dialog.addEventListener('pointercancel',()=>{backdropPress=false;});
dialog.addEventListener('click',event=>{
  if(backdropPress&&outsideDialog(event))dismissForm?.();
  backdropPress=false;
});
const buttons=(label='Сохранить')=>'<div class="row"><button class="primary">'+label+'</button>'+tag('Отмена','close') .replace('<button','<button type="button"')+'</div>';
function editDeck(existing) {
  const d=existing??{title:'',level:'mixed',settings:core.defaults};
  const settings=d.settings;
  const settingsHtml=existing?'<label class="field">Фуригана'+select('ruby',[['default','По контексту'],['always','Всегда'],['hover','По наведению или тапу'],['hide','Скрыть']],settings.ruby)+'</label>'
    +'<label class="check"><input type="checkbox" name="auto" '+(settings.auto?'checked':'')+'> Озвучивать слово автоматически</label>'
    +'<label class="check"><input type="checkbox" name="translation" '+(settings.translation?'checked':'')+'> Читать перевод в режиме «Слушать»</label>':'';
  const fields='<label class="field">Название<input name="title" value="'+esc(d.title)+'" maxlength="100" required autofocus></label><label class="field">Уровень по умолчанию'+select('level',[['mixed','Смешанный'],...levelOptions],d.level)+'</label>'+settingsHtml+buttons(existing?'Сохранить':'Создать');
  openDialog(existing?'Настройки колоды':'Новая колода',fields,data=>{
    const title=data.get('title').trim();
    if (!title) throw Error('Введите название.');
    if (existing) Object.assign(existing,{title,level:data.get('level'),settings:{...settings,ruby:data.get('ruby'),auto:data.has('auto'),translation:data.has('translation')}});
    else library.decks.push(makeDeck(title,data.get('level')));
    commitDialog();
  });
}
function commitDialog() {changed();dialog.close();render();}
function confirm(title,body,action,label='Удалить') {
  openDialog(title,'<p>'+esc(body)+'</p>'+buttons(label),()=>{dialog.close();action();});
}
function removeDeck(d) {
  confirm('Удалить колоду?',d.title,()=>{
    const index=library.decks.indexOf(d), removed=deckCards(d.id);
    library.decks.splice(index,1);
    library.cards=library.cards.filter(c=>c.deckId!==d.id);
    changed();go('home',null);
    notify('Колода удалена',()=>{
      if (library.decks.some(item=>item.id===d.id)) return;
      library.decks.splice(index,0,d);library.cards.push(...removed);changed();render();
    });
  });
}
const labels={word:'Слово с фуриганой',reading:'Чтение каной',level:'Уровень JLPT',partOfSpeech:'Часть речи',explanation:'Японское объяснение с фуриганой',explanationKana:'Объяснение каной, частицы отделяйте пробелами',explanationTranslation:'Перевод объяснения',example:'Пример с фуриганой и **выделенным словом**',exampleTranslation:'Перевод примера'};
function editCard(existing) {
  if(!existing||existing.simple){
    const body='<label class="field">Японское слово<input name="word" maxlength="160" autofocus required value="'+esc(existing?clean(existing.word):'')+'"></label>'
      +'<label class="field">Перевод на русский<textarea name="translation" maxlength="700" required>'+esc(existing?.explanationTranslation??'')+'</textarea></label>';
    openDialog(existing?'Редактировать карточку':'Добавить карточку',body+buttons(),data=>{
      const word=core.inputKey(data.get('word')),translation=data.get('translation').trim();
      if(!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word)||!translation)throw Error('Введите японское слово и перевод.');
      const current=deck();
      if(deckCards().some(item=>item.id!==existing?.id&&core.inputKey(item.word)===word&&item.explanationTranslation===translation))throw Error('Такая карточка уже есть в колоде.');
      const fresh=makeCard({...Object.fromEntries(fields.map(key=>[key,''])),word,explanationTranslation:translation,
        level:current.level==='mixed'?'N5':current.level,simple:true},current.id);
      const saved=existing??fresh;
      const changedWord=core.inputKey(saved.word)!==word;
      if(changedWord){saved.word=word;saved.reading='';saved.readingRu='';delete saved.dictionary;}
      saved.explanationTranslation=translation;
      if(!existing)library.cards.push(saved);
      openCards.add(saved.id);commitDialog();
      if(!saved.reading)void fallbackCard(word,saved.level).then(suggestion=>{
        if(!suggestion?.reading||card(saved.id)!==saved||core.inputKey(saved.word)!==word||saved.reading)return;
        saved.word=suggestion.word;saved.reading=suggestion.reading;saved.readingRu=core.kanaToRu(suggestion.reading);
        changed();if(page==='deck'&&deckId===saved.deckId&&!dialog.open)render();
      }).catch(()=>{});
    });
    return;
  }
  const row=existing??{level:deck().level==='mixed'?'N5':deck().level};
  const body=fields.map((field,i)=>{
    const required=!existing?.dictionary||['word','reading','explanationTranslation'].includes(field)?' required':'';
    return '<label class="field">'+esc(labels[field])+(field==='level'?select('level',levelOptions,row.level):i>=4?'<textarea name="'+field+'"'+required+'>'+esc(row[field])+'</textarea>':'<input name="'+field+'" value="'+esc(row[field])+'"'+required+'>')+'</label>';
  }).join('');
  openDialog(existing?'Редактировать карточку':'Создать карточку вручную',body+buttons(),data=>{
    const value=core.validateCard(Object.fromEntries([...data].map(([key,text])=>[key,text.trim()])),Boolean(existing?.dictionary));
    const newCard=makeCard(value,existing?.deckId??deckId);
    if (deckCards(newCard.deckId).some(c=>c.id!==existing?.id&&core.duplicateKey(c)===core.duplicateKey(newCard))) throw Error('Карточка с таким словом и чтением уже есть.');
    if (existing) Object.assign(existing,value,{draft:false,readingRu:newCard.readingRu,explanationRu:newCard.explanationRu});
    else library.cards.push(newCard);
    openCards.add(existing?.id??newCard.id);
    if(page!=='deck') {dialog.close();changed();go('deck');} else commitDialog();
  });
}
function saveDrafts(id,words,level) {
  const seen=new Set(deckCards(id).map(c=>core.inputKey(c.word)));
  let completed=0;
  const drafts=[];
  for(const line of words) {
    const word=core.inputKey(line);
    if(!word||seen.has(word)||!/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u.test(word)) continue;
    seen.add(word);
    const sample=knownCard(word,level);
    if(sample) {library.cards.push(makeCard(sample,id));completed++;continue;}
    const row=Object.fromEntries(fields.map(field=>[field,'']));
    const draft=makeCard({...row,word:line.trim(),level:levels.includes(level)?level:'N5',draft:true},id);
    library.cards.push(draft);
    drafts.push(draft);
  }
  if(!completed&&!drafts.length){
    if(words.some(word=>seen.has(core.inputKey(word)))){
      dialog.close();go('deck',id);notify('Карточка уже сохранена в колоде.');return;
    }
    throw Error('Введите японское слово, которого ещё нет в колоде.');
  }
  changed();dialog.close();go('deck',id);
  notify('Готовых карточек · '+completed+' · черновиков · '+drafts.length);
  if(!drafts.length)return;
  void Promise.allSettled(drafts.map(async draft=>{
    const original=draft.word;
    const key=core.inputKey(original);
    const suggestion=await dictionaryCard(key,draft.level)??await fallbackCard(key,draft.level);
    if(!suggestion?.reading||card(draft.id)!==draft||!draft.draft||draft.word!==original||draft.reading)return;
    const {word,reading,readingRu,explanationTranslation}=makeCard(suggestion,id);
    Object.assign(draft,{word,reading,readingRu,explanationTranslation});
    if(suggestion.dictionary)Object.assign(draft,{dictionary:suggestion.dictionary,partOfSpeech:suggestion.partOfSpeech,draft:suggestion.draft});
    changed();
  })).then(()=>{
    if(page==='deck'&&deckId===id&&!dialog.open)render();
  });
}
function addWords(id,preset='',levelOverride,completing=false) {
  const d=library.decks.find(item=>item.id===id);
  openDialog(completing?'Дополнить карточку':'Добавить слова','<label class="field">По одному слову на строку<textarea name="words" placeholder="食べる&#10;学校" required autofocus'+(completing?' readonly':'')+'>'+esc(preset)+'</textarea></label>'
    +'<label class="field">Уровень карточек'+select('preferred',[['mixed','Определить автоматически'],...levelOptions],levelOverride??d.level)+'</label>'
    +'<p class="muted">Сначала сайт ищет слово в японско-русском словаре. При совпадении он сохранит чтение и перевод. Если данных не хватит, можно дополнить черновик вручную.</p>'
    +'<div class="row"><button class="primary">'+(completing?'Дополнить автоматически':'Создать автоматически')+'</button>'
    +(completing?'':'<button value="draft">Сохранить без ИИ</button>'+tag('Создать вручную','manual',id,'','type="button"'))+'</div>',(data,submitter)=>{
      if(generation) return;
      const lines=data.get('words').split(/\r?\n/u), seen=new Set(), words=[];
      if(submitter?.value==='draft'){saveDrafts(id,lines,data.get('preferred'));return;}
      const existingWords=new Set(deckCards(id).filter(card=>!card.draft).map(card=>core.inputKey(card.word)));
      let skipped=0;
      for(const line of lines) {
        const word=core.inputKey(line);
        if(!word||seen.has(word)||existingWords.has(word)) {skipped++;continue;}
        seen.add(word);words.push(word);
      }
      if(!words.length) {notify('Введите японское слово, которого ещё нет в колоде.');return;}
      void run();
      async function run() {
      const controller=new AbortController();
      generation=controller;
      const form=dialog.querySelector('form'), failure=[];
      let saved=0,drafts=0; const processed=new Set();
      form.innerHTML='<h2>Создание карточек</h2><p role="status" id="generated"></p><div class="pending" aria-hidden="true"></div><div class="row section">'+tag('Отменить','cancel-generation','','','type="button"')+'</div>';
      const summary=()=>'Создано '+saved+' из '+words.length+' · черновиков '+drafts+' · пропущено '+skipped+' · ошибок '+failure.length;
      const progress=()=>{form.querySelector('#generated').textContent=summary();};
      progress();
      let message='';
      try {
        await generateCards(words,data.get('preferred'),controller.signal,(row,word,error)=>{
          processed.add(word); if(error) {failure.push(word);message=error.message;}
          else {
            const fresh=makeCard(row,id);
            const cards=deckCards(id);
            const existing=cards.find(c=>c.draft&&core.inputKey(c.word)===word);
            const duplicate=cards.some(c=>c.id!==existing?.id&&(core.duplicateKey(c)===core.duplicateKey(fresh)||(row.draft&&core.inputKey(c.word)===word)));
            if(existing&&row.dictionary&&!duplicate) {
              for(const key of ['reading','readingRu','explanationTranslation','partOfSpeech'])if(!existing[key]&&fresh[key])existing[key]=fresh[key];
              if(!existing.word.includes('{')&&row.word.includes('{'))existing.word=row.word;
              existing.dictionary=row.dictionary;
              existing.draft=row.draft;
              changed();
              if(row.draft)drafts++;else saved++;
            }else if(existing&&row.draft&&completing) {
              for(const key of ['reading','readingRu','explanationTranslation'])if(!existing[key]&&fresh[key])existing[key]=fresh[key];
              if(!existing.word.includes('{')&&row.word.includes('{'))existing.word=row.word;
              changed();drafts++;message='Черновик сохранён. Доступные словарные данные добавлены.';
            }else if(duplicate||(existing&&row.draft))skipped++;
            else {
              if(existing)Object.assign(existing,row,{draft:false,readingRu:fresh.readingRu,explanationRu:fresh.explanationRu});
              else library.cards.push(fresh);
              saved++;if(row.draft)drafts++;changed();
            }
          }
          progress();
        },fallbackCard,(word,level)=>knownCard(word,level)??dictionaryCard(word,level));
      } catch(error) {message=controller.signal.aborted?'Генерация отменена.':error.message;}
      generation=null;
      if(page==='deck') render();
      const retry=words.filter(word=>failure.includes(word)||!processed.has(word));
      form.innerHTML='<h2>Создание карточек</h2><p>'+esc(summary())+'</p>'
        +(drafts?'<p class="muted">Черновики сохранены в колоде. Откройте «Заполнить карточку», чтобы добавить перевод и пример.</p>':'')
        +(message?'<p class="error">'+esc(message)+'</p>':'')
        +(retry.length?tag('Сохранить без ИИ','draft',id,'primary','type="button"')+' '+tag('Повторить для неудачных','retry',id,'','type="button"'):'')+' '+tag('Готово','close','','','type="button"');
      form.querySelector('[data-action=draft]')?.addEventListener('click',event=>{
        event.stopPropagation();
        try { saveDrafts(id,retry,data.get('preferred')); }
        catch(error) { notify(error.message); }
      });
      form.querySelector('[data-action=retry]')?.addEventListener('click',event=>{event.stopPropagation();addWords(id,retry.join('\n'),data.get('preferred'),completing);});
      }
    });
}
function download(filename,value,type) {
  const url=URL.createObjectURL(new Blob([value],{type}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function exportCsv(id) {
  openDialog('Скачать CSV','<label class="check"><input type="checkbox" name="brackets"> Фуригана в скобках</label>'+buttons('Скачать'),data=>{
    download('japanese-cards-'+stamp(Date.now())+'.csv',core.csv(deckCards(id),data.has('brackets')),'text/csv;charset=utf-8');
    dialog.close();
  });
}
document.querySelector('#import-file').addEventListener('change',async event=>{
  const file=event.target.files[0];event.target.value='';
  if(!file) return;
  try {
    importData=migrate(JSON.parse(await file.text()));
    openDialog('Импорт библиотеки','<p>Колоды · '+importData.decks.length+' · карточки · '+importData.cards.length+'</p><label class="field">Режим импорта'+select('mode',[
      ['merge','Слияние с текущей библиотекой'],['replace','Замена всей библиотеки']
    ],loadError?'replace':'merge')+'</label>'+buttons('Импортировать'),data=>{
      if(data.get('mode')==='replace') {
        confirm('Заменить библиотеку?', 'Текущие колоды и прогресс будут заменены данными из файла.',()=>{
          library=importData;loadError='';flush();go('home',null);notify('Библиотека импортирована');
        },'Заменить');
      } else {
        if(loadError) throw Error('Для восстановления выберите замену библиотеки.');
        library=merge(library,importData);commitDialog();go('home',null);notify('Библиотека импортирована');
      }
    });
  } catch(error) {notify(error.message);}
});
function start() {
  const queue=reviewable().map(c=>c.id);
  if (!queue.length) {go('study-setup');return;}
  session={queue,total:queue.length,log:[],revealed:false};
  resetAnswer();
  go('study');autoSpeak();
}
function autoSpeak() {
  if(deck().settings.auto&&session.queue.length){
    const current=card(session.queue[0]);
    speak(clean(current.word),'ja-JP',{reading:current.reading});
  }
}
function saveReview(c,value){
  const at=Date.now();
  const progress=review(c,value,at);
  (library.reviews??=[]).push({id:core.uuid(),cardId:c.id,at,grade:value});
  Object.assign(c,progress);
  if(c.deckId.startsWith('ready:')&&c.dictionary){
    const key=core.duplicateKey(c);
    for(const other of library.cards)if(other.deckId.startsWith('ready:')&&other.dictionary&&core.duplicateKey(other)===key)Object.assign(other,progress);
  }
  const today=stamp(at);
  if(!library.days.includes(today))library.days.push(today);
  changed();
}
function grade(value){
  if(!session.revealed)return;
  stopSpeech();
  const c=card(session.queue.shift());
  saveReview(c,value);
  session.log.push({grade:value,level:c.level});
  if(value===0)session.queue.push(c.id);
  if(!session.queue.length){go('result');return;}
  resetAnswer();
  render(true);window.scrollTo(0,0);autoSpeak();
}
function moveCard(offset){
  const index=(session.index??0)+offset;
  if(!session.preview||index<0||index>=session.total)return;
  stopSpeech();session.index=index;resetAnswer();
  if(history.state?.notebook)history.replaceState(historyEntry(),'');
  render(true);window.scrollTo(0,0);
}
function togglePlayback() {
  if(listen.playing) {pauseSequence();listen.playing=false;render();return;}
  const queue=listenable();
  listen.playing=true;render();
  playSequence(queue,listen.index,listen,deck().settings,index=>{
    listen.index=index;render();
  },()=>{
    if(page==='listen'){listen.playing=false;render();}
  });
}
function jump(value) {
  const active=listen.playing;
  pauseSequence();listen.playing=false;
  listen.index=Math.max(0,Math.min(listenable().length-1,value));render();
  if(active) togglePlayback();
}
const tools=setupTools({
  app,notify,go,
  onScore:(c,score)=>{
    c.bestSpeechScore=Math.max(c.bestSpeechScore??0,score);c.speechAttempts=(c.speechAttempts??0)+1;changed();
  },
  browseCard:({next,id})=>go(next,id)
});
const keyboard=setupKeyboard(app,{notify,send:text=>tools.transcribe(text)});
const tegaki=setupTegaki(app,{notify,base,listen:text=>tools.transcribe(text)});
const kanji=setupKanji(app,{base,speak:(sign,known,translation)=>tools.transcribe(sign,known,false,translation),open:(sign,group)=>go('kanji',deckId,true,sign?'/'+encodeURIComponent(sign):group?'#kanji-strokes-'+group:'')});
const reading=setupReading(app,{base,notify,open:id=>go('reading',deckId,true,id?'/'+id:'')});
const minna=setupMinna(app);
const firstCard=id=>deckCards(id).find(c=>!c.draft&&c.example);
function exampleTool(c){
  if(c)tools.transcribe(clean(c.example),c.example,true);
}
function practiceTool(c,kind){
  if(!c)return;
  const previous={next:page,id:deckId};
  go('dictation',c.deckId);
  tools.practice(c,kind,previous);
}
function leaveStudy(next,id=deckId) {
  const navigate=()=>go(next,id);
  if(page==='study'&&!session.preview&&session.queue.length){
    confirm('Выйти из подхода?','Прогресс по пройденным карточкам уже сохранён.',navigate,'Выйти');
  }else navigate();
}
const actions={
  'ready-deck':id=>void openReady(id),
  'my-data':()=>{
    toolsMenu.open=false;
    openDialog('Настройки сайта','<h3>Мои данные</h3><p>Колоды и прогресс хранятся в этом браузере. При смене телефона, браузера или адреса сайта данные сами не переносятся. При очистке данных сайта их можно потерять.</p><p>В копию входят карточки, история повторений и даты следующих повторов. CSV подходит для выгрузки слов. Для переноса прогресса используйте полную копию.</p><div class="row">'
      +tag('Скачать копию колод и прогресса','backup','','primary','type="button" '+(loadError?'disabled':''))
      +tag('Восстановить из копии','import','','','type="button"')
      +tag('Закрыть','close','','','type="button"')+'</div>',()=>{});
  },
  backup:()=>download('ohayoshechki-backup-'+stamp(Date.now())+'.json',JSON.stringify(library,null,2),'application/json'),
  'answer-mode':()=>{session.mode=session.mode==='typing'?'choice':'typing';render();if(session.mode==='typing')app.querySelector('[name=answer]')?.focus();},
  'choose-answer':id=>checkAnswer(session.options[Number(id)]),
  'retry-answer':()=>{session.revealed=false;session.match=null;session.mode='typing';render();app.querySelector('[name=answer]')?.focus();},
  'accept-answer':()=>{session.match=true;if(session.preview)creditAnswer();actions.reveal();},
  'previous-card':()=>moveCard(-1),
  'shuffle-deck':id=>{
    const ordered=orderedDeckCards(id);
    if(ordered.filter(item=>!item.draft).length<2)return;
    const ids=ordered.map(item=>item.id), shuffled=shuffleItems([...ids]);
    if(shuffled.every((item,index)=>item===ids[index]))shuffled.push(shuffled.shift());
    shuffledDecks.set(id,new Map(shuffled.map((item,index)=>[item,index])));
    if(page==='study'&&session.preview){
      const current=currentCard().id;
      stopSpeech();session.queue=orderedDeckCards(id).filter(item=>!item.draft).map(item=>item.id);
      session.index=session.queue.indexOf(current);session.total=session.queue.length;
      if(history.state?.notebook)history.replaceState(historyEntry(),'');
    }
    render();app.querySelector('[data-action=shuffle-deck]')?.focus();notify('Карточки перемешаны');
  },
  'open-card':id=>beginPreview(deckId,id),
  'manage-cards':id=>{
    dialog.close();
    go('deck',id);
    manageCards=true;
    render();
  },
  home:()=>leaveStudy('home',null),theme:()=>{library.theme=library.theme==='light'?'dark':'light';changed();render();},
  deck:id=>go('deck',id),study:id=>go('study-setup',id),listen:id=>go('listen',id),start,
  tts:()=>go('tts'),stt:()=>go('stt'),keyboard:()=>go('keyboard'),tegaki:()=>go('tegaki'),kanji:()=>go('kanji'),minna:()=>go('minna'),reading:()=>go('reading'),
  versions:()=>go('versions'),
  'example-tool':id=>exampleTool(card(id)),
  pronounce:id=>practiceTool(card(id),'pronounce'),
  dictate:id=>practiceTool(firstCard(id),'dictation'),
  new:()=>editDeck(),settings:id=>editDeck(library.decks.find(d=>d.id===id)),
  rename:id=>{
    const d=library.decks.find(item=>item.id===id);
    openDialog('Переименовать колоду','<label class="field">Название<input name="title" value="'+esc(d.title)+'" maxlength="100" required autofocus></label>'+buttons(),form=>{
      const title=form.get('title').trim();if(!title) throw Error('Введите название.');d.title=title;commitDialog();
    });
  },
  'playback-settings':id=>openDialog('Настройки воспроизведения',
    pronunciation().replace(/data-speech-setting="([^"]+)"/gu,'name="$1" data-speech-setting="$1"')+buttons(),data=>{
      saveSpeech({...Object.fromEntries(data),highlight:data.has('highlight'),scroll:data.has('scroll')});
      dialog.close();
    }),
  remove:id=>removeDeck(library.decks.find(d=>d.id===id)),
  close:()=>dismissForm?.(),add:id=>addWords(id),manual:id=>{if(id!==deckId) go('deck',id);editCard();},edit:id=>editCard(card(id)),
  'cancel-generation':()=>generation?.abort(),
  'complete-draft':id=>{
    const draft=card(id);
    if(draft?.draft)addWords(draft.deckId,clean(draft.word),draft.level,true);
  },
  'remove-card':id=>confirm('Удалить карточку?',clean(card(id).word),()=>{
    library.cards=library.cards.filter(c=>c.id!==id);openCards.delete(id);changed();render();
  }),
  reset:id=>confirm('Сбросить прогресс?',clean(card(id).word),()=>{
    Object.assign(card(id),core.initialProgress);changed();render();notify('Прогресс сброшен');
  },'Сбросить'),
  import:()=>{if(dialog.open)dialog.close();document.querySelector('#import-file').click();},csv:exportCsv,
  level:id=>{
    pauseSequence();
    if(page==='listen'){listen.index=0;listen.playing=false;}
    if(id==='all') selected.clear();else if(selected.has(id)) selected.delete(id);else selected.add(id);
    render();app.querySelector('[data-action=level][data-id="'+id+'"]')?.focus();
  },
  ruby:(_id,element)=>element.classList.toggle('revealed'),
  speak:(id,element)=>{
    if(page==='listen'&&listen.playing){pauseSequence();listen.playing=false;const button=app.querySelector('[data-action=play]');button.textContent='Воспроизвести';}
    const c=card(id),field=element.dataset.what;
    const lines=field==='example'?[...(element.closest('section')?.querySelectorAll('[data-example-sentence]')??[])]:[];
    const clearHighlight=()=>lines.forEach(line=>line.classList.remove('reading-now'));
    const russian=isRussianSpeech(field);
    speak(russian?c[field]:clean(c[field]),russian?'ru-RU':'ja-JP',{reading:field==='word'?c.reading:undefined},element,{onStep:(_item,index)=>{
      clearHighlight();
      if(speechSettings.highlight)lines[index]?.classList.add('reading-now');
    },onFinish:clearHighlight});
  },
  exit:()=>leaveStudy('deck'),
  reveal:()=>{session.revealed=true;render();app.querySelector('[data-action=next-card]')?.focus();},
  'next-card':()=>{if(session.preview)moveCard(1);else grade(session.match===false?1:2);},play:togglePlayback,step:id=>jump(listen.index+Number(id)),jump:id=>jump(Number(id))
};
app.addEventListener('submit',event=>{
  if(event.target.id!=='study-answer'||page!=='study'||session.revealed)return;
  event.preventDefault();
  checkAnswer(String(new FormData(event.target).get('answer')??''));
});
function closeToolsOutside(event){
  if(toolsMenu.open&&!toolsMenu.contains(event.target))toolsMenu.open=false;
}
document.addEventListener('pointerdown',closeToolsOutside,true);
document.addEventListener('click',closeToolsOutside,true);
document.addEventListener('click',event=>{
  const element=event.target.closest('[data-action]');
  if(!element) return;
  if(element.tagName==='A'&&(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey))return;
  event.preventDefault();
  const {action,id}=element.dataset;
  actions[action]?.(id,element);
});
dialog.addEventListener('cancel',event=>{
  event.preventDefault();
  dismissForm?.();
});
document.addEventListener('toggle',event=>{
  if(event.target.dataset?.card) {
    if (!event.target.isConnected) return;
    const {card:id}=event.target.dataset;
    if(event.target.open)openCards.add(id);
    else {openCards.delete(id);stopPlaybackWithin(event.target);}
  }
},true);
app.addEventListener('input',event=>{
  if(event.target.id==='deck-search'){deckQuery=event.target.value;results();}
  if(event.target.id==='card-search'){query=event.target.value;results();}
});
app.addEventListener('change',event=>{
  const {name,value}=event.target;
  if(name==='Сортировка'){sort=value;results();}
  if(name==='Статус'){filter=value;results();}
  if(name==='Режим'){listen.mode=value;jump(listen.index);}
});
document.addEventListener('keydown',event=>{
  if(event.repeat||dialog.open||event.altKey||event.ctrlKey||event.metaKey)return;
  if(event.key==='Escape'&&toolsMenu.open){
    event.preventDefault();toolsMenu.open=false;toolsMenu.querySelector('summary').focus();return;
  }
  if(event.key==='Enter'&&event.target.matches('[data-action=ruby]')){event.target.click();event.preventDefault();return;}
  if(page!=='study'||event.target.matches('input,textarea,select'))return;
  if(!session.revealed&&[' ','Enter'].includes(event.key)&&!event.target.closest('button:not([data-action=reveal])')){event.preventDefault();actions.reveal();}
  else if(session.revealed&&event.key==='Enter'&&!event.target.closest('button:not([data-action=next-card]),a')){event.preventDefault();actions['next-card']();}
  else if(event.code==='KeyS'){event.preventDefault();const b=app.querySelector('[data-action=speak][data-what=word]');if(b)b.click();else speak(clean(currentCard().word),'ja-JP',deck().settings);}
});
window.addEventListener('popstate',event=>{
  const entry=event.state;
  if(entry?.notebook&&libraryPages.has(entry.page)&&library.decks.some(item=>item.id===entry.deckId)){
    let next=entry.page;
    if(next==='study'||next==='result'){
      session=entry.session;
      if(!session||(next==='study'&&(!session.queue.length||!session.queue.every(id=>card(id)?.deckId===entry.deckId))))next='deck';
      else if(next==='study'&&session.preview)session.total=session.queue.length;
    }
    go(next,entry.deckId,false);return;
  }
  go(routedPage(),null,false);
});
const decoration=setupDecoration();
page=routedPage();
if(location.protocol!=='file:')history.replaceState(historyEntry(),'');
render();
showVersion(document.querySelector('#version-footer'));
showWhatsNew(openDialog);
if(!loadError && library.decks.length) changed();
