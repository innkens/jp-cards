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
const escapeRegex=text=>text.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');

export function annotate(tokenizer,text){
  const result=[];
  for(const line of text.split(/(\r\n|\r|\n)/u)){
    if(!kanji.test(line)){result.push({base:line});continue;}
    const tokens=tokenizer.tokenize(line);
    if(tokens.map(token=>token.surface_form).join('')!==line){result.push({base:line});continue;}
    for(const {surface_form:base,reading} of tokens){
      if(!reading||!kanji.test(base)){result.push({base});continue;}
      const yomi=hiragana(reading);
      const parts=base.match(/[\p{Script=Han}々]+|[^\p{Script=Han}々]+/gu);
      const match=yomi.match(new RegExp('^'+parts.map(part=>kanji.test(part)?'(.+?)':escapeRegex(hiragana(part))).join('')+'$','u'));
      let index=1;
      if(match)result.push(...parts.map(part=>kanji.test(part)?{base:part,reading:match[index++]}:{base:part}));
      else result.push({base,reading:yomi});
    }
  }
  return result;
}

export async function readings(lines){
  if(!lines.some(line=>kanji.test(line)))return lines.map(base=>[{base}]);
  const tokenizer=await loadDictionary();
  return lines.map(line=>annotate(tokenizer,line));
}

export const hasKanji=text=>kanji.test(text);
