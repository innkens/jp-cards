// Both HTML audio and browser speech participate in the same playback session.
let current, media;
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
  }
  return media;
}
export function resetAudio(audio) {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  audio.remove();
}
