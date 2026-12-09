import {clean} from '../core.mjs';

export function readLocal(key, fallback) {
  try { return JSON.parse(globalThis.localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
export function writeLocal(key,value) {
  try { globalThis.localStorage.setItem(key,JSON.stringify(value)); return true; }
  catch { return false; }
}
export const settingsKey='jp-speech.tts.settings.v1';
export const speechSettings={rate:1,rateRu:1,voice:'',voiceRu:'',pitch:1,volume:1,sentencePause:0.3,paragraphPause:0.8,highlight:true,scroll:true};
export const japaneseRateMinimum=0.2;
const limits={rate:[japaneseRateMinimum,2],rateRu:[0.5,2],pitch:[0.5,2],volume:[0,1],sentencePause:[0,2],paragraphPause:[0,3]};
export function configure(values) {
  for(const [key,value] of Object.entries(values??{})){
    if(limits[key]&&Number.isFinite(Number(value))){
      const [min,max]=limits[key];
      speechSettings[key]=Math.min(max,Math.max(min,Number(value)));
    }else if(['voice','voiceRu'].includes(key)&&typeof value==='string')speechSettings[key]=value;
    else if(['highlight','scroll'].includes(key)&&typeof value==='boolean')speechSettings[key]=value;
  }
}
export function initializeSpeech(legacy) {
  const stored=readLocal(settingsKey,null);
  configure(stored??legacy);
}
export function saveSpeech(values) {
  configure(values);
  return writeLocal(settingsKey,speechSettings);
}

const synth=globalThis.speechSynthesis;
const voiceListeners=new Set();
const noJapanese='В браузере нет японского голоса. Добавьте японский голос в настройках системы.';
export const speechAvailable=()=>Boolean(synth&&globalThis.SpeechSynthesisUtterance);
function japaneseVoiceRank(voice){
  const name=voice.name??'';
  const quality=/neural|natural|premium|enhanced|高品質|拡張/iu.test(name)?2:/^google\b/iu.test(name)?1:0;
  return quality*4+Number(voice.lang.toLowerCase()==='ja-jp')*2+Number(Boolean(voice.localService));
}
export const voices=prefix=>(synth?.getVoices()??[])
  .filter(voice=>voice.lang.toLowerCase().startsWith(prefix))
  .sort((a,b)=>prefix==='ja'?japaneseVoiceRank(b)-japaneseVoiceRank(a):Number(b.localService)-Number(a.localService));
export const voiceWarning=()=>speechAvailable()&&!voices('ja').length?noJapanese:'';
export const onVoices=callback=>{voiceListeners.add(callback);return ()=>voiceListeners.delete(callback);};
synth?.addEventListener('voiceschanged',()=>voiceListeners.forEach(callback=>callback()));
let showError=()=>{},active=null,serial=0;
export const setSpeechError=callback=>{showError=callback;};

export function sentences(text) {
  const output=[];
  const blocks=text.split(/\r?\n[\t ]*\r?\n+/u);
  for(const block of blocks){
    const parts=block.match(/[^。！？!?\r\n]+[。！？!?]*|[。！？!?]+/gu)??[];
    const first=output.length;
    for(const part of parts){
      let chars=Array.from(part.trim());
      const chunks=[];
      while(chars.length>200){
        let cut=chars.slice(0,200).findLastIndex(c=>/[、，,；;\s]/u.test(c))+1;
        if(cut<35)cut=200;
        chunks.push(chars.slice(0,cut).join(''));
        chars=chars.slice(cut);
      }
      if(chars.length)chunks.push(chars.join(''));
      if(chunks.length)output.push({text:chunks.join(''),chunks,paragraphEnd:false});
    }
    if(output.length>first)output.at(-1).paragraphEnd=true;
  }
  return output;
}

function clear(job) {
  clearTimeout(job.timer);clearTimeout(job.pauseTimer);clearInterval(job.watchdog);
  if(job.utterance){
    for(const name of ['onend','onerror','onboundary','onpause','onresume'])job.utterance[name]=null;
  }
  job.utterance=null;
}
function finish(job,completed) {
  if(active!==job)return;
  active=null;clear(job);
  job.button?.classList.remove('speaking');
  job.button?.removeAttribute('aria-pressed');
  job.onFinish?.(completed);
}
export function stopSpeech(){
  const job=active;
  if(job){finish(job,false);synth?.cancel();if(synth?.paused)synth.resume();}
}
export const pauseSequence=stopSpeech;
export const speechState=()=>active?.state??'idle';

export function playQueue(items,{start=0,only=false,button,onStep,onBoundary,onState,onFinish,rateScale=1,loop=()=>false,pauseBetween=()=>false}={}) {
  stopSpeech();
  if(!items.length){onFinish?.(false);return false;}
  if(!speechAvailable()){showError('В этом браузере недоступна озвучка.');onFinish?.(false);return false;}
  const job={id:++serial,items,index:start,chunk:0,offset:0,state:'playing',button,onFinish,onState};
  active=job;synth.cancel();if(synth.paused)synth.resume();
  button?.classList.add('speaking');button?.setAttribute('aria-pressed','true');
  const valid=()=>active?.id===job.id;
  const step=()=>{
    if(!valid()||job.state!=='playing')return;
    clear(job);
    const item=items[job.index];
    if(!item){finish(job,true);return;}
    if(job.chunk===0)onStep?.(item,job.index,items.length);
    if(!valid())return;
    const text=item.chunks?.[job.chunk]??item.text;
    const lang=item.lang??'ja-JP';
    const utterance=new SpeechSynthesisUtterance(text);
    utterance.lang=lang;
    const voiceList=voices(lang.slice(0,2));
    if(lang==='ja-JP'&&!voiceList.length&&synth.getVoices().length){
      finish(job,false);showError(noJapanese);return;
    }
    const selected=lang==='ja-JP'?speechSettings.voice:speechSettings.voiceRu;
    const voice=voiceList.find(v=>v.voiceURI===selected)??voiceList[0];
    if(voice)utterance.voice=voice;
    const rateKey=lang==='ja-JP'?'rate':'rateRu';
    utterance.rate=Math.max(limits[rateKey][0],speechSettings[rateKey]*rateScale);
    utterance.pitch=speechSettings.pitch;utterance.volume=speechSettings.volume;
    job.utterance=utterance;
    utterance.onboundary=event=>{
      if(valid()&&job.utterance===utterance&&event.name!=='sentence')onBoundary?.(job.offset+event.charIndex,event.charLength||0);
    };
    utterance.onend=()=>{
      if(!valid()||job.utterance!==utterance)return;
      clear(job);
      if(job.chunk+1<(item.chunks?.length??1)){job.chunk++;job.offset+=text.length;step();return;}
      const last=job.index+1>=items.length;
      if(only||(last&&!loop())){finish(job,true);return;}
      job.index=last?0:job.index+1;job.chunk=0;job.offset=0;
      if(pauseBetween()){
        job.state='paused';onState?.('paused');return;
      }
      const delay=item.paragraphEnd?speechSettings.paragraphPause:speechSettings.sentencePause;
      job.timer=setTimeout(step,(item.pause??delay)*1000);
    };
    utterance.onerror=event=>{
      if(!valid()||job.utterance!==utterance)return;
      if(!['canceled','interrupted'].includes(event.error))showError(lang==='ja-JP'&&!voices('ja').length?noJapanese:'Озвучка прервана. Проверьте выбранный голос.');
      finish(job,false);
    };
    utterance.onpause=()=>clearTimeout(job.pauseTimer);
    job.watchdog=setInterval(()=>{if(valid()&&job.state==='playing'&&synth.speaking&&!synth.paused){synth.pause();synth.resume();}},10000);
    try{synth.speak(utterance);}catch{finish(job,false);showError('Не удалось запустить озвучку.');}
  };
  job.toggle=()=>{
    if(job.state==='playing'){
      job.state='paused';
      if(job.utterance){
        synth.pause();
        job.pauseTimer=setTimeout(()=>{
          if(!valid()||job.state!=='paused')return;
          clear(job);job.chunk=0;job.offset=0;synth.cancel();if(synth.paused)synth.resume();
        },350);
      }else clear(job);
    }else{
      job.state='playing';
      clearTimeout(job.pauseTimer);
      if(job.utterance)synth.resume();else step();
    }
    if(valid())onState?.(job.state);
  };
  onState?.('playing');step();
  return true;
}
export function toggleSpeech(){active?.toggle();}
export function speak(text,lang,settings={},button,callbacks={}){
  if(!text)return Promise.resolve(true);
  if(button&&active?.button===button){stopSpeech();return Promise.resolve(false);}
  return new Promise(resolve=>playQueue(sentences(text).map(item=>({...item,lang})),{
    button,onStep:callbacks.onStep,onBoundary:callbacks.onBoundary,rateScale:settings.rateScale??1,onFinish:ok=>{callbacks.onFinish?.(ok);resolve(ok);}
  }));
}
export function playSequence(cards,index,options,_settings,onCard,onFinish){
  const items=[];
  for(let i=index;i<cards.length;i++){
    const c=cards[i];
    const fields=[[c.word,'ja-JP']];
    if(options.mode!=='word'){
      fields.push([c.explanation,'ja-JP']);
      if(options.mode==='translation')fields.push([c.explanationTranslation,'ru-RU']);
      fields.push([c.example,'ja-JP']);
    }
    fields.forEach(([text,lang],field)=>{
      const parts=sentences(clean(text));
      parts.forEach((part,j)=>items.push({...part,lang,cardIndex:i,first:field===0&&j===0,paragraphEnd:field===fields.length-1&&j===parts.length-1}));
    });
  }
  playQueue(items,{onStep:item=>{if(item.first)onCard(item.cardIndex);},onFinish});
}
