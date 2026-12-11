import {demo} from './demo.mjs';

export const levels = ['N5','N4','N3','N2','N1'];
export const defaults = {ruby:'default', voice:'', rate:1, rateRu:1, auto:false, translation:false};
export const fields = ['word','reading','level','partOfSpeech','explanation','explanationKana','explanationTranslation','example','exampleTranslation'];
export const initialProgress = {ease:2.5,interval:0,reps:0,lapses:0,dueAt:null,lastGrade:null};
export const storageKey = 'jp-cards.v3';

const rubyPattern = /\{([^{}|]*)\|([^{}|]*)\}/gu;
const han = /\p{Script=Han}/u;
const hira = /^[\p{Script=Hiragana}ー・]+$/u;

export function tokenize(input) {
  return input.split(/(\*\*[^*]+\*\*)/gu).flatMap(segment => {
    const bold = segment.startsWith('**') && segment.endsWith('**') && segment.length > 4;
    const value = bold ? segment.slice(2,-2) : segment;
    const tokens = [];
    const plain = text => text.replace(/[{}*]/gu,'').split('|')[0];
    let offset = 0;
    for (const match of value.matchAll(rubyPattern)) {
      if (match.index > offset) tokens.push({base:plain(value.slice(offset,match.index)),bold});
      const [,base,reading] = match;
      tokens.push({base,bold,reading:han.test(base) && !/[\d\p{Script=Latin}]/u.test(base) && hira.test(reading) ? reading : ''});
      offset = match.index + match[0].length;
    }
    if (offset < value.length) tokens.push({base:plain(value.slice(offset)),bold});
    return tokens;
  });
}
export const clean = (text, brackets=false) => tokenize(text).map(t => t.base + (brackets && t.reading ? '('+t.reading+')' : '')).join('');
export const missingRuby = text => tokenize(text).some(t => han.test(t.base) && !t.reading);
export const rubyFields = ['word','explanation','example'];

const table = {};
for (const [source,target] of [
  ['あいうえお','а и у э о'],['かきくけこ','ка ки ку кэ ко'],['さしすせそ','са си су сэ со'],
  ['たちつてと','та ти цу тэ то'],['なにぬねの','на ни ну нэ но'],['はひふへほ','ха хи фу хэ хо'],
  ['まみむめも','ма ми му мэ мо'],['やゆよ','я ю ё'],['らりるれろ','ра ри ру рэ ро'],
  ['わをん','ва о н'],['がぎぐげご','га ги гу гэ го'],['ざじずぜぞ','дза дзи дзу дзэ дзо'],
  ['だぢづでど','да дзи дзу дэ до'],['ばびぶべぼ','ба би бу бэ бо'],['ぱぴぷぺぽ','па пи пу пэ по'],
  ['ぁぃぅぇぉゔ','а и у э о ву']
]) [...source].forEach((kana,i) => table[kana]=target.split(' ')[i]);
for (const [kana,stem] of Object.entries({'き':'к','ぎ':'г','し':'с','じ':'дз','ち':'т','ぢ':'дз','に':'н','ひ':'х','び':'б','ぴ':'п','み':'м','り':'р'})) {
  for (const [small,vowel] of Object.entries({'ゃ':'я','ゅ':'ю','ょ':'ё','ぇ':'е'})) table[kana+small]=stem+vowel;
}
Object.assign(table,{'てぃ':'ти','でぃ':'ди','ふぁ':'фа','ふぃ':'фи','ふぇ':'фэ','ふぉ':'фо','うぃ':'уи','うぇ':'уэ','うぉ':'уо','とぅ':'ту'});
export function kanaToRu(value) {
  const kana = value.normalize('NFKC').replace(/[ァ-ヶ]/gu, char => String.fromCharCode(char.charCodeAt(0)-96))
    .replace(/こんにちは|こんばんは/gu, word => word.slice(0,-1)+'わ')
    .replace(/(?<!\p{Script=Hiragana})[はへ](?!\p{Script=Hiragana})/gu, char => char==='は'?'わ':'え');
  let doubled = false;
  let result = '';
  for (let i=0;i<kana.length;i++) {
    const char = kana[i];
    if (char==='っ') { doubled=true; continue; }
    if (char==='ー') continue;
    const pair = table[kana.slice(i,i+2)];
    const sound = pair ?? table[char] ?? ({'。':'.','、':',','！':'!','？':'?'}[char] ?? char);
    if (pair) i++;
    result += (doubled ? (/^[кгстдзнхбпмрфвц]/u.exec(sound)?.[0] ?? '') : '') + sound;
    doubled=false;
  }
  return result.replace(/(?<=[оё])у/gu,'').replace(/(?<=э)и/gu,'');
}

