import test from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './dist/demo.mjs';
import {generateCards} from './dist/generate.mjs';
import {migrate} from './dist/core.mjs';
import {annotate} from './dist/speech/furigana.mjs';
import kuromoji from 'kuromoji';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {kanjiQuery,unicodeKanji} from './dist/kanji.mjs';
import {recognizeTegaki} from './server/tegaki.mjs';
import {fallbackCard,knownCard} from './dist/card-fallback.mjs';
import {japaneseSpeechPayload,synthesizeJapanese} from './server/japanese-speech.mjs';
import {learning} from './server/learning.mjs';
import {finishRomaji,physicalSymbols,stepRomaji} from './dist/romaji.mjs';
import {parseLessons,groupLessons,gradeAnswers,japaneseWords,alignReading,passage,topics} from './dist/reading-model.mjs';
import {assembleWave,unpackWave} from './scripts/reading-audio.mjs';

test('all 40 direct reading lessons have original material, valid keys and searchable topics',async()=>{
  const lessons=(await Promise.all(['basic','advanced'].map(async name=>
    parseLessons(await readFile(new URL('./dist/reading-data/'+name+'.txt',import.meta.url),'utf8'))))).flat();
  assert.equal(lessons.length,40);
  assert.equal(new Set(lessons.map(lesson=>lesson.id)).size,40);
  assert.deepEqual(groupLessons(lessons,{group:'level'}).map(([level,set])=>[level,set.length]),
    [['N5',8],['N4',7],['N3',9],['N2',8],['N1',8]]);
  assert.deepEqual(groupLessons(lessons,{group:'topic'}).map(([id])=>id),Object.keys(topics));
  for(const lesson of lessons){
    assert.match(await readFile(new URL('./dist/reading/'+lesson.id+'/index.html',import.meta.url),'utf8'),/data-action="reading"/u);
    assert.ok(lesson.body.join('').length>60);
    assert.ok(passage(lesson.body).items.length>=3);
    assert.equal(lesson.questions.length,5);
    for(const question of lesson.questions){
      assert.equal(new Set(question.answers).size,4);
      assert.ok(question.evidence?.includes(question.answers[question.answer]),lesson.id+' '+question.prompt);
    }
    const checked=gradeAnswers(lesson.questions,lesson.questions.map(q=>q.answer));
    assert.ok(checked.every(q=>q.correct));
    assert.equal(gradeAnswers(lesson.questions,[]).filter(q=>q.correct).length,0);
  }
  const selected=groupLessons(lessons,{group:'topic',level:'N2',topic:'housing'});
  assert.deepEqual(selected.map(([key,set])=>[key,set.map(lesson=>lesson.id)]),[['housing',['window-insulation']]]);
  assert.equal(passage(lessons.find(lesson=>lesson.id==='bakery-order').body).paragraphs[0].speaker,'客');
});
test('reading comparison ignores punctuation and distinguishes omissions, substitutions, and additions',()=>{
  assert.deepEqual(japaneseWords('猫、犬。'),['猫','犬']);
  assert.deepEqual(alignReading(['猫','犬','鳥'],['猫','馬']).map(step=>step.kind).sort(),['match','missing','replace']);
  assert.deepEqual(alignReading(['猫'],['ネコ','犬'],['ねこ'],['ねこ','いぬ']).map(step=>step.kind),['match','added']);
});
test('reading WAV cues follow exact PCM duration and inserted silence',()=>{
  const wav=Buffer.alloc(44+4800);
  wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write('data',36);wav.writeUInt32LE(4800,40);
  const {audio,cues}=assembleWave([wav,wav],.2);
  assert.deepEqual(cues,[[0,.1],[.3,.4]]);
  assert.equal(unpackWave(audio).pcm.length,19200);
});

