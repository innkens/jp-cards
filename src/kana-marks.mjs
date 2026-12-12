const marks=/[\u3099\u309a]/gu;
const precedingKana=/[\p{Script=Hiragana}\p{Script=Katakana}][\u3099\u309a]*$/u;

// Return a textarea edit rather than inserting a standalone combining mark.
export function kanaMarkEdit(text,start,end,kind){
  const mark=kind==='dakuten'?'\u3099':kind==='handakuten'?'\u309a':null;
  if(!mark||start<0||end<start||end>text.length)return null;
  const collapsed=start===end;
  const candidate=text.slice(collapsed?0:start,end);
  const match=candidate.match(precedingKana);
  if(!match||match.index+match[0].length!==candidate.length||(!collapsed&&match.index!==0))return null;
  const base=match[0].normalize('NFD').replace(marks,'');
  const combined=(base+mark).normalize('NFC');
  if(Array.from(combined).length!==1)return null;
  // A caret or selection may split a previously stored decomposed character.
  const trailing=text.slice(end).match(/^[\u3099\u309a]+/u)?.[0].length??0;
  return {text:combined,start:collapsed?match.index:start,end:end+trailing};
}