export function day(now=Date.now(), offset=0) {
  const date = new Date(now);
  date.setHours(0,0,0,0);
  date.setDate(date.getDate()+offset);
  return +date;
}
export function review(card, grade, now=Date.now()) {
  const {interval,reps,lapses} = card;
  const ease = Math.max(1.3,card.ease+([-0.2,-0.15,0,0.15][grade]));
  if (grade===0) return {lastGrade:grade,reps:0,lapses:lapses+1,ease,interval:0,dueAt:now+600000};
  const next = grade===1 ? Math.max(1,Math.round(interval*1.2))
    : grade===2 ? (reps<2 ? [3,6][reps] : Math.max(interval+1,Math.round(interval*ease)))
    : (reps<2 ? [4,8][reps] : Math.max(interval+2,Math.round(interval*ease*1.3)));
  return {lastGrade:grade,reps:reps+1,lapses,ease,interval:next,dueAt:day(now,next)};
}
export const due = (card,now=Date.now()) => card.dueAt!==null && card.dueAt<day(now,1);
export const isNew = card => card.lastGrade===null && card.reps===0 && card.lapses===0 && card.dueAt===null;
export const learned = card => card.reps>0 && card.lastGrade!==1;
export const status = card => card.draft?'Черновик':isNew(card)?'Новое':card.lastGrade===1?'Трудно':due(card)?'К повторению':learned(card)?'Выучено':'Трудно';
export const inputKey = value => clean(value).normalize('NFKC').trim().replace(/\s+/gu,' ');
export const duplicateKey = card => inputKey(card.word)+'\n'+inputKey(card.reading);
export const uuid = () => crypto.randomUUID();
export const makeDeck = (title,level) => ({id:uuid(),title,level,createdAt:Date.now(),settings:{...defaults}});
export const makeCard = (row,deckId) => ({...row,...initialProgress,id:uuid(),deckId,createdAt:Date.now(),readingRu:kanaToRu(row.reading),explanationRu:kanaToRu(row.explanationKana)});

export function validateCard(row, dictionary=false) {
  const required=dictionary?['word','reading','explanationTranslation']:fields;
  if (!row || fields.some(field=>typeof row[field]!=='string') || required.some(field=>!row[field].trim()) || !levels.includes(row.level)) throw Error(dictionary?'Заполните слово, чтение и перевод.':'Заполните все поля карточки.');
  if (rubyFields.some(field=>missingRuby(row[field]))) throw Error('Похоже, у кандзи нет чтения.');
  if ([row.word,row.explanation,row.example].some(text=>/\p{Script=Latin}/u.test(text))) throw Error('Используйте японскую письменность в японских полях.');
  if (![row.reading,row.explanationKana].filter(text=>!dictionary||text).every(text=>/^[\p{Script=Hiragana}\p{Script=Katakana}\p{Punctuation}\sー]+$/u.test(text))) throw Error('Запишите чтение и объяснение каной.');
  if (row.example&&!/\*\*[^*]+\*\*/u.test(row.example)) throw Error('Выделите слово в примере двойными звёздочками.');
  return row;
}

