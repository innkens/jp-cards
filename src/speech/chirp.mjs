const cache=new Map();
const configurationRetryMs=60000;
let retryAfter=0;
export const cloudSpeechAvailable=()=>Date.now()>=retryAfter&&typeof document!=='undefined';
const clipKey=(text,reading,rate,pitch)=>JSON.stringify({text,reading,rate,pitch});
export const cachedJapaneseClip=(...args)=>cache.get(clipKey(...args));
export async function getJapaneseClip(text,reading,rate,pitch,signal) {
  if(signal.aborted)return null;
  const key=clipKey(text,reading,rate,pitch);
  if(cache.has(key))return cache.get(key);
  if(!cloudSpeechAvailable())return null;
  // Older mobile Safari lacks AbortSignal.any/timeout. Relay cancellation explicitly.
  const request=new AbortController();
  const abort=()=>request.abort();
  signal.addEventListener('abort',abort,{once:true});
  const timeout=setTimeout(abort,8500);
  try {
    const response=await fetch('/api/japanese-speech',{
      method:'POST',headers:{'Content-Type':'application/json'},body:key,signal:request.signal
    });
    if(response.status===503&&response.headers.get('X-Japanese-Speech')==='unconfigured'){
      retryAfter=Date.now()+configurationRetryMs;
    }
    if(!response.ok)return null;
    const blob=await response.blob();
    if(signal.aborted||request.signal.aborted||!blob.type.toLowerCase().startsWith('audio/mpeg')||!blob.size)return null;
    if(cache.size>=32)cache.delete(cache.keys().next().value);
    cache.set(key,blob);
    return blob;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort',abort);
  }
}
