import {fields,inputKey,levels} from './core.mjs';
import {demo} from './demo.mjs';
import {hasKanji,readings} from './speech/furigana.mjs';

const known=new Map(demo.map(card=>[inputKey(card.word),card]));

export async function fallbackCard(word,preferred){
  if(!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word))return null;
  const level=levels.includes(preferred)?preferred:null;
  const entry=known.get(word);
  if(entry)return {...entry,level:level??entry.level};
  let marked=word,reading='';
  try{
    const [parts]=await readings([word]);
    marked=parts.map(part=>part.reading?'{'+part.base+'|'+part.reading+'}':part.base).join('');
    const kana=parts.map(part=>part.reading??part.base).join('');
    if(!hasKanji(kana))reading=kana.replace(/[ァ-ヶ]/gu,char=>String.fromCharCode(char.charCodeAt(0)-96));
  }catch{}
  return {...Object.fromEntries(fields.map(field=>[field,''])),word:marked,reading,level:level??'N5',draft:true};
}
