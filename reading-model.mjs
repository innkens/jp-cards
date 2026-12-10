export const levels=['N5','N4','N3','N2','N1'];
export const topics={
  daily:'Повседневная жизнь',housing:'Жильё и аренда',shops:'Магазины и услуги',
  travel:'Путешествия и транспорт',health:'Здоровье',study:'Учёба',work:'Работа',
  money:'Деньги и банки',official:'Официальные ситуации',nature:'Природа и досуг'
};
export const lengthOf=text=>Array.from(text.replace(/\s/gu,'')).length;
export const limit=1000;
export const hasJapanese=text=>/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ja',{granularity:'word'}):null;
const sentencePattern=/[^。！？!?]+[。！？!?]*|[。！？!?]+/gu;
export function passage(lines){
  const items=[];
  const paragraphs=lines.map(line=>{
    const separator=line.indexOf('：');
    const speaker=separator>0&&separator<=12&&!/[。、！？]/u.test(line.slice(0,separator))?line.slice(0,separator):'';
    const text=speaker?line.slice(separator+1):line;
    const fragments=(text.match(sentencePattern)??[]).map(chunk=>{
      const fragment={index:items.length,text:chunk.trim()};
      items.push(fragment);
      return fragment;
    });
    if(fragments.length)fragments.at(-1).paragraphEnd=true;
    return {speaker,fragments};
  });
  return {items,paragraphs};
}

export function parseLessons(text){
  return text.trim().split(/^@/mu).filter(Boolean).map(block=>{
    const [header,...lines]=block.trim().split(/\r?\n/u);
    const [id,level,topic,title]=header.split('|');
    const body=lines.filter(line=>line&&!line.startsWith('?'));
    const questions=lines.filter(line=>line.startsWith('?')).map((line,index)=>{
      const [prompt,correct,...wrong]=line.slice(1).split('|');
      const answers=[...wrong];
      const answer=(index+id.length)%4;
      answers.splice(answer,0,correct);
      const evidence=body.flatMap(p=>p.match(sentencePattern)??[]).find(sentence=>sentence.includes(correct));
      return {prompt,answers,answer,evidence:evidence?.trim()};
    });
    return {id,level,topic,title,body,questions,source:'Оригинальный учебный материал сайта «Охаёшечки»'};
  });
}
export function lessonMetadata(lesson){
  const length=lengthOf(lesson.body.join(''));
  return length+' зн. · ~'+Math.max(1,Math.round(length/220))+' мин · '+lesson.questions.length+' вопр.';
}
export function gradeAnswers(questions,answers){
  return questions.map((question,index)=>({...question,chosen:answers[index],correct:question.answer===answers[index]}));
}
export function groupLessons(lessons,filter){
  const keys=filter.group==='topic'?Object.keys(topics):levels;
  const field=filter.group==='topic'?'topic':'level';
  const found=lessons.filter(lesson=>(!filter.level||lesson.level===filter.level)&&(!filter.topic||lesson.topic===filter.topic));
  return keys.map(key=>[key,found.filter(lesson=>lesson[field]===key)]).filter(([,items])=>items.length);
}
export function japaneseWords(text){
  const input=text.normalize('NFKC');
  if(!segmenter)return input.match(/[\p{L}\p{N}]/gu)??[];
  return [...segmenter.segment(input)].filter(part=>part.isWordLike).map(part=>part.segment);
}
const normal=text=>text.normalize('NFKC').replace(/[ァ-ヶ]/gu,char=>String.fromCharCode(char.charCodeAt(0)-96)).toLowerCase();
export function alignReading(expected,recognized,expectedReading=expected,recognizedReading=recognized){
  const equal=(i,j)=>normal(expected[i])===normal(recognized[j])||normal(expectedReading[i])===normal(recognizedReading[j]);
  const matrix=Array.from({length:expected.length+1},(_,i)=>Uint16Array.from({length:recognized.length+1},(_,j)=>i?j?0:i:j));
  for(let i=1;i<=expected.length;i++)for(let j=1;j<=recognized.length;j++){
    matrix[i][j]=Math.min(matrix[i-1][j]+1,matrix[i][j-1]+1,matrix[i-1][j-1]+Number(!equal(i-1,j-1)));
  }
  const steps=[];
  let i=expected.length,j=recognized.length;
  while(i||j){
    if(i&&j&&matrix[i][j]===matrix[i-1][j-1]+Number(!equal(i-1,j-1))){
      i--;j--;steps.push({kind:equal(i,j)?'match':'replace',expected:expected[i],heard:recognized[j]});
    }else if(i&&matrix[i][j]===matrix[i-1][j]+1)steps.push({kind:'missing',expected:expected[--i]});
    else steps.push({kind:'added',heard:recognized[--j]});
  }
  return steps.reverse();
}
