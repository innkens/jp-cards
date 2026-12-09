import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {svgPathProperties} from 'svg-path-properties';

const [dictionary,graphics]=process.argv.slice(2);
if(!dictionary||!graphics)throw Error('Usage: node scripts/build-kanji-data.mjs kanjidic2.xml.gz kanjivg.xml.gz');
const unpack=async file=>gunzipSync(await readFile(file)).toString('utf8');
const [metadata,drawing]=await Promise.all([unpack(dictionary),unpack(graphics)]);
const output=new URL('../src/kanji-data/',import.meta.url);
await mkdir(output,{recursive:true});

const paths=new Map();
for(const [,hex,body] of drawing.matchAll(/<kanji\s+id="(?:kvg:)?kanji_([0-9a-f]+)">([\s\S]*?)<\/kanji>/gu)){
  const sign=String.fromCodePoint(parseInt(hex,16));
  if(!/^\p{Script=Han}$/u.test(sign))continue;
  const strokes=[...body.matchAll(/<path\b[^>]*\sd="([^"]+)"/gu)].map(([,d])=>{
    const {x,y}=new svgPathProperties(d).getPointAtLength(0);
    return [d,Math.round(x*10)/10,Math.round(y*10)/10];
  });
  if(strokes.length)paths.set(sign,strokes);
}

const groups={},buckets=new Map();
const xmlText=value=>value.replace(/&(?:amp|lt|gt|quot|apos);/gu,entity=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[entity]));
const matches=(body,pattern)=>[...body.matchAll(pattern)].map(x=>xmlText(x[1]));
const ordered=[];
for(const [,body] of metadata.matchAll(/<character>([\s\S]*?)<\/character>/gu)){
  const sign=/<literal>([^<]+)<\/literal>/u.exec(body)?.[1];
  if(!sign)continue;
  const strokes=paths.get(sign);
  const count=strokes?.length??Number(/<stroke_count>(\d+)<\/stroke_count>/u.exec(body)?.[1]);
  if(!count)continue;
  const grade=Number(/<grade>(\d+)<\/grade>/u.exec(body)?.[1])||0;
  const frequency=Number(/<freq>(\d+)<\/freq>/u.exec(body)?.[1])||9999;
  ordered.push({sign,count,frequency});
  const key=(sign.codePointAt(0)>>8).toString(16);
  if(!buckets.has(key))buckets.set(key,{});
  buckets.get(key)[sign]={
    count,joyo:grade>0&&grade<=8,
    on:matches(body,/<reading r_type="ja_on">([^<]+)<\/reading>/gu),
    kun:matches(body,/<reading r_type="ja_kun">([^<]+)<\/reading>/gu),
    en:matches(body,/<meaning>([^<]+)<\/meaning>/gu).slice(0,5),
    ...(strokes?{strokes}:{})
  };
}
ordered.sort((a,b)=>a.frequency-b.frequency||a.sign.codePointAt(0)-b.sign.codePointAt(0));
for(const {sign,count} of ordered)groups[count]=(groups[count]??'')+sign;
if(ordered.length<10000||paths.get('日')?.length!==4||paths.get('三')?.length!==3)throw Error('Kanji sources are incomplete.');
await Promise.all([...buckets].map(([key,entries])=>writeFile(new URL(key+'.json',output),JSON.stringify(entries))));
await writeFile(new URL('catalog.json',output),JSON.stringify(groups));
console.log('Catalog:',ordered.length,'kanji,',ordered.filter(x=>paths.has(x.sign)).length,'with stroke paths.');
