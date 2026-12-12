import {rankInk} from './tegaki-shape.mjs';
import {templates} from './tegaki-templates.mjs';
import {handwrittenVariants} from './tegaki-variants.mjs';
import {catalogTemplates} from './tegaki-catalog-templates.mjs';
import {animCjkTemplates} from '../src/tegaki-data/animcjk-shapes.mjs';

const localTemplates=[...templates,...handwrittenVariants];
const strokeCatalog=[...localTemplates,...animCjkTemplates];

const upstreams=['https://inputtools.google.com/request','https://www.google.com/inputtools/request'];
const japanese=/^(?:\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|ー)$/u;
const maxBodyBytes=256*1024;
const reply=(items,status=200)=>Response.json(items,{status,headers:{'Cache-Control':'no-store'}});

async function readDrawing(request){
  const reader=request.body?.getReader();
  if(!reader)return null;
  const decoder=new TextDecoder();
  let length=0,body='';
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>maxBodyBytes){await reader.cancel();return null;}
      body+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(body+decoder.decode());
  }finally{reader.releaseLock();}
}

function validDrawing(drawing){
  if(!drawing)return false;
  const {width,height,strokes}=drawing;
  const dimension=value=>Number.isFinite(value)&&value>0&&value<=1024;
  if(!dimension(width)||!dimension(height)||!Array.isArray(strokes)||!strokes.length||strokes.length>80)return false;
  let points=0;
  for(const stroke of strokes){
    if(!Array.isArray(stroke)||stroke.length!==2)return false;
    const [x,y]=stroke;
    if(!Array.isArray(x)||!Array.isArray(y)||!x.length||x.length!==y.length)return false;
    points+=x.length;
    if(points>12000)return false;
    if(!x.every(value=>Number.isFinite(value)&&value>=0&&value<=width+0.01)
      ||!y.every(value=>Number.isFinite(value)&&value>=0&&value<=height+0.01))return false;
  }
  return true;
}

export async function recognizeTegaki(request,fetchUpstream=(...args)=>globalThis.fetch(...args)){
  if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
  const origin=request.headers.get('Origin');
  if(origin&&origin!==new URL(request.url).origin)return reply([],403);
  if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')return reply([],415);
  let drawing;
  try{drawing=await readDrawing(request);}catch{return reply([],400);}
  if(!validDrawing(drawing))return reply([],400);
  const {width,height,strokes}=drawing;
  let precise;
  const verified=()=>precise??=rankInk(strokes,localTemplates);
  const slowCatalog=()=>rankInk(strokes,catalogTemplates);
  const diverse=(rows,n)=>[...new Set(rows.map(row=>row.sign))].slice(0,n);
  if(drawing.mode==='catalog'){
    // No extra external request: the wide search uses every catalog shape.
    const known=rankInk(strokes,strokeCatalog);
    const fallback=slowCatalog().map(row=>({...row,score:row.score+.24}));
    return reply(diverse([...known,...fallback].sort((a,b)=>a.score-b.score),10));
  }
  const body=JSON.stringify({
    options:'enable_pre_space',
    requests:[{writing_guide:{writing_area_width:Math.round(width),writing_area_height:Math.round(height)},ink:strokes,language:'ja'}]
  });
  for(const endpoint of upstreams){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),1000);
    try{
      const response=await fetchUpstream(endpoint+'?itc=ja-t-i0-handwrit&app=demopage',{
        method:'POST',headers:{'Content-Type':'application/json'},body,redirect:'error',signal:controller.signal
      });
      if(!response.ok){console.warn('Tegaki upstream HTTP status:',response.status);continue;}
      const result=await response.json();
      if(result?.[0]!=='SUCCESS'){console.warn('Tegaki upstream rejected request');continue;}
      const candidates=result[1]?.[0]?.[1];
      const signs=Array.isArray(candidates)?candidates.filter(sign=>typeof sign==='string'&&japanese.test(sign)):[];
      if(signs.length){
        const unique=[...new Set(signs)].slice(0,5);
        // The upstream may respond successfully with good-looking but wrong guesses.
        // Preserve its order; add a strongly separated local candidate in the last slot.
        if(strokes.length>=5){
          const [first,second]=verified();
          if(first&&first.score<=.30&&(!second||second.score-first.score>=.08)&&!unique.includes(first.sign)){
            return reply([...unique.slice(0,4),first.sign]);
          }
        }
        return reply(unique);
      }
    }catch(error){console.warn('Tegaki upstream unavailable:',error?.name??'Error');}
    finally{clearTimeout(timeout);}
  }
  const known=verified();
  if(known[0]?.score<=.52)return reply(diverse(known,5));
  const extended=rankInk(strokes,animCjkTemplates);
  const fallback=slowCatalog().map(row=>({...row,score:row.score+.24}));
  return reply(diverse([...known,...extended,...fallback].sort((a,b)=>a.score-b.score),5));
}
