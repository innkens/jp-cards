let dictionary;

function loadDictionary(){
  dictionary??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=new URL('../vendor/kuromoji/kuromoji.js',import.meta.url).href;
    script.onload=()=>{
      const dicPath=new URL('../vendor/kuromoji/dict/',import.meta.url).pathname;
      globalThis.kuromoji.builder({dicPath}).build((error,tokenizer)=>error?reject(error):resolve(tokenizer));
    };
    script.onerror=()=>{script.remove();reject(Error('Не удалось загрузить словарь.'));};
    document.head.append(script);
  }).catch(error=>{dictionary=null;throw error;});
  return dictionary;
}

const kanji=/[\p{Script=Han}々]/u;
const hiragana=text=>text.replace(/[ァ-ヶ]/gu,char=>String.fromCharCode(char.charCodeAt(0)-0x60));
export const standaloneReading=entry=>hiragana(entry?.kun?.find(value=>!/[.\-]/u.test(value))??entry?.on?.[0]??entry?.kun?.[0]?.split('.')[0].replaceAll('-','')??'');
const escapeRegex=text=>text.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
const variants={'髙':'高','𠮷':'吉','﨑':'崎','邉':'辺','邊':'辺'};
const numeral=/[\p{Nd}〇零一二三四五六七八九十百千万億兆壱弐参拾]/u;

export function annotate(tokenizer,text){
  const result=[];
  for(const line of text.split(/(\r\n|\r|\n)/u)){
    if(!kanji.test(line)){result.push({base:line});continue;}
    const original=Array.from(line);
    const normalized=original.map(char=>variants[char]??char);
    const tokens=tokenizer.tokenize(normalized.join(''));
    let cursor=0;
    for(let tokenIndex=0;tokenIndex<tokens.length;tokenIndex++){
      const {surface_form,reading}=tokens[tokenIndex];
      const size=Array.from(surface_form).length;
      while(cursor<original.length&&normalized.slice(cursor,cursor+size).join('')!==surface_form)
        result.push({base:original[cursor++]});
      if(cursor===original.length)break;
      const base=original.slice(cursor,cursor+size).join('');
      const next=tokens[tokenIndex+1]?.surface_form;
      if(base==='三'&&(next==='日'||next==='日間')&&!numeral.test(original[cursor-1]??'')
        &&original.slice(cursor+1,cursor+1+next.length).join('')===next){
        result.push({base:base+next,reading:next==='日'?'みっか':'みっかかん'});
        cursor+=1+next.length;tokenIndex++;
        continue;
      }
      cursor+=size;
      if(!reading||!kanji.test(base)){result.push({base});continue;}
      const yomi=hiragana(reading);
      const parts=base.match(/[\p{Script=Han}々]+|[^\p{Script=Han}々]+/gu);
      const match=yomi.match(new RegExp('^'+parts.map(part=>kanji.test(part)?'(.+?)':escapeRegex(hiragana(part))).join('')+'$','u'));
      let index=1;
      if(match)result.push(...parts.map(part=>kanji.test(part)?{base:part,reading:match[index++]}:{base:part}));
      else result.push({base,reading:yomi});
    }
    if(cursor<original.length)result.push({base:original.slice(cursor).join('')});
  }
  return result;
}

export async function readings(lines){
  if(!lines.some(line=>kanji.test(line)))return lines.map(base=>[{base}]);
  const sign=lines.length===1?lines[0].trim():'';
  if(/^\p{Script=Han}$/u.test(sign)){
    try{
      const shard=(sign.codePointAt(0)>>8).toString(16);
      const response=await fetch(new URL('../kanji-data/'+shard+'.json',import.meta.url));
      if(response.ok){
        const entry=(await response.json())[sign];
        if(entry){
          const reading=standaloneReading(entry);
          return [[reading?{base:lines[0],reading}:{base:lines[0]}]];
        }
      }
    }catch{}
  }
  const tokenizer=await loadDictionary();
  return lines.map(line=>annotate(tokenizer,line));
}

export const hasKanji=text=>kanji.test(text);
