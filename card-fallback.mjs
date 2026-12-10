import {fields,inputKey,levels} from './core.mjs';
import {demo} from './demo.mjs';
import {hasKanji,readings} from './speech/furigana.mjs';
import {meanings} from './kanji-meanings.mjs';

const known=new Map(demo.map(card=>[inputKey(card.word),card]));

export function knownCard(word,preferred){
  const entry=known.get(inputKey(word));
  return entry?{...entry,level:levels.includes(preferred)?preferred:entry.level}:null;
}

export async function fallbackCard(word,preferred){
  if(!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word))return null;
  const level=levels.includes(preferred)?preferred:null;
  const entry=knownCard(word,preferred);
  if(entry)return entry;
  let marked=word,reading='';
  try{
    const [parts]=await readings([word]);
    marked=parts.map(part=>part.reading?'{'+part.base+'|'+part.reading+'}':part.base).join('');
    const kana=parts.map(part=>part.reading??part.base).join('');
    if(!hasKanji(kana))reading=kana.replace(/[ァ-ヶ]/gu,char=>String.fromCharCode(char.charCodeAt(0)-96));
  }catch{}
  return {...Object.fromEntries(fields.map(field=>[field,''])),word:marked,reading,
    explanationTranslation:meanings[word]??'',level:level??'N5',draft:true};
}