test('romaji preserves incomplete syllables and follows the reference at boundaries',()=>{
  const type=text=>{
    let output='',pending='';
    for(const char of text){
      if(/[a-z]/iu.test(char)){
        const next=stepRomaji(pending,char);
        output+=next.output;pending=next.pending;
      }else{
        output+=finishRomaji(pending)+(physicalSymbols[char]??char);pending='';
      }
    }
    return output+pending;
  };
  for(const [input,expected] of [['ka','か'],['shi','し'],['kka','っか'],['KKA','ッカ'],
    ['n','n'],['nn','nn'],["n'","ん'"],['nya','にゃ'],['nnya','んにゃ'],['nnna','んな'],
    ['kanpai','かんぱい'],['n ','ん '],['nn\n','ん\n'],['ky ','ky '],['ka-.,!?','かー。、!・']]){
    assert.equal(type(input),expected,input);
  }
});
import {sharedAudio} from './dist/speech/playback.mjs';

const utterances=[];
globalThis.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
let availableVoices=[];
globalThis.speechSynthesis={getVoices:()=>availableVoices,addEventListener(){},cancel(){},pause(){},resume(){},speak(value){utterances.push(value);}};
const tts=await import('./dist/speech/tts.mjs');
const {makeMinnaPlayer}=await import('./dist/minna-player.mjs');
const engines=[];
globalThis.isSecureContext=true;
globalThis.SpeechRecognition=class {
  constructor(){engines.push(this);}
  start(){this.onstart?.();}
  stop(){this.onend?.();}
  abort(){}
};
const stt=await import('./dist/speech/stt.mjs');

