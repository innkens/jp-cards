import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,relative,isAbsolute} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {recognizeTegaki} from '../server/tegaki.mjs';
import {synthesizeJapanese} from '../server/japanese-speech.mjs';
import {learning} from '../server/learning.mjs';

if(process.argv.includes('--dev')){
  const build=spawnSync(process.execPath,['scripts/build.mjs'],{stdio:'inherit'});
  if(build.status!==0)process.exit(build.status??1);
}
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const host=process.env.HOST??'127.0.0.1';
const port=Number(process.env.PORT??4173);
const publicOrigin=process.env.PUBLIC_ORIGIN?new URL(process.env.PUBLIC_ORIGIN).origin:null;
const mime={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.mp3':'audio/mpeg','.wav':'audio/wav','.txt':'text/plain'};
createServer(async (req,res)=>{
  try{
    const url=new URL(req.url??'/','http://localhost');
    const api={'/api/tegaki':recognizeTegaki,'/api/japanese-speech':synthesizeJapanese,
      '/api/learning/card':learning,'/api/learning/translation':learning};
    if(Object.hasOwn(api,url.pathname)){
      const requestUrl=new URL(url.pathname+url.search,publicOrigin??'http://'+(req.headers.host??'localhost'));
      const body=req.method==='POST'?Readable.toWeb(req):undefined;
      const disconnected=new AbortController();
      res.on('close',()=>disconnected.abort());
      const request=new Request(requestUrl,{method:req.method,headers:req.headers,body,duplex:'half',signal:disconnected.signal});
      const response=await (url.pathname==='/api/tegaki'?recognizeTegaki(request):api[url.pathname](request,process.env));
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    let path=decodeURIComponent(url.pathname);
    if(/^\/kanji\/[^/]+\/?$/u.test(path)&&!extname(path))path='/kanji/';
    if(!extname(path))path=path.replace(/\/$/u,'')+'/index.html';
    const file=resolve(root,'.'+path);
    const location=relative(root,file);
    if(location.startsWith('..')||isAbsolute(location)){res.writeHead(404).end();return;}
    const bytes=await readFile(file);
    res.writeHead(200,{'Content-Type':(mime[extname(file)]??'application/octet-stream')+'; charset=utf-8'}).end(bytes);
  }catch{
    res.writeHead(404).end('Not found');
  }
}).listen(port,host,()=>console.log('Listening on '+host+':'+port));