export function migrate(value) {
  if (!value || typeof value!=='object' || !Array.isArray(value.decks) || (value.cards!==undefined && !Array.isArray(value.cards)) || (value.version!==undefined && ![1,2,3].includes(value.version))) throw Error('Этот файл не похож на резервную копию библиотеки.');
  const ids = new Set();
  const decks = value.decks.map(deck => {
    if (!deck || typeof deck.id!=='string' || !deck.id || ids.has(deck.id) || typeof (deck.title??deck.name)!=='string' || !(deck.title??deck.name).trim()) throw Error('Некорректная колода в резервной копии.');
    ids.add(deck.id);
    return {id:deck.id,title:deck.title??deck.name,level:levels.includes(deck.level)?deck.level:'mixed',createdAt:deck.createdAt??Date.now(),settings:{...defaults,...deck.settings}};
  });
  const cardIds = new Set();
  const cards = (value.cards ?? value.decks.flatMap(deck => {
    if (deck.cards!==undefined && !Array.isArray(deck.cards)) throw Error('Некорректный список карточек.');
    return (deck.cards??[]).map(card=>({...card,deckId:deck.id}));
  })).map(card => {
    if (!card || typeof card.id!=='string' || !card.id || cardIds.has(card.id) || !ids.has(card.deckId) || typeof card.word!=='string' || !card.word.trim()) throw Error('Некорректная карточка или неизвестная колода.');
    cardIds.add(card.id);
    const row=Object.fromEntries(fields.map(field=>[field,typeof card[field]==='string'?card[field]:'']));
    const progress={...card.progress,...card};
    const date=progress.dueAt==null?null:(typeof progress.dueAt==='number'?progress.dueAt:Date.parse(progress.dueAt));
    const number=(key,fallback)=>typeof progress[key]==='number' && Number.isFinite(progress[key]) && progress[key]>=0 ? progress[key]:fallback;
    return {...row,id:card.id,deckId:card.deckId,createdAt:card.createdAt??Date.now(),...(card.draft===true?{draft:true}:{}),
      ...(typeof card.dictionary==='string'&&card.dictionary?{dictionary:card.dictionary}:{}),...(card.simple===true?{simple:true}:{}),
      ...(Number.isFinite(card.bestSpeechScore)?{bestSpeechScore:Math.max(0,Math.min(1,card.bestSpeechScore))}:{}),
      ...(Number.isFinite(card.speechAttempts)?{speechAttempts:Math.max(0,Math.floor(card.speechAttempts))}:{}),
      level:levels.includes(row.level)?row.level:(decks.find(d=>d.id===card.deckId).level==='mixed'?'N5':decks.find(d=>d.id===card.deckId).level),
      readingRu:typeof card.readingRu==='string'?card.readingRu:kanaToRu(row.reading),explanationRu:typeof card.explanationRu==='string'?card.explanationRu:kanaToRu(row.explanationKana),
      dueAt:Number.isFinite(date)?date:null,ease:Math.max(1.3,number('ease',2.5)),interval:number('interval',0),reps:Math.floor(number('reps',0)),lapses:Math.floor(number('lapses',0)),
      lastGrade:[0,1,2,3].includes(progress.lastGrade)?progress.lastGrade:({'Повторить':0,'Знаю':2,again:0,know:2}[progress.lastGrade]??null)};
  });
  const obsolete=new Set();
  for(const deck of decks){
    if(deck.title!=='Демо-колода N5'||deck.level!=='N5')continue;
    const members=cards.filter(card=>card.deckId===deck.id);
    const keys=new Set(members.map(duplicateKey));
    if(!demo.every(sample=>keys.has(duplicateKey(sample))))continue;
    const untouched=members.length===demo.length&&members.every(card=>
      !card.draft&&!card.dictionary&&!card.speechAttempts&&!card.bestSpeechScore&&
      Object.keys(initialProgress).every(key=>card[key]===initialProgress[key])&&
      demo.some(sample=>fields.every(key=>sample[key]===card[key])));
    if(untouched)obsolete.add(deck.id);
    else deck.title='Японский N5';
  }
  return {version:3,decks:decks.filter(deck=>!obsolete.has(deck.id)),cards:cards.filter(card=>!obsolete.has(card.deckId)),
    ...(Array.isArray(value.reviews)?{reviews:value.reviews.filter(event=>event&&typeof event.id==='string'&&typeof event.cardId==='string'&&Number.isFinite(event.at)&&[0,1,2,3].includes(event.grade)).map(({id,cardId,at,grade})=>({id,cardId,at,grade}))}:{}),
    days:Array.isArray(value.days)?value.days.filter(x=>typeof x==='string'):[],theme:value.theme==='dark'?'dark':'light'};
}
export function merge(current, incoming) {
  const decks = new Map(current.decks.map(d=>[d.id,d]));
  const cards = new Map(current.cards.map(c=>[c.id,c]));
  for (const deck of incoming.decks) if (!decks.has(deck.id)) decks.set(deck.id,deck);
  const currentReviews=current.reviews??[], incomingReviews=incoming.reviews??[];
  const latest=events=>{
    const result=new Map();
    for(const {cardId,at} of events)if(at>(result.get(cardId)??0))result.set(cardId,at);
    return result;
  };
  const currentDates=latest(currentReviews), incomingDates=latest(incomingReviews);
  for(const card of incoming.cards){
    const existing=cards.get(card.id);
    if(!existing){cards.set(card.id,card);continue;}
    if((isNew(existing)&&!isNew(card))||(incomingDates.get(card.id)??0)>(currentDates.get(card.id)??0)){
      cards.set(card.id,{...existing,...Object.fromEntries(Object.keys(initialProgress).map(key=>[key,card[key]]))});
    }
  }
  const reviews=[...new Map([...incomingReviews,...currentReviews].map(event=>[event.id,event])).values()];
  return {...current,decks:[...decks.values()],cards:[...cards.values()],days:[...new Set([...current.days,...incoming.days])],
    ...(reviews.length?{reviews}:{})};
}

const csvCell = value => '"'+String(value??'').replace(/"/gu,'""')+'"';
export const csv = (cards,brackets) => '\uFEFFword;reading;reading_ru;level;part_of_speech;explanation;explanation_ru;explanation_translation;example;example_translation;status;due\r\n'+cards.map(c=>[
  clean(c.word,brackets),c.reading,c.readingRu,c.level,c.partOfSpeech,clean(c.explanation,brackets),c.explanationRu,c.explanationTranslation,clean(c.example,brackets),c.exampleTranslation,status(c),c.dueAt==null?'':new Date(c.dueAt).toISOString()
].map(csvCell).join(';')).join('\r\n');
