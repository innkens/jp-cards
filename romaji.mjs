const entries={};
const vowels='aiueo';
for(const [prefix,row] of Object.entries({
  '':'あいうえお',k:'かきくけこ',s:'さしすせそ',t:'たちつてと',n:'なにぬねの',
  h:'はひふへほ',m:'まみむめも',r:'らりるれろ',g:'がぎぐげご',z:'ざじずぜぞ',
  d:'だぢづでど',b:'ばびぶべぼ',p:'ぱぴぷぺぽ',x:'ぁぃぅぇぉ',l:'ぁぃぅぇぉ'
})){
  Array.from(row,(char,i)=>{entries[prefix+vowels[i]]=char;});
}
for(const [prefix,base] of Object.entries({
  ky:'き',gy:'ぎ',sh:'し',sy:'し',zy:'じ',j:'じ',jy:'じ',ch:'ち',cy:'ち',
  ty:'ち',ny:'に',hy:'ひ',by:'び',py:'ぴ',my:'み',ry:'り',dy:'ぢ',xy:'',ly:''
})){
  for(const [letter,small] of [['a','ゃ'],['u','ゅ'],['o','ょ']])entries[prefix+letter]=base+small;
}
Object.assign(entries,{ya:'や',yu:'ゆ',yo:'よ',wa:'わ',wo:'を',wi:'うぃ',we:'うぇ',ye:'いぇ',
  shi:'し',chi:'ち',tsu:'つ',fu:'ふ',ji:'じ',xtu:'っ',xtsu:'っ',ltu:'っ',ltsu:'っ',xwa:'ゎ',lwa:'ゎ',
  fa:'ふぁ',fi:'ふぃ',fe:'ふぇ',fo:'ふぉ',va:'ゔぁ',vi:'ゔぃ',vu:'ゔ',ve:'ゔぇ',vo:'ゔぉ',
  she:'しぇ',je:'じぇ',che:'ちぇ',ti:'ち',tu:'つ',di:'ぢ',du:'づ',dhi:'でぃ',thi:'てぃ',
  tse:'つぇ',tsa:'つぁ',tsi:'つぃ',tso:'つぉ'});
const prefixes=new Set(['n','nn',...Object.keys(entries).flatMap(key=>Array.from(key,(_,i)=>key.slice(0,i)))]);
export const katakana=text=>text.replace(/[ぁ-ゖ]/gu,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
export const physicalSymbols={'-':'ー',',':'、','.':'。','?':'・'};
export const finishRomaji=pending=>/^nn?$/iu.test(pending)?(pending===pending.toUpperCase()?'ン':'ん'):pending;

export function stepRomaji(pending,key){
  let typed=pending+key, output='';
  const convert=(text,kana)=>/[A-Z]/u.test(text)?katakana(kana):kana;
  while(typed){
    const lower=typed.toLowerCase();
    if(entries[lower])return {output:output+convert(typed,entries[lower]),pending:''};
    if(prefixes.has(lower))break;
    if(lower.startsWith('nn')||/^n[^aiueoyn]/u.test(lower)){
      output+=convert(typed[0],'ん');typed=typed.slice(lower.startsWith('nn')&&!/^[aiueoy]/u.test(lower[2])?2:1);
    }else if(/^[bcdfghjklmpqrstvwxyz]/u.test(lower)&&lower[0]===lower[1]){
      output+=convert(typed[0],'っ');typed=typed.slice(1);
    }else{
      output+=typed[0];typed=typed.slice(1);
    }
  }
  return {output,pending:typed};
}
