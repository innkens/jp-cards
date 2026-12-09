import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,relative,isAbsolute} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

if(process.argv.includes('--dev')){
  const build=spawnSync(process.execPath,['scripts/build.mjs'],{stdio:'inherit'});
  if(build.status!==0)process.exit(build.status??1);
}
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const mime={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml'};
createServer(async (req,res)=>{
  try{
    const url=new URL(req.url??'/','http://localhost');
    let path=decodeURIComponent(url.pathname);
    if(!extname(path))path=path.replace(/\/$/u,'')+'/index.html';
    const file=resolve(root,'.'+path);
    const location=relative(root,file);
    if(location.startsWith('..')||isAbsolute(location)){res.writeHead(404).end();return;}
    const bytes=await readFile(file);
    res.writeHead(200,{'Content-Type':(mime[extname(file)]??'application/octet-stream')+'; charset=utf-8'}).end(bytes);
  }catch{
    res.writeHead(404).end('Not found');
  }
}).listen(process.env.PORT??4173,'127.0.0.1',()=>console.log('http://127.0.0.1:'+(process.env.PORT??4173)));
