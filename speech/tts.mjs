import {clean} from '../core.mjs';
import {claimPlayback,primeAudioFromGesture,resetAudio,sharedAudio,stopPlayback} from './playback.mjs';
import {cachedJapaneseClip,cloudSpeechAvailable,getJapaneseClip} from './chirp.mjs';
import {preparedJapaneseClip} from './voicevox.mjs';

export function readLocal(key, fallback) {
  try { return JSON.parse(globalThis.localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
export function writeLocal(key,value) {
  try { globalThis.localStorage.setItem(key,JSON.stringify(value)); return true; }
  catch { return false; }
}
export const settingsKey='jp-speech.tts.settings.v1';
export const speechSettings={rate:1,rateRu:1,voice:'',voiceRu:'',pitch:1,volume:1,sentencePause:0.3,paragraphPause:0.8,highlight:false};
export const japaneseRateMinimum=0.2;
const limits={rate:[japaneseRateMinimum,2],rateRu:[0.5,2],pitch:[0.5,2],volume:[0,1],sentencePause:[0,2],paragraphPause:[0,3]};
export function configure(values) {
  for(const [key,value] of Object.entries(values??{})){
    if(limits[key]&&Number.isFinite(Number(value))){
      const [min,max]=limits[key];
      speechSettings[key]=Math.min(max,Math.max(min,Number(value)));
    }else if(['voice','voiceRu'].includes(key)&&typeof value==='string')speechSettings[key]=value;
    else if(key==='highlight'&&typeof value==='boolean')speechSettings[key]=value;
  }
}
export function initializeSpeech(legacy) {
  const stored=readLocal(settingsKey,null);
  configure(stored??legacy);
  const footer=globalThis.document?.querySelector('#version-footer');
  if(footer&&!footer.querySelector('[data-voicevox-credit]')){
    const credit=document.createElement('a');
    credit.dataset.voicevoxCredit='';
    credit.href='https://www.zunko.jp/con_ongen_kiyaku.html';
    credit.textContent='VOICEVOX:四国めたん';
    footer.append(credit);
  }
}
export function saveSpeech(values) {
  configure(values);
  return writeLocal(settingsKey,speechSettings);
}

const synth=globalThis.speechSynthesis;
const voiceListeners=new Set();
const noJapanese='Японская озвучка недоступна: добавьте японский голос в настройках телефона или браузера.';
const tapAgain='Браузер ждёт касания. Нажмите «Продолжить» или кнопку озвучки ещё раз.';
const browserSpeechAvailable=()=>Boolean(synth&&globalThis.SpeechSynthesisUtterance);
export const speechAvailable=(lang='ja-JP')=>browserSpeechAvailable()||(lang==='ja-JP'&&typeof document!=='undefined');
function japaneseVoiceRank(voice){
  const name=voice.name??'';
  const quality=/neural|natural|premium|enhanced|高品質|拡張/iu.test(name)?2:/^google\b/iu.test(name)?1:0;
  return quality*4+Number(voice.lang.toLowerCase()==='ja-jp')*2+Number(Boolean(voice.localService));
}
export const voices=prefix=>(synth?.getVoices()??[])
  .filter(voice=>voice.lang.toLowerCase().startsWith(prefix))
  .sort((a,b)=>prefix==='ja'?japaneseVoiceRank(b)-japaneseVoiceRank(a):Number(b.localService)-Number(a.localService));
export const voiceWarning=()=>browserSpeechAvailable()&&!voices('ja').length?'Если облачная озвучка недоступна, понадобится японский голос браузера.':'';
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

const isHandheld=()=>globalThis.matchMedia?.('(pointer: coarse)').matches||
  /Android|iPhone|iPad|iPod/u.test(globalThis.navigator?.userAgent??'')||
  (globalThis.navigator?.platform==='MacIntel'&&globalThis.navigator.maxTouchPoints>1);

function clear(job) {
  clearTimeout(job.timer);clearTimeout(job.pauseTimer);clearInterval(job.watchdog);clearTimeout(job.startTimer);
  job.retryBrowser=null;job.needsGesture=false;
  const cloud=job.cloud;
  job.cloud=null;
  if(cloud){
    cloud.abort.abort();
    if(cloud.audio)resetAudio(cloud.audio);
    if(cloud.url)URL.revokeObjectURL(cloud.url);
    job.button?.removeAttribute('aria-busy');
  }
  if(job.utterance){
    for(const name of ['onstart','onend','onerror','onboundary','onpause','onresume'])job.utterance[name]=null;
  }
  job.utterance=null;
}
function finish(job,completed) {
  if(active!==job)return;
  active=null;job.release?.();clear(job);
  job.button?.classList.remove('speaking');
  job.button?.removeAttribute('aria-pressed');
  job.onFinish?.(completed);
}
function cancelSpeech(job){
  const utterance=job.utterance;
  finish(job,false);
  if(utterance){synth.cancel();if(synth.paused)synth.resume();}
}
export const stopSpeech=stopPlayback;
export const pauseSequence=stopSpeech;
export const speechState=()=>active?.state??'idle';

export function playQueue(items,{start=0,only=false,button,onStep,onBoundary,onState,onFinish,rateScale=1,loop=()=>false,pauseBetween=()=>false}={}) {
  stopSpeech();
  if(!items.length){onFinish?.(false);return false;}
  if(!speechAvailable()){showError('В этом браузере недоступна озвучка.');onFinish?.(false);return false;}
  const job={id:++serial,items,index:start,chunk:0,offset:0,state:'playing',button,onFinish,onState};
  job.release=claimPlayback(()=>cancelSpeech(job),button);
  active=job;
  synth?.cancel();if(synth?.paused)synth.resume();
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
    const rateKey=lang==='ja-JP'?'rate':'rateRu';
    const rate=Math.max(limits[rateKey][0],speechSettings[rateKey]*rateScale);
    const advance=()=>{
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
    const waitForGesture=(retry=null)=>{
      if(!valid())return;
      job.retryBrowser=retry;job.needsGesture=true;job.state='paused';
      job.button?.removeAttribute('aria-busy');
      onState?.('paused');showError(tapAgain);
    };
    const speakWithBrowser=(preferLocal=false)=>{
    if(!valid()||job.state!=='playing')return;
    if(!browserSpeechAvailable()){finish(job,false);showError('Озвучка пока недоступна.');return;}
    const utterance=new SpeechSynthesisUtterance(item.chunks?.length===1&&lang==='ja-JP'&&item.reading?item.reading:text);
    utterance.lang=lang;
    const voiceList=voices(lang.slice(0,2));
    if(lang==='ja-JP'&&!voiceList.length&&synth.getVoices().length){
      finish(job,false);showError(noJapanese);return;
    }
    const selected=lang==='ja-JP'?speechSettings.voice:speechSettings.voiceRu;
    const eligible=preferLocal?voiceList.filter(v=>v.localService):voiceList;
    const voice=eligible.find(v=>v.voiceURI===selected)??eligible[0]??voiceList[0];
    if(voice)utterance.voice=voice;
    utterance.rate=rate;
    utterance.pitch=speechSettings.pitch;utterance.volume=speechSettings.volume;
    job.utterance=utterance;
    let started=false;
    utterance.onstart=()=>{started=true;clearTimeout(job.startTimer);};
    utterance.onboundary=event=>{
      if(valid()&&job.utterance===utterance&&event.name!=='sentence')onBoundary?.(job.offset+event.charIndex,event.charLength||0);
    };
    utterance.onend=()=>{
      if(!valid()||job.utterance!==utterance)return;
      advance();
    };
    utterance.onerror=event=>{
      if(!valid()||job.utterance!==utterance)return;
      if(event.error==='not-allowed'){
        clear(job);waitForGesture(()=>speakWithBrowser(preferLocal));return;
      }
      if(!['canceled','interrupted'].includes(event.error))showError(lang==='ja-JP'&&!voices('ja').length?noJapanese:'Озвучка прервана. Проверьте выбранный голос.');
      finish(job,false);
    };
    utterance.onpause=()=>clearTimeout(job.pauseTimer);
    job.watchdog=setInterval(()=>{
      if(!valid()||job.state!=='playing'||synth.paused)return;
      if(!started&&!synth.speaking){
        cancelSpeech(job);
        showError(lang==='ja-JP'&&!voices('ja').length?noJapanese:'Голос не начал воспроизведение. Проверьте выбранный голос.');
        return;
      }
      if(synth.speaking){synth.pause();synth.resume();}
    },10000);
    if(job.chunk===0&&!job.index&&isHandheld()){
      job.startTimer=setTimeout(()=>{
        if(!valid()||job.utterance!==utterance||job.state!=='playing')return;
        cancelSpeech(job);showError(lang!=='ja-JP'||voices('ja').length?'Голос не запустился. Нажмите «Озвучить» ещё раз.':noJapanese);
      },6500);
    }
    try{synth.speak(utterance);}catch{finish(job,false);showError('Не удалось запустить озвучку.');}
    };
    const reading=item.chunks?.length===1?item.reading:undefined;
    const prepared=lang==='ja-JP'&&typeof document!=='undefined'
      ?preparedJapaneseClip(text,reading,speechSettings.pitch):null;
    const knownLocalVoice=browserSpeechAvailable()&&voices('ja').some(voice=>voice.localService);
    const usePhoneVoice=isHandheld()&&knownLocalVoice;
    // Prefer the available on-device Japanese voice on phones before any async fetch.
    if(lang!=='ja-JP'||(!prepared&&(!cloudSpeechAvailable()||usePhoneVoice))){speakWithBrowser(usePhoneVoice);return;}
    const cloud={abort:new AbortController()};
    job.cloud=cloud;
    job.button?.setAttribute('aria-busy','true');
    const ownsClip=()=>valid()&&job.cloud===cloud;
    const fallback=()=>{
      if(!ownsClip())return;
      clear(job);speakWithBrowser();
    };
    cloud.resume=()=>{
      if(!ownsClip()||job.state!=='playing')return;
      if(cloud.failed){fallback();return;}
      if(cloud.audio)void cloud.audio.play().catch(error=>{
        if(!ownsClip()||job.state!=='playing')return;
        if(error.name==='NotAllowedError'){waitForGesture();return;}
        if(error.name!=='AbortError')fallback();
      });
    };
    const useClip=blob=>{
        if(!ownsClip())return;
        if(!prepared&&!blob){cloud.failed=true;cloud.resume();return;}
        const audio=sharedAudio();
        cloud.audio=audio;
        if(blob)cloud.url=URL.createObjectURL(blob);
        audio.controls=false;audio.preload='auto';
        audio.src=prepared??cloud.url;
        audio.playbackRate=prepared?rate:rate/Math.max(.25,rate);
        audio.volume=speechSettings.volume;
        const events={signal:cloud.abort.signal};
        audio.addEventListener('playing',()=>{if(ownsClip()&&!audio.paused)job.button?.removeAttribute('aria-busy');},events);
        audio.addEventListener('ended',()=>{if(ownsClip()&&audio.ended)advance();},events);
        audio.addEventListener('error',()=>{if(audio.error){cloud.failed=true;cloud.resume();}},events);
        cloud.resume();
    };
    // Prepared and cached clips play in the originating tap, not in a microtask.
    const cached=prepared?null:cachedJapaneseClip(text,reading,rate,speechSettings.pitch);
    if(prepared||cached){useClip(cached);return;}
    primeAudioFromGesture();
    void getJapaneseClip(text,reading,rate,speechSettings.pitch,cloud.abort.signal).then(useClip).catch(()=>{
      if(ownsClip()){cloud.failed=true;cloud.resume();}
    });
  };
  job.toggle=()=>{
    if(job.state==='playing'){
      job.state='paused';
      if(job.cloud){job.cloud.audio?.pause();}
      else if(job.utterance){
        synth.pause();
        job.pauseTimer=setTimeout(()=>{
          if(!valid()||job.state!=='paused')return;
          clear(job);job.chunk=0;job.offset=0;synth.cancel();if(synth.paused)synth.resume();
        },350);
      }else clear(job);
    }else{
      job.state='playing';
      job.needsGesture=false;
      clearTimeout(job.pauseTimer);
      const retry=job.retryBrowser;job.retryBrowser=null;
      if(retry)retry();
      else if(job.cloud)job.cloud.resume();
      else if(job.utterance)synth.resume();else step();
    }
    if(valid())onState?.(job.state);
  };
  onState?.('playing');step();
  return true;
}
export function toggleSpeech(){active?.toggle();}
export function speak(text,lang,settings={},button,callbacks={}){
  if(!text)return Promise.resolve(true);
  if(button&&active?.button===button){
    if(active.needsGesture){active.toggle();return active.completion??Promise.resolve(true);}
    stopSpeech();return Promise.resolve(false);
  }
  const completion=new Promise(resolve=>playQueue(sentences(text).map(item=>({...item,lang,reading:item.text===text?settings.reading:undefined})),{
    button,onStep:callbacks.onStep,onBoundary:callbacks.onBoundary,rateScale:settings.rateScale??1,onFinish:ok=>{callbacks.onFinish?.(ok);resolve(ok);}
  }));
  if(button&&active?.button===button)active.completion=completion;
  return completion;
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
      parts.forEach((part,j)=>items.push({...part,lang,reading:field===0&&part.text===clean(text)?c.reading:undefined,cardIndex:i,first:field===0&&j===0,paragraphEnd:field===fields.length-1&&j===parts.length-1}));
    });
  }
  playQueue(items,{onStep:item=>{if(item.first)onCard(item.cardIndex);},onFinish});
}