test('Japanese text splits at sentence and paragraph boundaries without losing emoji or Latin text',()=>{
  const parts=tts.sentences('猫です。A😊！\n\n'+('漢'.repeat(460))+'。');
  assert.equal(parts.length,3);
  assert.equal(parts[1].text,'A😊！');
  assert.equal(parts[1].paragraphEnd,true);
  assert.equal(parts[2].chunks.join(''),parts[2].text);
  assert.ok(parts[2].chunks.every(x=>Array.from(x).length<=200));
});
test('one speech queue, default voice fallback and independent rates',async()=>{
  tts.configure({rate:0.7,rateRu:1.3});
  let stopped=0,completed=0;
  tts.playQueue(tts.sentences('猫です。鳥です。'),{onFinish:ok=>{if(!ok)stopped++;}});
  const old=utterances.at(-1),late=old.onend;
  tts.playQueue([{text:'Кошка',lang:'ru-RU'}],{onFinish:ok=>{if(ok)completed++;}});
  assert.equal(stopped,1);
  assert.equal(old.rate,0.7);
  const next=utterances.at(-1);
  assert.equal(next.rate,1.3);
  late();
  assert.equal(utterances.at(-1),next);
  next.onend();
  assert.equal(completed,1);
  assert.equal(tts.speechState(),'idle');
});
test('Japanese reading pauses between lines and can loop or repeat one sentence',()=>{
  const items=tts.sentences('猫です。\n鳥です。');
  try{
    tts.playQueue(items,{loop:()=>true,pauseBetween:()=>true});
    const first=utterances.at(-1);
    first.onend();
    assert.equal(tts.speechState(),'paused');
    assert.equal(utterances.at(-1),first);
    tts.toggleSpeech();
    assert.equal(utterances.at(-1).text,'鳥です。');
    utterances.at(-1).onend();
    tts.toggleSpeech();
    assert.equal(utterances.at(-1).text,'猫です。');
    tts.playQueue(items,{start:1,only:true,loop:()=>true,pauseBetween:()=>true});
    utterances.at(-1).onend();
    assert.equal(tts.speechState(),'idle');
  }finally{tts.stopSpeech();}
});
test('Japanese pronunciation can use a rate below half speed',()=>{
  const previous=tts.speechSettings.rate;
  try{
    tts.configure({rate:0.1});
    tts.playQueue([{text:'ゆっくり',lang:'ja-JP'}]);
    assert.equal(utterances.at(-1).rate,0.2);
  }finally{tts.stopSpeech();tts.configure({rate:previous});}
});
test('Japanese synthesis prefers enhanced Japanese voices over legacy system voices',()=>{
  const legacy={name:'Microsoft Haruka Desktop',lang:'ja-JP',voiceURI:'legacy',localService:true};
  const natural={name:'Microsoft Nanami Online (Natural)',lang:'ja-JP',voiceURI:'natural',localService:false};
  const english={name:'English Natural',lang:'en-US',voiceURI:'en',localService:false};
  try{
    availableVoices=[legacy,english,natural];
    tts.playQueue([{text:'おはよう。'}]);
    assert.equal(utterances.at(-1).voice,natural);
    availableVoices=[english];
    const total=utterances.length;
    tts.playQueue([{text:'おはよう。'}]);
    assert.equal(utterances.length,total);
  }finally{availableVoices=[];tts.stopSpeech();}
});
test('the same media session cancels late Chirp results and preserves playback controls',async t=>{
  class Media extends EventTarget {
    paused=true;
    log=[];
    play(){this.paused=false;this.log.push(this.src);this.dispatchEvent(new Event('playing'));return Promise.resolve();}
    pause(){this.paused=true;this.dispatchEvent(new Event('pause'));}
    getAttribute(name){return name==='src'?this.src||null:null;}
    removeAttribute(){this.src='';}
    setAttribute(){}
    remove(){}
    load(){}
  }
  const media=new Media(), pending=[];
  t.mock.method(globalThis,'fetch',(_url,options)=>new Promise(resolve=>pending.push({options,resolve})));
  globalThis.document={createElement:()=>media};
  t.after(()=>{tts.stopSpeech();delete globalThis.document;});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const mp3=()=>new Response(new Uint8Array([0x49,0x44,0x33]),{headers:{'Content-Type':'audio/mpeg'}});
  tts.playQueue(tts.sentences('鳥です。'));
  const player=makeMinnaPlayer(sharedAudio());
  const button={setAttribute(){}},status={},slot={append(audio){assert.equal(audio,media);}};
  player.play({url:'/ready.mp3',title:'Lesson',button,status,slot});
  assert.equal(pending[0].options.signal.aborted,true);
  pending[0].resolve(mp3());await flush();
  assert.match(media.log[0],/^data:audio\/wav;base64,/u);
  assert.deepEqual(media.log.slice(1),['/ready.mp3']);
  tts.playQueue(tts.sentences('猫です。'));
  assert.equal(media.src,'');
  tts.toggleSpeech();
  pending[1].resolve(mp3());await flush();
  assert.equal(media.log.length,2);
  tts.toggleSpeech();
  assert.match(media.log.at(-1),/^blob:/u);
  tts.toggleSpeech();assert.equal(media.paused,true);
  tts.toggleSpeech();assert.equal(media.paused,false);
  tts.stopSpeech();assert.equal(media.src,'');
  const count=utterances.length;
  tts.playQueue(tts.sentences('日本語です。'));
  pending[2].resolve(new Response(null,{status:502}));await flush();
  assert.equal(utterances.length,count+1);
  assert.equal(utterances.at(-1).text,'日本語です。');
  tts.playQueue(tts.sentences('おはよう。'));
  tts.stopSpeech();
  pending[3].resolve(mp3());await flush();
  assert.equal(media.src,'');
});
test('the Chirp endpoint uses Japanese Yomigana, bounds input and returns MP3',async()=>{
  const voice='ja-JP-Chirp3-HD-Aoede';
  const expected=japaneseSpeechPayload({text:'日',reading:'ひ',rate:0.2},voice);
  assert.equal(expected.audioConfig.speakingRate,.25);
  assert.equal(expected.input.customPronunciations.pronunciations[0].pronunciation,'ひ');
  assert.match(japaneseSpeechPayload({text:'猫 & 犬',pitch:1.3},voice).input.ssml,/猫 &amp; 犬/u);
  assert.equal(japaneseSpeechPayload({text:'日'.repeat(501)},voice),null);
  const request=(origin='https://example.com')=>new Request('https://example.com/api/japanese-speech',{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({text:'日',reading:'ひ',rate:.2})
  });
  assert.equal((await synthesizeJapanese(request('https://other.example'),{})).status,403);
  assert.equal((await synthesizeJapanese(request(),{})).headers.get('X-Japanese-Speech'),'unconfigured');
  const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const key=Buffer.from(await crypto.subtle.exportKey('pkcs8',pair.privateKey)).toString('base64');
  const env={GOOGLE_TTS_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:'fixture@example.com',private_key:key})};
  const response=await synthesizeJapanese(request(),env,async(url,options)=>{
    if(url.includes('oauth2')){
      assert.equal(options.body.get('assertion').split('.').length,3);
      return Response.json({access_token:'fixture',expires_in:3600});
    }
    assert.equal(options.headers.Authorization,'Bearer fixture');
    assert.deepEqual(JSON.parse(options.body),expected);
    return Response.json({audioContent:btoa('ID3')});
  });
  assert.equal(response.headers.get('Content-Type'),'audio/mpeg');
  assert.equal(await response.text(),'ID3');
});
test('the site dictionary annotates Japanese words and preserves kana, line breaks and emoji',async()=>{
  const dicPath=fileURLToPath(new URL('./dist/vendor/kuromoji/dict/',import.meta.url));
  const tokenizer=await new Promise((resolve,reject)=>kuromoji.builder({dicPath}).build((error,engine)=>error?reject(error):resolve(engine)));
  const text='学校へ行きます。\r\n日本語を読む😊';
  const tokens=annotate(tokenizer,text);
  assert.equal(tokens.map(token=>token.base).join(''),text);
  assert.ok(tokens.some(({base,reading})=>base==='学校'&&reading==='がっこう'));
  assert.ok(tokens.some(({base,reading})=>base==='行'&&reading==='い'));
  assert.ok(tokens.some(({base,reading})=>base==='日本語'&&reading==='にほんご'));
  const names='𠮷田さんと髙橋さんは東京へ行きます。';
  const marked=annotate(tokenizer,names);
  assert.equal(marked.map(token=>token.base).join(''),names);
  assert.ok(marked.some(({base,reading})=>base==='𠮷田'&&reading==='よしだ'));
  assert.ok(marked.some(({base,reading})=>base==='髙橋'&&reading==='たかはし'));
  for(const [text,base,reading] of [
    ['五月三日に出発します。','三日','みっか'],['三日間、学校に行きます。','三日間','みっかかん'],
    ['三日月が見えます。','三日月','みかづき']
  ]){
    const tokens=annotate(tokenizer,text);
    assert.equal(tokens.map(token=>token.base).join(''),text);
    assert.ok(tokens.some(token=>token.base===base&&token.reading===reading),text);
  }
  const thirteen=annotate(tokenizer,'十三日');
  assert.equal(thirteen.map(token=>token.reading??token.base).join(''),'じゅうさんにち');
});
test('learning endpoints return aligned translation and generated card data',async()=>{
  const request=(tool,data)=>new Request('https://example.test/api/learning/'+tool,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const env={GEMINI_API_KEY:'fixture'};
  const mock=async(_url,options)=>{
    assert.equal(options.headers['x-goog-api-key'],'fixture');
    const input=JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
    const result=Array.isArray(input)?['Сегодня воскресенье.','Завтра понедельник.']:{cards:[demo[0]]};
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(result)}]}}]});
  };
  const lines=['今日は日曜日です。','明日は月曜日です。'];
  assert.equal((await learning(request('translation',{lines}),{})).status,503);
  assert.deepEqual(await (await learning(request('translation',{lines}),env,mock)).json(),
    ['Сегодня воскресенье.','Завтра понедельник.']);
  assert.equal((await learning(request('translation',{lines:['猫']}),env,mock)).status,502);
  assert.deepEqual(await (await learning(request('card',{word:'食べる',level:'N5'}),env,mock)).json(),{cards:[demo[0]]});
});
test('continuous recognition emits each final fragment once',()=>{
  const finals=[],updates=[];
  const ok=stt.record({onState(){},onFinal:value=>finals.push(value),onInterim:value=>updates.push(value),onError(){},onLevel:null});
  assert.equal(ok,true);
  const engine=engines.at(-1);
  const result=(text,isFinal)=>Object.assign([{transcript:text}],{isFinal});
  engine.onresult({resultIndex:0,results:[result('東京',true),result('です',false)]});
  engine.onresult({resultIndex:0,results:[result('東京',true),result('です',true)]});
  assert.deepEqual(finals,['東京','です']);
  assert.ok(updates.includes('です'));
  stt.stopRecognition();
  assert.equal(stt.recognitionState(),'idle');
});
test('denied permission and missing microphone end the recognition session',()=>{
  for(const code of ['not-allowed','audio-capture','network']){
    const errors=[];
    stt.record({onState(){},onFinal(){},onInterim(){},onError:(reason,message)=>errors.push([reason,message]),onLevel:null});
    engines.at(-1).onerror({error:code});
    assert.equal(errors[0][0],code);
    assert.ok(errors[0][1]);
    assert.equal(stt.recognitionState(),'idle');
  }
});
test('dictation installs and uses the device Japanese pack',async()=>{
  const Recognition=globalThis.SpeechRecognition;
  const states=[];
  Recognition.available=async options=>{
    assert.deepEqual(options,{langs:['ja-JP'],processLocally:true});
    return 'downloadable';
  };
  Recognition.install=async()=>true;
  try{
    stt.record({preferLocal:true,onState:state=>states.push(state),onFinal(){},onInterim(){},onError:assert.fail});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(engines.at(-1).processLocally,true);
    assert.equal(engines.at(-1).lang,'ja-JP');
    assert.deepEqual(states,['preparing','recording']);
  }finally{
    delete Recognition.available;delete Recognition.install;stt.stopRecognition({immediate:true});
  }
});
test('a failed local speech engine hands off to the browser service once',async()=>{
  const Recognition=globalThis.SpeechRecognition;
  Recognition.available=async()=> 'available';
  const errors=[];
  try{
    stt.record({preferLocal:true,onState(){},onFinal(){},onInterim(){},onError:code=>errors.push(code)});
    await new Promise(resolve=>setImmediate(resolve));
    const local=engines.at(-1);
    assert.equal(local.processLocally,true);
    local.onerror({error:'network'});
    const fallback=engines.at(-1);
    assert.notEqual(fallback,local);
    assert.ok(!fallback.processLocally);
    fallback.onerror({error:'network'});
    assert.deepEqual(errors,['network']);
    assert.equal(stt.recognitionState(),'idle');
  }finally{delete Recognition.available;stt.stopRecognition({immediate:true});}
});
test('tegaki forwards the original strokes and returns five single Japanese signs in order',async()=>{
  const strokes=[[[20,40,90],[100,101,100]],[[40,40],[20,80]]];
  const request=data=>new Request('https://example.test/api/tegaki',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  let calls=0;
  const upstream=async(url,options)=>{
    calls++;
    assert.equal(new URL(url).searchParams.get('itc'),'ja-t-i0-handwrit');
    assert.deepEqual(JSON.parse(options.body),{options:'enable_pre_space',requests:[{
      writing_guide:{writing_area_width:400,writing_area_height:400},ink:strokes,language:'ja'
    }]});
    return Response.json(['SUCCESS',[['id',['日','~','に','ニ','日本','','日','a','本','ー','大']]]]);
  };
  const response=await recognizeTegaki(request({width:400,height:400,strokes}),upstream);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),['日','に','ニ','本','ー']);
  const empty=await recognizeTegaki(request({width:400,height:400,strokes:[]}),upstream);
  assert.equal(empty.status,400);
  assert.equal(calls,1);
  const cross=[[[58,130,204,269,338],[181,180,181,181,179]],[[199,201,202,201,201],[66,135,202,270,340]]];
  const offline=await recognizeTegaki(request({width:400,height:400,strokes:cross}),()=>{throw Error();});
  assert.equal(offline.status,200);
  assert.ok((await offline.json()).includes('十'));
});
test('kana comparison normalizes katakana and accepts the expected kanji',()=>{
  assert.equal(stt.compareSpeech('学校','がっこう','ガッコウ！').score,1);
  assert.deepEqual(stt.compareSpeech('学校','がっこう','学校').approximate,true);
  assert.equal(stt.compareSpeech('学校','がっこう','学校').label,'Похоже');
});
test('generation honors the learner-selected level and retains automatic mode',async()=>{
  globalThis.LanguageModel={availability:async()=> 'available',create:async()=>({prompt:async()=>JSON.stringify({cards:[{...demo[0],level:'N3'}]}),destroy(){}})};
  for(const [preferred,expected] of [['N5','N5'],['mixed','N3']]){
    await generateCards(['食べる'],preferred,new AbortController().signal,(card,word,error)=>{
      assert.equal(error,null);assert.equal(card.level,expected);
    });
  }
});
test('card creation saves ready entries and editable drafts without a language model',async()=>{
  const model=globalThis.LanguageModel;
  globalThis.LanguageModel={availability:async()=> 'unavailable'};
  const rows=[];
  try{
    await generateCards(['学校','カメラ'], 'N4', new AbortController().signal,(row,word,error)=>{
      assert.equal(error,null);rows.push(row);
    },fallbackCard);
    assert.equal(rows[0].word,'{学校|がっこう}');
    assert.equal(rows[0].level,'N4');
    assert.equal(rows[1].word,'カメラ');
    assert.equal(rows[1].reading,'かめら');
    assert.equal(rows[1].level,'N4');
    assert.equal(rows[1].draft,true);
  }finally{globalThis.LanguageModel=model;}
});
test('automatic creation uses a ready card before checking a language model',async()=>{
  const model=globalThis.LanguageModel;
  let availabilityChecks=0;
  globalThis.LanguageModel={availability:async()=>{availabilityChecks++;return 'unavailable';}};
  try{
    await generateCards(['学校'],'N4',new AbortController().signal,(row,word,error)=>{
      assert.equal(error,null);
      assert.equal(row.word,'{学校|がっこう}');
      assert.equal(row.level,'N4');
      assert.ok(row.exampleTranslation);
    },fallbackCard,knownCard);
    assert.equal(availabilityChecks,0);
  }finally{globalThis.LanguageModel=model;}
});
test('a statically hosted site saves drafts and skips repeated calls to a missing card API',async()=>{
  const {window,fetch,LanguageModel}=globalThis;
  let requests=0;
  globalThis.window={};
  globalThis.LanguageModel=undefined;
  globalThis.fetch=async()=>{requests++;return new Response(null,{status:404});};
  try{
    const rows=[];
    await generateCards(['カメラ','テレビ'],'N4',new AbortController().signal,(row,_word,error)=>{
      assert.equal(error,null);rows.push(row);
    },async()=>null,knownCard);
    assert.deepEqual(rows.map(({word,level,draft})=>({word,level,draft})),[
      {word:'カメラ',level:'N4',draft:true},{word:'テレビ',level:'N4',draft:true}
    ]);
    assert.equal(requests,1);
  }finally{Object.assign(globalThis,{window,fetch,LanguageModel});}
});
test('kanji catalog groups real strokes and accepts only one known Japanese sign',async()=>{
  const data=async name=>JSON.parse(await readFile(new URL('./dist/kanji-data/'+name+'.json',import.meta.url),'utf8'));
  const groups=await data('catalog');
  const known=new Set(Array.from(Object.values(groups).join('')));
  assert.deepEqual(kanjiQuery(' 日 ',known),{sign:'日'});
  for(const invalid of ['', '日文','あ','𠮷'])assert.ok(kanjiQuery(invalid,known).message);
  assert.equal(unicodeKanji('日'),'U+65E5');
  for(const [sign,count] of [['日',4],['文',4],['三',3]]){
    const card=(await data((sign.codePointAt(0)>>8).toString(16)))[sign];
    assert.equal(card.strokes.length,count);
    assert.equal(card.count,count);
    assert.ok(groups[count].includes(sign));
  }
  assert.equal((await data('200'))['𠀋'].strokes,undefined);
});
test('pronunciation scores survive loading without affecting intervals',()=>{
  const restored=migrate({decks:[{id:'d',title:'Тест'}],cards:[{...demo[0],id:'c',deckId:'d',bestSpeechScore:0.9,speechAttempts:2,interval:8,reps:2}]});
  assert.equal(restored.cards[0].bestSpeechScore,0.9);
  assert.equal(restored.cards[0].speechAttempts,2);
  assert.equal(restored.cards[0].interval,8);
});
