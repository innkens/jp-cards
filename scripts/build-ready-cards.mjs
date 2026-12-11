import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import kuromoji from 'kuromoji';
import {annotate,hasKanji} from '../src/speech/furigana.mjs';
import {topics} from '../src/ready-cards.mjs';
import {commonVerbs} from '../src/ready-verbs.mjs';

const filename=process.argv[2];
if(!filename)throw Error('Укажите путь к ja_full.txt из FrequencyWords.');
const dictionary=JSON.parse(readFileSync(new URL('../src/word-dictionary.json',import.meta.url),'utf8'));
const dicPath=fileURLToPath(new URL('../node_modules/kuromoji/dict/',import.meta.url));
const tokenizer=await new Promise((resolve,reject)=>kuromoji.builder({dicPath}).build((error,value)=>error?reject(error):resolve(value)));
const withReadings=parts=>[
  parts.map(({base,reading})=>reading?'{'+base+'|'+reading+'}':base).join(''),
  parts.map(({base,reading})=>reading??base).join('')
];
const vocabulary=[],verbs=[],seen=new Set();
for(const [word,meaning] of commonVerbs)verbs.push([word,...withReadings(annotate(tokenizer,word)),meaning]);
const verbKeys=new Set(commonVerbs.map(([word])=>word));
const ranked=readFileSync(filename,'utf8').split(/\r?\n/u).map(line=>line.split(' ')[0].normalize('NFKC'));
for(const [index,word] of [...ranked,...Object.keys(dictionary).filter(key=>dictionary[key][0]==='verb')].entries()){
  if(seen.has(word)||!Object.hasOwn(dictionary,word))continue;
  const [pos,glosses]=dictionary[word];
  const parts=annotate(tokenizer,word);
  if(parts.some(part=>!part.reading&&hasKanji(part.base)))continue;
  const row=[word,...withReadings(parts),glosses.join(' · ')];
  seen.add(word);
  if(index<ranked.length&&vocabulary.length<1000)vocabulary.push(row);
  if(pos==='verb'&&verbs.length<300&&!verbKeys.has(word))verbs.push(row);
  if(vocabulary.length===1000&&verbs.length===300)break;
}
if(vocabulary.length!==1000||verbs.length!==300)throw Error('В данных недостаточно совпадений для готовых списков.');
const phrases=Object.fromEntries(topics.map(({id,rows})=>[id,rows.map(line=>{
  const [word,meaning]=line.split('|');
  return [null,...withReadings(annotate(tokenizer,word)),meaning];
})]));
writeFileSync(new URL('../src/ready-words.json',import.meta.url),JSON.stringify({vocabulary,verbs,phrases})+'\n');
