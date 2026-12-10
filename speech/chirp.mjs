const cache=new Map();
const configurationRetryMs=60000;
let retryAfter=0;
export const cloudSpeechAvailable=()=>Date.now()>=retryAfter&&typeof document!=='undefined';
export async function getJapaneseClip(text,reading,rate,pitch,signal) {
  if(signal.aborted)return null;
  const input={text,reading,rate,pitch};
  const key=JSON.stringify(input);
  if(cache.has(key))return cache.get(key);
  if(!cloudSpeechAvailable())return null;
  const response=await fetch('/api/japanese-speech',{
    method:'POST',headers:{'Content-Type':'application/json'},body:key,
    signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])
  });
  if(response.status===503&&response.headers.get('X-Japanese-Speech')==='unconfigured'){
    retryAfter=Date.now()+configurationRetryMs;
  }
  if(!response.ok)return null;
  const blob=await response.blob();
  if(signal.aborted||blob.type!=='audio/mpeg'||!blob.size)return null;
  if(cache.size>=32)cache.delete(cache.keys().next().value);
  cache.set(key,blob);
  return blob;
}
