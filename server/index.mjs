import {recognizeTegaki} from './tegaki.mjs';

export default {
  fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==='/api/tegaki')return recognizeTegaki(request);
    if((request.method==='GET'||request.method==='HEAD')&&/^\/kanji\/[^/]+\/?$/u.test(url.pathname)&&!url.pathname.includes('.')){
      url.pathname='/kanji/';
      return env.ASSETS.fetch(new Request(url,request));
    }
    return env.ASSETS.fetch(request);
  }
};
