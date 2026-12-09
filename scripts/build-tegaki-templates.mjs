import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {svgPathProperties} from 'svg-path-properties';
import {inkCells} from '../server/tegaki-shape.mjs';

const input=process.argv[2];
if(!input)throw Error('Pass the non-variant KanjiVG XML.gz release file.');
const xml=gunzipSync(await readFile(input)).toString('utf8');
const rows=[];
for(const [,hex,body] of xml.matchAll(/<kanji\s+id="(?:kvg:)?kanji_([0-9a-f]+)">([\s\S]*?)<\/kanji>/gu)){
  const sign=String.fromCodePoint(parseInt(hex,16));
  if(!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(sign)&&sign!=='ー')continue;
  const strokes=[...body.matchAll(/<path\b[^>]*\sd="([^"]+)"/gu)].map(([,d])=>{
    const path=new svgPathProperties(d);
    const length=path.getTotalLength();
    const steps=Math.max(1,Math.ceil(length/3));
    return Array.from({length:steps+1},(_,i)=>{
      const {x,y}=path.getPointAtLength(length*i/steps);return [x,y];
    });
  });
  if(strokes.length)rows.push([sign,strokes.length,String.fromCharCode(...inkCells(strokes).map(cell=>cell+0x100))]);
}
if(rows.length<2000||!['あ','カ','学'].every(sign=>rows.some(row=>row[0]===sign)))throw Error('KanjiVG templates are incomplete.');
const notice='// Shape samples derived from KanjiVG by Ulrich Apel and contributors.\n// https://kanjivg.tagaini.net/ · CC BY-SA 3.0 · https://creativecommons.org/licenses/by-sa/3.0/\n';
await writeFile(new URL('../server/tegaki-templates.mjs',import.meta.url),notice+'export const templates='+JSON.stringify(rows)+';\n');
console.log('KanjiVG:',rows.length);
