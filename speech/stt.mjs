import {withDeadline} from '../deadline.mjs';

const Recognition=globalThis.SpeechRecognition??globalThis.webkitSpeechRecognition;
export const recognitionAvailable=()=>Boolean(Recognition);
let active=null;
export const recognitionState=()=>active?'recording':'idle';
export function stopRecognition({discard=false,immediate=false}={}){
  const session=active;
  if(!session)return;
  session.wanted=false;clearTimeout(session.restart);
  if(immediate||!session.engine){session.dispose(discard);return;}
  session.onState('processing');
  try{session.engine.stop();}catch{session.dispose(discard);}
  if(active===session)session.fallback=setTimeout(()=>session.dispose(discard),1500);
}
const errors={
 'not-allowed':'Доступ к микрофону запрещён. Разрешите его в настройках сайта и попробуйте снова.',
 'service-not-allowed':'Браузер запретил сервис распознавания. Проверьте разрешение на микрофон или откройте сайт в отдельной вкладке Chrome или Edge.',
 'network':'Сервис распознавания браузера недоступен. Откройте сайт в актуальном Chrome с японским языковым пакетом.',
 'audio-capture':'Микрофон не найден.',
 'no-speech':'Ничего не услышали. Попробуйте ещё раз ближе к микрофону.'
};
export function record({onState,onFinal,onInterim,onLevel,onError,onEnd,preferLocal=false}){
  stopRecognition({discard:true,immediate:true});
  if(!globalThis.isSecureContext){onError('insecure','Для записи нужен HTTPS.');return false;}
  if(!Recognition){onError('unsupported','Браузер не поддерживает распознавание речи. Откройте сайт в Chrome или Edge.');return false;}
  const session={wanted:true,engine:null,onState,local:false,finals:0,emptyRestarts:0,controller:new AbortController()};
  active=session;
  const valid=()=>active===session;
  session.dispose=(discard=false)=>{
    if(!valid())return;
    active=null;session.controller.abort();clearTimeout(session.restart);clearTimeout(session.fallback);
    clearTimeout(session.startTimer);clearInterval(session.meter);
    const engine=session.engine;
    if(engine){
      engine.onresult=null;engine.onerror=null;engine.onend=null;engine.onstart=null;
      try{engine.abort();}catch{}
    }
    session.stream?.getTracks().forEach(track=>track.stop());
    session.audio?.close().catch(()=>{});
    onInterim('');onLevel?.(0);onState('idle');if(!discard)onEnd?.();
  };
  const start=()=>{
    if(!valid()||!session.wanted)return;
    let engine;
    try{engine=new Recognition();}catch{onError('start','Не удалось запустить микрофон.');session.dispose();return;}
    const committed=new Set();
    session.engine=engine;
    engine.lang='ja-JP';engine.continuous=true;engine.interimResults=true;engine.maxAlternatives=1;
    if(session.local)engine.processLocally=true;
    engine.onstart=()=>{
      if(!valid()||session.engine!==engine)return;
      clearTimeout(session.startTimer);
      onState('recording');startMeter();
    };
    engine.onresult=event=>{
      if(!valid()||session.engine!==engine)return;
      clearTimeout(session.startTimer);
      for(let i=event.resultIndex;i<event.results.length;i++){
        const result=event.results[i];
        if(result.isFinal&&!committed.has(i)){
          committed.add(i);session.finals++;session.emptyRestarts=0;onFinal(result[0].transcript);
        }
      }
      if(valid())onInterim(Array.from(event.results).filter(result=>!result.isFinal).map(result=>result[0].transcript).join(''));
    };
    engine.onerror=event=>{
      if(!valid()||session.engine!==engine||event.error==='aborted')return;
      clearTimeout(session.startTimer);
      if(session.local&&['language-not-supported','network','service-not-allowed'].includes(event.error)){
        session.local=false;session.engine=null;engine.onend=null;
        try{engine.abort();}catch{}
        onState('preparing');start();return;
      }
      onError(event.error,errors[event.error]??'Не удалось распознать речь.');
      if(event.error!=='no-speech'){session.wanted=false;session.dispose();}
    };
    engine.onend=()=>{
      if(!valid()||session.engine!==engine)return;
      clearTimeout(session.startTimer);
      session.engine=null;onInterim('');
      if(session.wanted){
        session.emptyRestarts=committed.size?0:session.emptyRestarts+1;
        if(session.emptyRestarts<3){session.restart=setTimeout(start,400);return;}
        onError('no-speech',errors['no-speech']);
      }
      session.dispose();
    };
    session.startTimer=setTimeout(()=>{
      if(!valid()||session.engine!==engine)return;
      onError('start-timeout','Микрофон не запустился. Проверьте, не ожидает ли браузер разрешения, и попробуйте снова.');
      session.dispose();
    },9000);
    try{engine.start();}catch{onError('start','Не удалось запустить микрофон.');session.dispose();}
  };
  function startMeter(){
    if(onLevel&&!session.audio&&globalThis.AudioContext&&globalThis.navigator?.mediaDevices?.getUserMedia){
      const audio=new AudioContext();
      session.audio=audio;audio.resume().catch(()=>{});
      navigator.mediaDevices.getUserMedia({audio:true}).then(stream=>{
        if(!valid()){stream.getTracks().forEach(track=>track.stop());return;}
        session.stream=stream;
        const analyser=audio.createAnalyser();
        analyser.fftSize=512;audio.createMediaStreamSource(stream).connect(analyser);
        const samples=new Uint8Array(analyser.fftSize);
        session.meter=setInterval(()=>{
          analyser.getByteTimeDomainData(samples);
          const rms=Math.sqrt(samples.reduce((sum,value)=>sum+((value-128)/128)**2,0)/samples.length);
          onLevel(Math.min(1,rms*4));
        },85);
      }).catch(()=>{});
    }
  }
  onState('preparing');
  if(preferLocal&&typeof Recognition.available==='function'){
    const options={langs:['ja-JP'],processLocally:true};
    void (async()=>{
      try{
        const state=await withDeadline(1800,session.controller.signal,()=>Recognition.available(options));
        if(!valid())return;
        session.local=state==='available';
        if(['downloadable','downloading'].includes(state)&&typeof Recognition.install==='function'){
          session.local=await withDeadline(12000,session.controller.signal,()=>Recognition.install(options));
        }
      }catch{}
      start();
    })();
  }else start();
  return valid();
}
export const normalizeJapanese=text=>text.normalize('NFKC').replace(/[ァ-ヶ]/gu,c=>String.fromCharCode(c.charCodeAt(0)-96)).replace(/[\p{P}\p{Z}\s]/gu,'');
export function compareSpeech(expected,reading,heard){
  const raw=normalizeJapanese(heard), target=normalizeJapanese(reading||expected), original=normalizeJapanese(expected);
  const approximate=/\p{Script=Han}/u.test(raw);
  const mapped=raw===original?target:raw;
  const a=Array.from(target),b=Array.from(mapped);
  const matrix=Array.from({length:a.length+1},(_,i)=>Array.from({length:b.length+1},(_,j)=>i?j?0:i:j));
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)matrix[i][j]=Math.min(matrix[i-1][j]+1,matrix[i][j-1]+1,matrix[i-1][j-1]+Number(a[i-1]!==b[j-1]));
  const score=1-matrix[a.length][b.length]/Math.max(1,a.length,b.length);
  const alignment=[];
  let i=a.length,j=b.length;
  while(i||j){
    if(i&&j&&matrix[i][j]===matrix[i-1][j-1]+Number(a[i-1]!==b[j-1])){alignment.push({expected:a[--i],heard:b[--j],match:a[i]===b[j]});}
    else if(i&&matrix[i][j]===matrix[i-1][j]+1)alignment.push({expected:a[--i],heard:'',match:false});
    else alignment.push({expected:'',heard:b[--j],match:false});
  }
  return {score,approximate,alignment:alignment.reverse(),label:score>=0.85?'Похоже':score>=0.6?'Почти':'Не разобрали'};
}
