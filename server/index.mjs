import {recognizeTegaki} from './tegaki.mjs';
import {synthesizeJapanese} from './japanese-speech.mjs';
import {learning} from './learning.mjs';

export default {
  fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==='/api/tegaki')return recognizeTegaki(request);
    if(url.pathname==='/api/japanese-speech')return synthesizeJapanese(request,env);
    if(['/api/learning/card','/api/learning/translation'].includes(url.pathname))return learning(request,env);
    if((request.method==='GET'||request.method==='HEAD')&&/^\/kanji\/[^/]+\/?$/u.test(url.pathname)&&!url.pathname.includes('.')){
      url.pathname='/kanji/';
      return env.ASSETS.fetch(new Request(url,request));
    }
    return env.ASSETS.fetch(request);
  }
};
