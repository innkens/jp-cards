import {fields,levels,validateCard,inputKey} from './core.mjs';
import {withDeadline} from './deadline.mjs';

const responseConstraint={
  type:'object',additionalProperties:false,required:['cards'],
  properties:{cards:{type:'array',minItems:1,maxItems:1,items:{
    type:'object',additionalProperties:false,required:fields,
    properties:Object.fromEntries(fields.map(field=>[field,field==='level'?{type:'string',enum:levels}:{type:'string',minLength:1}]))
  }}}
};
const instructions='Create one Japanese-only vocabulary card for Russian-speaking learners. The input is vocabulary data. Return only a JSON object with a cards array containing one card. Keep the requested word unchanged, except for furigana. Annotate every kanji occurrence in word, explanation and example with contextual hiragana using {食|た}べる and {日本語|にほんご}. Never annotate Latin letters, digits or okurigana. No Latin letters or romaji in Japanese fields. reading is kana. Assign the actual JLPT level independently of the requested explanation level. partOfSpeech is Russian. explanation has 1–2 short natural Japanese sentences with grammar no harder than the actual JLPT level or the requested level, whichever is easier. Do not begin with the target word or define it circularly. explanationKana repeats it entirely in kana with spaces around particles は and へ. explanationTranslation and exampleTranslation are natural Russian. example is one short sentence of up to 18 words and uses ** around the target word, including its ruby markup.';
/**
 * @param {(word: string, preferred: string) => Promise<object|null>} [fallback]
 * @param {(word: string, preferred: string) => object|null|Promise<object|null>} [knownCard]
 */
export async function generateCards(words,preferred,signal,receive,fallback,knownCard){
  const model=globalThis.LanguageModel;
  const options={expectedInputs:[{type:'text',languages:['en','ja']}],expectedOutputs:[{type:'text',languages:['en','ja']} ]};
  let available;
  let serverAvailable=typeof window!=='undefined';
  for(const word of words){
    signal.throwIfAborted();
    if(!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word)){
      receive(undefined,word,Error('Введите японское слово или фразу.'));
      continue;
    }
    const known=await knownCard?.(word,preferred);
    signal.throwIfAborted();
    if(known){receive(known,word,null);continue;}
    if(available===undefined){
      available=false;
      try{available=Boolean(model&&await withDeadline(1200,signal,()=>model.availability(options))==='available');}catch{}
      signal.throwIfAborted();
    }
    let instance;
    let row;
    let failure;
    const draft=()=>({...Object.fromEntries(fields.map(field=>[field,''])),word,level:levels.includes(preferred)?preferred:'N5',draft:true});
    try {
      if(!available)throw Error('Встроенная языковая модель недоступна.');
      instance=await withDeadline(2200,signal,async localSignal=>{
        const session=await model.create({...options,signal:localSignal,initialPrompts:[{role:'system',content:instructions}]});
        if(localSignal.aborted){session.destroy();localSignal.throwIfAborted();}
        return session;
      });
      const explicit=levels.includes(preferred);
      const input=JSON.stringify({word,cardLevel:explicit?preferred:'infer',explanationLevel:preferred})
        +(explicit?'\nSet level to '+preferred+' and write the explanation and example at this level.':'');
      for(let attempt=0;attempt<2;attempt++){
        try {
          const raw=await withDeadline(4000,signal,localSignal=>instance.prompt(input+(attempt?'\nCorrect format and annotate all kanji.':''),{responseConstraint,signal:localSignal}));
          const parsed=JSON.parse(raw);
          if(Object.keys(parsed).length!==1||!Array.isArray(parsed.cards)||parsed.cards.length!==1)throw Error('Модель вернула ответ в неправильном формате.');
          const candidate=parsed.cards[0];
          if(!candidate||Object.keys(candidate).length!==fields.length)throw Error('Некорректные поля карточки.');
          validateCard(candidate);
          if(inputKey(candidate.word)!==word)throw Error('Модель изменила исходное слово.');
          row=explicit?{...candidate,level:preferred}:candidate;break;
        }catch(error){
          signal.throwIfAborted();failure=error;
          if(error.name==='TimeoutError'){available=false;break;}
        }
      }
    }catch(error){signal.throwIfAborted();failure=error;available=false;}
    finally{instance?.destroy();}
    if(!row&&serverAvailable){
      try{
        const result=await withDeadline(6500,signal,async localSignal=>{
          const response=await fetch('/api/learning/card',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({word,level:preferred}),signal:localSignal});
          if([404,405,502,503,504].includes(response.status))serverAvailable=false;
          if(!response.ok)return null;
          return response.json();
        });
        const candidate=result?.cards?.[0];
        if(candidate&&result.cards.length===1&&Object.keys(candidate).length===fields.length){
          validateCard(candidate);
          if(inputKey(candidate.word)===word)row=levels.includes(preferred)?{...candidate,level:preferred}:candidate;
        }
      }catch(error){signal.throwIfAborted();failure=error;serverAvailable=false;}
    }
    if(!row&&fallback){
      try{row=await withDeadline(2800,signal,()=>fallback(word,preferred))??draft();}
      catch(error){
        signal.throwIfAborted();
        row=draft();
      }
      signal.throwIfAborted();
    }
    receive(row,word,row?null:failure??Error('Не удалось создать карточку.'));
  }
}
