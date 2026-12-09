import {readLocal,writeLocal} from './speech/tts.mjs';
import {keyboardText} from './keyboard-text.mjs';

const key='jp-cards.keyboard.v1';
export const kanaRows=[
  'あいうえお','かきくけこ','さしすせそ','たちつてと','なにぬねの','はひふへほ','まみむめも','や・ゆ・よ','らりるれろ','わ・・・を','ん・・・・',
  'がぎぐげご','ざじずぜぞ','だぢづでど','ばびぶべぼ','ぱぴぷぺぽ','ぁぃぅぇぉ','ゃ・ゅ・ょ','っゎゔ・・'
];
export const kanaPunctuation=['ー','・','、','。','？','！'];
const escape=text=>text.replace(/[&<>"']/gu,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const kana=(char,script)=>script==='katakana'&&/^[ぁ-ゖ]$/u.test(char)?String.fromCharCode(char.charCodeAt(0)+0x60):char;

export function setupKeyboard(app,{notify,send}) {
  const saved=readLocal(key,{});
  let text=typeof saved?.text==='string'?saved.text:'';
  let script=saved?.script==='katakana'?'katakana':'hiragana';
  const save=()=>writeLocal(key,{text,script});
  const field=()=>app.querySelector('#keyboard-text');
  const keyButton=char=>'<button type="button" data-keyboard-character="'+char+'" lang="ja">'+char+'</button>';
  function renderKeys(){
    const layout=lines=>lines.map(row=>'<div class="kana-row">'+Array.from(row,char=>char==='・'
      ?'<span aria-hidden="true"></span>'
      :keyButton(kana(char,script))).join('')+'</div>').join('');
    app.querySelector('#kana-keys').innerHTML=layout(kanaRows.slice(0,11));
    app.querySelector('#kana-extra').innerHTML=layout(kanaRows.slice(11));
  }
  function updateText(){
    text=field().value;
    save();
    app.querySelectorAll('[data-keyboard-action="copy"],[data-keyboard-action="speech"],[data-keyboard-action="clear"]').forEach(button=>{button.disabled=!text.trim();});
  }
  function edit(value,remove=false){
    const input=field();
    let start=input.selectionStart,end=input.selectionEnd;
    if(remove&&start===end&&start>0) {
      const previous=Array.from(input.value.slice(0,start)).at(-1);
      start-=previous.length;
    }
    input.setRangeText(value,start,end,'end');
    updateText();
  }
  function mount(){
    app.innerHTML='<h1>Японская клавиатура</h1><section class="panel keyboard-panel">'
      +'<label class="field">'+keyboardText.text+'<textarea id="keyboard-text" lang="ja" rows="4">'+escape(text)+'</textarea></label>'
      +'<div class="row"><button data-keyboard-action="copy">Копировать</button><button class="primary" data-keyboard-action="speech">В текст в речь</button><button data-keyboard-action="clear">Очистить</button></div>'
      +'<div class="row section" role="group" aria-label="Азбука"><button data-keyboard-script="hiragana" aria-pressed="'+(script==='hiragana')+'">Хирагана</button><button data-keyboard-script="katakana" aria-pressed="'+(script==='katakana')+'">Катакана</button></div>'
      +'<div id="kana-keys" class="kana-grid" aria-label="Клавиши японской азбуки"></div>'
      +'<details class="section"><summary>Звонкие звуки и малые знаки</summary><div id="kana-extra" class="kana-grid"></div></details>'
      +'<div class="row section" aria-label="Знаки и редактирование">'+kanaPunctuation.map(keyButton).join('')+'<button data-keyboard-action="space">Пробел</button><button data-keyboard-action="line">Новая строка</button><button data-keyboard-action="backspace">Стереть</button></div></section>';
    renderKeys();updateText();
  }
  app.addEventListener('input',event=>{if(event.target.id==='keyboard-text')updateText();});
  app.addEventListener('click',async event=>{
    const button=event.target.closest('[data-keyboard-character],[data-keyboard-script],[data-keyboard-action]');
    if(!button)return;
    const {keyboardCharacter,keyboardScript,keyboardAction}=button.dataset;
    if(keyboardCharacter){edit(keyboardCharacter);return;}
    if(keyboardScript){
      script=keyboardScript;save();
      app.querySelectorAll('[data-keyboard-script]').forEach(control=>control.setAttribute('aria-pressed',String(control.dataset.keyboardScript===script)));
      renderKeys();return;
    }
    switch(keyboardAction){
      case 'backspace':edit('',true);break;
      case 'space':edit(' ');break;
      case 'line':edit('\n');break;
      case 'clear':field().value='';updateText();break;
      case 'speech':if(text.trim())send(text);break;
      case 'copy':
        try{await navigator.clipboard.writeText(text);notify(keyboardText.copied);}
        catch{field()?.select();notify(keyboardText.copyFallback);}
        break;
    }
  });
  return {mount};
}
