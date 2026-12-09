import {recognizeTegaki} from './tegaki.mjs';

export default {
  fetch(request,env){
    if(new URL(request.url).pathname==='/api/tegaki')return recognizeTegaki(request);
    return env.ASSETS.fetch(request);
  }
};
