import {readFileSync,writeFileSync} from 'node:fs';

const input=process.argv[2];
if(!input)throw Error('Укажите путь к JSONL японского словаря Kaikki.');
const entries=new Map();
for(const line of readFileSync(input,'utf8').split(/\r?\n/u)){
  if(!line.trim())continue;
  const {word,pos,senses}=JSON.parse(line);
  if(typeof word!=='string'||!Array.isArray(senses)||!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+$/u.test(word))continue;
  const glosses=senses.flatMap(sense=>sense.glosses??[]).map(text=>text.split('\n')[0].trim())
    .filter(text=>text.length<=180&&/\p{Script=Cyrillic}/u.test(text)&&!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}<>]/u.test(text));
  if(!glosses.length)continue;
  const key=word.normalize('NFKC');
  const previous=entries.get(key);
  if(previous?.[0]&&pos==='unknown')continue;
  const meaning=[...new Set([...(previous&&(previous[0]||pos==='unknown')?previous[1]:[]),...glosses])].slice(0,4);
  entries.set(key,[pos==='unknown'?'':pos,meaning]);
}
if(entries.size<1000)throw Error('В выгрузке слишком мало японских статей.');
writeFileSync(new URL('../src/word-dictionary.json',import.meta.url),JSON.stringify(Object.fromEntries(entries))+'\n');
console.log('Словарных написаний: '+entries.size);
