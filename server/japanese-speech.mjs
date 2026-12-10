const voicePattern=/^ja-JP-Chirp3-HD-[A-Za-z]+$/u;
const kana=/^\^?[\p{Script=Hiragana}\p{Script=Katakana}ー]+(?:![\p{Script=Hiragana}\p{Script=Katakana}ー]*)?$/u;
const oauthUrl='https://oauth2.googleapis.com/token';
const encoder=new TextEncoder();
const clamp=(value,min,max)=>typeof value==='number'&&Number.isFinite(value)?Math.min(max,Math.max(min,value)):1;
const escapeXml=text=>text.replace(/[<>&"'\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]??''));
export function japaneseSpeechPayload({text,reading,rate,pitch},voice) {
  if(typeof text!=='string'||!text.trim()||encoder.encode(text).length>1500||!voicePattern.test(voice))return null;
  const input={text};
  if(typeof reading==='string'&&kana.test(reading)&&reading!==text){
    input.customPronunciations={pronunciations:[{
      phrase:text,phoneticEncoding:'PHONETIC_ENCODING_JAPANESE_YOMIGANA',pronunciation:reading
    }]};
  }
  const adjustment=Math.round(12*Math.log2(clamp(pitch,.5,2)));
  if(adjustment&&!input.customPronunciations){
    delete input.text;
    input.ssml='<speak><prosody pitch="'+(adjustment>0?'+':'')+adjustment+'st">'+escapeXml(text)+'</prosody></speak>';
  }
  return {input,voice:{name:voice,languageCode:'ja-JP'},
    audioConfig:{audioEncoding:'MP3',speakingRate:clamp(rate,.25,2)}};
}
const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/u,'');
let credentials,tokenRequest;
function accessToken(secret,fetcher) {
  if(secret!==credentials){credentials=secret;tokenRequest=null;}
  if(tokenRequest&&Date.now()<tokenRequest.expires)return tokenRequest.promise;
  const job={expires:Date.now()+30000};
  tokenRequest=job;
  job.promise=(async()=>{
    const account=JSON.parse(secret);
    if(!account.client_email||!account.private_key)throw Error();
    const bytes=Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----|\s/gu,'')),c=>c.charCodeAt(0));
    const key=await crypto.subtle.importKey('pkcs8',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
    const now=Math.floor(Date.now()/1000);
    const header=base64url(encoder.encode(JSON.stringify({alg:'RS256',typ:'JWT'})));
    const claims=base64url(encoder.encode(JSON.stringify({
      iss:account.client_email,scope:'https://www.googleapis.com/auth/cloud-platform',aud:oauthUrl,iat:now,exp:now+3600
    })));
    const unsigned=header+'.'+claims;
    const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(unsigned));
    const response=await fetcher(oauthUrl,{method:'POST',signal:AbortSignal.timeout(8000),
      body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+base64url(new Uint8Array(signature))})});
    if(!response.ok)throw Error();
    const {access_token,expires_in}=await response.json();
    if(!access_token)throw Error();
    job.expires=Date.now()+Math.max(0,(Number(expires_in)||3600)-60)*1000;
    return access_token;
  })().catch(error=>{if(tokenRequest===job)tokenRequest=null;throw error;});
  return job.promise;
}
async function voicevoxSpeech(input,env,request,fetcher) {
  const base=new URL(env.VOICEVOX_URL);
  const speaker=env.VOICEVOX_SPEAKER_ID;
  if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||!/^\d+$/u.test(speaker)||!env.VOICEVOX_TOKEN)
    return new Response(null,{status:503,headers:{'X-Japanese-Speech':'unconfigured'}});
  const endpoint=path=>new URL(base.href.replace(/\/$/u,'')+'/'+path);
  const headers={Authorization:'Bearer '+env.VOICEVOX_TOKEN};
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(10000)]);
  const query=endpoint('audio_query');
  query.searchParams.set('speaker',speaker);
  query.searchParams.set('text',typeof input.reading==='string'&&kana.test(input.reading)&&!/[!^]/u.test(input.reading)?input.reading:input.text);
  const analyzed=await fetcher(query,{method:'POST',headers,signal,redirect:'error'});
  if(!analyzed.ok)return new Response(null,{status:502});
  const parameters=await analyzed.json();
  if(!Array.isArray(parameters?.accent_phrases))return new Response(null,{status:502});
  parameters.speedScale=clamp(input.rate,.25,2);
  parameters.pitchScale=.15*Math.log2(clamp(input.pitch,.5,2));
  const synthesis=endpoint('synthesis');
  synthesis.searchParams.set('speaker',speaker);
  const audio=await fetcher(synthesis,{method:'POST',headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify(parameters),signal,redirect:'error'});
  if(!audio.ok||!audio.body||!/^audio\/(?:x-)?wav(?:\s*;|$)/iu.test(audio.headers.get('Content-Type')??''))
    return new Response(null,{status:502});
  return new Response(audio.body,{headers:{'Content-Type':'audio/wav','Cache-Control':'private, no-store'}});
}

export async function synthesizeJapanese(request,env,fetcher=fetch) {
  if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
  const origin=request.headers.get('Origin');
  if(origin&&origin!==new URL(request.url).origin)return new Response(null,{status:403});
  if(!env.VOICEVOX_URL&&!env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON)
    return new Response(null,{status:503,headers:{'X-Japanese-Speech':'unconfigured'}});
  if(!request.headers.get('Content-Type')?.startsWith('application/json'))return new Response(null,{status:415});
  let input;
  try {
    const reader=request.body.getReader();
    const chunks=[];
    let length=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      length+=value.length;
      if(length>4096){void reader.cancel();return new Response(null,{status:413});}
      chunks.push(value);
    }
    input=JSON.parse(await new Blob(chunks).text());
  }catch{return new Response(null,{status:400});}
  if(typeof input?.text!=='string'||!input.text.trim()||encoder.encode(input.text).length>1500)
    return new Response(null,{status:400});
  if(env.VOICEVOX_URL){
    try{return await voicevoxSpeech(input,env,request,fetcher);}
    catch{return new Response(null,{status:502});}
  }
  const payload=japaneseSpeechPayload(input,env.GOOGLE_TTS_VOICE||'ja-JP-Chirp3-HD-Aoede');
  if(!payload)return new Response(null,{status:400});
  try {
    const token=await accessToken(env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON,fetcher);
    if(request.signal.aborted)return new Response(null,{status:408});
    const result=await fetcher('https://texttospeech.googleapis.com/v1/text:synthesize',{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',
        ...(env.GOOGLE_TTS_PROJECT?{'x-goog-user-project':env.GOOGLE_TTS_PROJECT}:{})},
      body:JSON.stringify(payload),signal:AbortSignal.any([request.signal,AbortSignal.timeout(10000)])
    });
    if(!result.ok)return new Response(null,{status:502});
    const {audioContent}=await result.json();
    if(typeof audioContent!=='string'||!audioContent)return new Response(null,{status:502});
    const bytes=Uint8Array.from(atob(audioContent),c=>c.charCodeAt(0));
    return new Response(bytes,{headers:{'Content-Type':'audio/mpeg','Cache-Control':'private, no-store'}});
  }catch{return new Response(null,{status:502});}
}
