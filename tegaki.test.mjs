import {recognizeTegaki} from './server/tegaki.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

function tegakiRequest(strokes,width=190,height=190){
  return new Request('https://example.test/api/tegaki',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({width,height,strokes})
  });
}

// Independent reconstruction of a sloped, handwritten 慰; not generated from the template.
const handwrittenComfort=[
  [[32,32],[50,24],[68,21],[72,23],[70,31],[65,42]],
  [[34,35],[34,47],[34,64],[31,77],[25,89]],
  [[36,51],[52,46],[66,42]],
  [[38,66],[59,59],[68,57]],
  [[37,78],[55,73],[68,72]],
  [[52,74],[51,86],[46,92],[42,91],[38,88]],
  [[45,81],[34,92]],
  [[57,83],[64,89],[76,93]],
  [[80,38],[101,31],[128,28]],
  [[103,15],[108,33],[113,66],[113,81],[110,89],[103,84],[91,78]],
  [[81,51],[88,54],[95,61]],
  [[44,102],[36,113],[26,119]],
  [[59,118],[53,127],[53,130],[70,134],[103,136],[113,133],[109,129],[81,120]],
  [[70,101],[87,111]],
  [[110,98],[138,112]],
].map(stroke=>[stroke.map(([x])=>x),stroke.map(([,y])=>y)]);

test('offline handwriting recognizes the alternate 慰 and keeps candidates unique',async()=>{
  const offline=async()=>new Response(null,{status:503});
  const joined=handwrittenComfort.flatMap((stroke,i)=>{
    if(i===5)return [];
    return [i===4?stroke.map((axis,j)=>axis.concat(handwrittenComfort[5][j])):stroke];
  });
  for(const strokes of [handwrittenComfort,joined,handwrittenComfort.map(([xs,ys],i)=>[
    xs.map((x,j)=>x+1.8*Math.sin(i+j)),ys.map((y,j)=>y+2.2*Math.cos(i+j))
  ])]){
    const response=await recognizeTegaki(tegakiRequest(strokes),offline);
    assert.equal(response.status,200);
    const signs=await response.json();
    assert.equal(signs[0],'慰');
    assert.equal(signs.length,new Set(signs).size);
  }
  const day=[[[20,20],[20,80]],[[20,70,70],[20,20,80]],[[20,70],[48,48]],[[20,70],[80,80]]];
  assert.ok((await (await recognizeTegaki(tegakiRequest(day),offline)).json()).includes('日'));
});

test('a strong local handwriting match can rescue a bad response from the upstream',async()=>{
  const upstream=signs=>async()=>Response.json(['SUCCESS',[['id',signs]]]);
  const incorrect=['髯','慙','窰','鴎','劈'];
  const withLocal=await recognizeTegaki(tegakiRequest(handwrittenComfort),upstream(incorrect));
  assert.deepEqual(await withLocal.json(),[...incorrect.slice(0,4),'慰']);
  const correct=['髯','慰','窰','鴎','劈'];
  const withoutReplacement=await recognizeTegaki(tegakiRequest(handwrittenComfort),upstream(correct));
  assert.deepEqual(await withoutReplacement.json(),correct);
});

test('every catalog character has a handwriting or shape candidate',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {templates}=await import('./server/tegaki-templates.mjs');
  const {catalogTemplates}=await import('./server/tegaki-catalog-templates.mjs');
  const catalog=JSON.parse(await readFile(new URL('./src/kanji-data/catalog.json',import.meta.url),'utf8'));
  const signs=new Set(Object.values(catalog).flatMap(bucket=>Array.from(bucket)));
  const known=new Set(templates.map(([sign])=>sign));
  const fallback=new Set(catalogTemplates.map(([sign])=>sign));
  assert.equal(signs.size,13108);
  for(const sign of signs)assert.ok(known.has(sign)||fallback.has(sign),`Missing: ${sign}`);
  for(const sign of fallback)assert.ok(signs.has(sign)&&!known.has(sign),`Unexpected fallback: ${sign}`);
  for(const [,count,shape] of catalogTemplates){
    assert.ok(count>0&&shape.length);
    assert.ok([...shape].every(point=>point.charCodeAt(0)>=256&&point.charCodeAt(0)<=511));
  }
});

test('wide catalog search can recover previously unavailable rare signs without a second external request',async()=>{
  const examples=[
    ['亖',[35,60,88,114].map((y,i)=>[[30-i*1.5,65+i,110+i*2],[y+2,y,y-2]])],
    ['刁',[[[28,55,86,81,76,70,60],[29,28,28,58,87,94,83]],[[38,49,80],[76,72,53]]]]
  ];
  let calls=0;
  const online=async()=>{calls++;throw Error('Extended search is local');};
  for(const [expected,strokes] of examples){
    const request=new Request('https://example.test/api/tegaki',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({width:200,height:200,strokes,mode:'catalog'})
    });
    const response=await recognizeTegaki(request,online);
    assert.equal(response.status,200);
    const signs=await response.json();
    assert.ok(signs.slice(0,5).includes(expected),`${expected}: ${signs}`);
    assert.ok(signs.length<=10);
    assert.equal(new Set(signs).size,signs.length);
  }
  assert.equal(calls,0);
});
