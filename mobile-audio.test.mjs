import assert from 'node:assert/strict';
import {test} from 'node:test';
let tapped=false,strict=false,localVoice=false,coarse=false,fetchCalls=0,unconfigured=false,blockBrowser=false;
const played=[];
const tap=fn=>{tapped=true;try{return fn();}finally{tapped=false;}};
class MockAudio extends EventTarget{
  paused=true;ended=false;src='';currentTime=0;
  setAttribute(){}
  getAttribute(name){return name==='src'?this.src||null:null;}
  removeAttribute(name){if(name==='src')this.src='';}
  load(){}
  remove(){}
  pause(){this.paused=true;}
  play(){
    played.push({url:this.src,tapped});
    if(strict&&!tapped)return Promise.reject(new DOMException('tap required','NotAllowedError'));
    this.paused=false;return Promise.resolve();
  }
}
const audio=new MockAudio();
globalThis.document={createElement:()=>audio};
globalThis.matchMedia=()=>({matches:coarse});
Object.defineProperty(globalThis.navigator,'userActivation',{value:{get isActive(){return tapped;}},configurable:true});
const utterances=[];
globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
globalThis.speechSynthesis={
  addEventListener(){},cancel(){},resume(){},pause(){},
  getVoices(){return localVoice?[{name:'ja',lang:'ja-JP',voiceURI:'test',localService:true}]:[];},
  speak(u){utterances.push({u,tapped});if(blockBrowser&&!tapped){queueMicrotask(()=>u.onerror?.({error:'not-allowed'}));return;}u.onstart?.();}
};
globalThis.fetch=async (_path, options)=>{
  fetchCalls++;
  assert.equal(options.signal.aborted,false);
  if(unconfigured)return new Response(null,{status:503,headers:{'x-japanese-speech':'unconfigured'}});
  return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'audio/mpeg'}});
};
const T=await import('./src/speech/tts.mjs');
const button=()=>({classList:{add(){},remove(){}},setAttribute(){},removeAttribute(){}});
const state=[];
T.setSpeechError(s=>state.push(s));
const tick=()=>new Promise(r=>setImmediate(r));
function ended(){audio.ended=true;audio.dispatchEvent(new Event('ended'));audio.ended=false;}
function reset(){T.stopSpeech();played.length=0;state.length=0;fetchCalls=0;strict=false;localVoice=false;coarse=false;unconfigured=false;blockBrowser=false;utterances.length=0;}

test('prepared VOICEVOX starts during the original tap without fetch',async()=>{
  reset();strict=true;
  const result=tap(()=>T.speak('こんにちは。','ja-JP',{},button()));
  assert.equal(played.length,1);assert.equal(played[0].tapped,true);
  assert.match(played[0].url,/konnichiwa\.wav$/);
  assert.equal(fetchCalls,0);ended();assert.equal(await result,true);
});
test('a blocked fetched clip can resume on a new tap without another network request',async()=>{
  reset();strict=true;
  const b=button(), result=tap(()=>T.speak('明日は雨が降ります。','ja-JP',{},b));
  await tick();assert.equal(fetchCalls,1);assert.equal(T.speechState(),'paused');
  assert.match(state[0],/касания/);
  assert.equal(tap(()=>T.speak('明日は雨が降ります。','ja-JP',{},b)),result);
  assert.equal(played.at(-1).tapped,true);assert.equal(fetchCalls,1);
  ended();assert.equal(await result,true);
});
test('local Japanese phone voice runs synchronously without sending text to the server',async()=>{
  reset();coarse=true;localVoice=true;blockBrowser=true;
  const result=tap(()=>T.speak('今日は晴れです。','ja-JP',{},button()));
  assert.equal(fetchCalls,0);assert.deepEqual(utterances.map(({u,tapped})=>[u.lang,tapped]),[['ja-JP',true]]);
  utterances[0].u.onend?.();assert.equal(await result,true);
});
test('unconfigured server and a gesture-blocked browser fallback can recover on the next tap',async()=>{
  reset();unconfigured=true;blockBrowser=true;
  const origAny=AbortSignal.any,origTimeout=AbortSignal.timeout;
  AbortSignal.any=AbortSignal.timeout=undefined;
  try{
    const b=button(), result=tap(()=>T.speak('昨日の授業はどうでしたか。','ja-JP',{},b));
    await tick();assert.equal(fetchCalls,1);assert.equal(T.speechState(),'paused');
    assert.match(state[0],/касания/);
    assert.equal(tap(()=>T.speak('昨日の授業はどうでしたか。','ja-JP',{},b)),result);
    assert.equal(utterances.at(-1).tapped,true);utterances.at(-1).u.onend?.();assert.equal(await result,true);
  }finally{AbortSignal.any=origAny;AbortSignal.timeout=origTimeout;T.stopSpeech();}
});
