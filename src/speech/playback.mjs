// Both HTML audio and browser speech participate in the same playback session.
let current, media, primingAttempted=false;
// A 20 ms silent PCM frame; keep it on the same element as the user-requested audio.
const gestureSample='data:audio/wav;base64,'+(()=>{
  const bytes=new Uint8Array(204),v=new DataView(bytes.buffer);
  const ascii=(i,s)=>{for(const ch of s)bytes[i++]=ch.charCodeAt(0);};
  ascii(0,'RIFF');v.setUint32(4,196,true);ascii(8,'WAVEfmt ');v.setUint32(16,16,true);
  v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);
  v.setUint32(28,8000,true);v.setUint16(32,1,true);v.setUint16(34,8,true);
  ascii(36,'data');v.setUint32(40,160,true);bytes.fill(128,44);
  return btoa(String.fromCharCode(...bytes));
})();
export function primeAudioFromGesture() {
  if(primingAttempted||typeof document==='undefined'||globalThis.navigator?.userActivation?.isActive===false)return;
  const audio=sharedAudio();
  if(audio.getAttribute('src'))return;
  primingAttempted=true;
  audio.preload='auto';audio.src=gestureSample;
  void audio.play().catch(()=>{primingAttempted=false;});
}
export function claimPlayback(stop,button) {
  stopPlayback();
  const owner={stop,button};
  current=owner;
  return ()=>{if(current===owner)current=null;};
}
export function stopPlaybackWithin(element) {
  if(current?.button&&element.contains(current.button))stopPlayback();
}
export function stopPlayback() {
  const previous=current;
  current=null;
  previous?.stop();
}
export function sharedAudio() {
  if(!media) {
    media=document.createElement('audio');
    media.preload='none';
    media.setAttribute('playsinline','');
  }
  return media;
}
export function resetAudio(audio) {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  audio.remove();
}
