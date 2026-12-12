import {readLocal,writeLocal} from './speech/tts.mjs';
import {keyboardText} from './keyboard-text.mjs';
import {finishRomaji,katakana,physicalSymbols,stepRomaji} from './romaji.mjs';
import {kanaMarkEdit} from './kana-marks.mjs';

const key='jp-cards.keyboard.v1';
const modeKey='jp-cards.keyboard.physical';
const keys=(normal,shifted)=>Array.from(normal,(base,i)=>[base,shifted?.[i]??katakana(base)]);
const rows=[
  [...keys('1234567890-=','!@#$%^&*()_+'),['backspace']],
  [['tab'],...keys('あいうえおかきくけこ')],
  [...keys('さしすせそたちつてと'),['line']],
  keys('なにぬねのはひふへほ'),
  keys('まみむめもやゆよらり'),
  [['shift'],...keys('るれろわをん'),['、','・'],['。','ー'],['shift']],
  keys('ゃゅょっぁぃぅぇぉ'),
  [['space']]
];
const controls=rows.flat();
const labels={backspace:'Стереть',tab:'Табуляция',line:'Новая строка',shift:'Shift — катакана',space:'Пробел'};
const glyphs={backspace:'⌫',tab:'Tab',line:'↵',shift:'⇧',space:'Пробел'};
const esc=text=>text.replace(/[&<>"']/gu,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function mountJapaneseKeyboard(host,field,{notify,listen,onEdit}){
  let physical=readLocal(modeKey,false)===true;
  let shift=false,pending='',pendingEnd=0,writing=false,composing=false,held=false;
  let index=0;
  const rowMarkup=rows.map((row,rowIndex)=>'<div class="jp-keyboard-row'+(rowIndex===6?' jp-keyboard-small':'')+'">'+row.map(([base,alternate,label])=>{
    const special=alternate===undefined;
    const visible=glyphs[base]??label??base;
    return '<button type="button" data-kana-key="'+index+++'"'+(base==='shift'?' aria-pressed="false"':'')+
      (special?' class="jp-keyboard-service"':'')+' aria-label="'+esc(labels[base]??label??base)+'"'+(special?'':' lang="ja"')+'>'+
      (alternate&&alternate!==base?'<span class="jp-keyboard-alternate" aria-hidden="true">'+esc(alternate)+'</span>':'')+
      '<span class="jp-keyboard-face" aria-hidden="true">'+esc(visible)+'</span></button>';
  }).join('')+'</div>').join('');
  host.innerHTML='<div class="jp-keyboard-marks" role="group" aria-label="Знаки озвончения каны">'+
    '<button type="button" data-kana-mark="dakuten"><span lang="ja" aria-hidden="true">゛</span> Озвончить <small lang="ja">か → が</small></button>'+
    '<button type="button" data-kana-mark="handakuten"><span lang="ja" aria-hidden="true">゜</span> Сделать звук «п» <small lang="ja">は → ぱ</small></button>'+
    '<p class="muted">Дакутэн (゛) и хандакутэн (゜) меняют выделенный знак каны или знак перед курсором.</p></div>'+
    '<div class="jp-keyboard-frame"><div class="jp-keyboard-keys" role="group" aria-label="Экранная японская клавиатура">'+rowMarkup+
    '</div></div><div class="row between jp-keyboard-actions"><label class="check"><input type="checkbox" data-kana-physical '+(physical?'checked':'')+'> Печатать с клавиатуры компьютера</label>'+
    '<div class="row"><button type="button" data-kana-action="copy">Копировать</button>'+
    '<button type="button" data-kana-action="clear">Очистить</button>'+
    '<button type="button" class="primary" data-kana-action="listen">Слушать</button></div></div>';
  const buttons=[...host.querySelectorAll('[data-kana-key]')];
  const actions=[...host.querySelectorAll('[data-kana-action]')];
  const disabled=()=>{for(const button of actions)button.disabled=button.dataset.kanaAction==='clear'?!field.value:!field.value.trim();};
  const shifted=()=>shift||held;
  function renderKeys(){
    buttons.forEach((button,i)=>{
      const [base,alternate,label]=controls[i];
      const face=button.querySelector('.jp-keyboard-face');
      if(base==='shift'){
        button.setAttribute('aria-pressed',String(shifted()));
        face.textContent='⇧';
        button.title=shift?'Переключить на хирагану':'Переключить на катакану';
      }else if(alternate!==undefined&&!label){
        const active=shifted()?alternate:base;
        face.textContent=active;button.setAttribute('aria-label',active);
        const corner=button.querySelector('.jp-keyboard-alternate');
        if(corner)corner.textContent=shifted()?base:alternate;
      }
    });
  }
  const hasPending=()=>pending&&field.value.slice(pendingEnd-pending.length,pendingEnd)===pending;
  const atPending=()=>hasPending()&&field.selectionStart===pendingEnd&&field.selectionEnd===pendingEnd;
  function replace(value,start=field.selectionStart,end=field.selectionEnd,next=''){
    if(field.readOnly||field.disabled||composing)return;
    if(field.maxLength>=0&&field.value.length-(end-start)+value.length>field.maxLength)return;
    field.setRangeText(value,start,end,'end');
    pending=next;pendingEnd=field.selectionEnd;
    writing=true;
    try{field.dispatchEvent(new Event('input',{bubbles:true}));}
    finally{writing=false;}
  }
  function flush(){
    const current=pending;
    if(atPending()&&finishRomaji(current)!==current)replace(finishRomaji(current),pendingEnd-current.length,pendingEnd);
    pending='';
  }
  function remove(){
    const end=field.selectionEnd;
    let start=field.selectionStart;
    if(start===end){
      if(atPending()&&/^nn$/iu.test(pending))start-=2;
      else start-=Array.from(field.value.slice(0,start)).at(-1)?.length??0;
    }
    const next=atPending()?pending.slice(0,Math.max(0,pending.length-(end-start))):'';
    if(start!==end)replace('',start,end,next);
  }
  field.addEventListener('input',()=>{
    if(!writing)pending='';
    disabled();onEdit?.(field.value);
  });
  field.addEventListener('compositionstart',()=>{pending='';composing=true;});
  field.addEventListener('compositionend',()=>{pending='';composing=false;});
  field.addEventListener('blur',()=>{if(!composing)flush();held=false;renderKeys();});
  field.addEventListener('pointerdown',()=>{if(!composing)flush();});
  field.addEventListener('keydown',event=>{
    if(event.isComposing||event.keyCode===229||composing||!physical)return;
    const char=event.key;
    if(char==='Shift'){held=true;renderKeys();return;}
    if(event.ctrlKey||event.metaKey||event.altKey){if(char.toLowerCase()!=='c')pending='';return;}
    if(char==='Backspace'){
      if(atPending()){event.preventDefault();remove();}
      return;
    }
    if(/^[a-z]$/iu.test(char)){
      event.preventDefault();
      const continuing=atPending(), previous=continuing?pending:'';
      const {output,pending:next}=stepRomaji(previous,(event.shiftKey||shift)?char.toUpperCase():char.toLowerCase());
      replace(output+next,continuing?pendingEnd-previous.length:field.selectionStart,field.selectionEnd,next);
      return;
    }
    if(Object.hasOwn(physicalSymbols,char)||char==="'"){
      if(char!=="'"||atPending()&&/^nn?$/iu.test(pending)){
        event.preventDefault();flush();replace(physicalSymbols[char]??char);return;
      }
    }
    if(char.length===1||/^(?:Arrow|Home|End|Page|Enter|Escape|Tab|Delete)/u.test(char))flush();
  });
  field.addEventListener('keyup',event=>{if(event.key==='Shift'){held=false;renderKeys();}});
  host.addEventListener('pointerdown',event=>{
    if(event.target.closest('button'))event.preventDefault();
  });
  host.addEventListener('change',event=>{
    if(!event.target.matches('[data-kana-physical]'))return;
    flush();physical=event.target.checked;writeLocal(modeKey,physical);held=false;renderKeys();
  });
  host.addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if(!button||composing)return;
    if(button.dataset.kanaMark){
      if(field.readOnly||field.disabled)return;
      flush();
      const edit=kanaMarkEdit(field.value,field.selectionStart,field.selectionEnd,button.dataset.kanaMark);
      if(!edit)notify?.('Выделите подходящий знак каны или поставьте курсор сразу после него.');
      else if(field.value.slice(edit.start,edit.end)!==edit.text)replace(edit.text,edit.start,edit.end);
      return;
    }
    if(button.hasAttribute('data-kana-key')){
      const [base,alternate]=controls[Number(button.dataset.kanaKey)];
      if(base==='shift'){
        shift=!shift;renderKeys();return;
      }
      if(base==='backspace'){remove();return;}
      if(base==='space'||base==='line'||base==='tab'){replace({space:' ',line:'\n',tab:'\t'}[base]);return;}
      replace(shifted()?alternate:base);
      return;
    }
    if(button.dataset.kanaAction==='clear'){
      if(field.value)replace('',0,field.value.length);
      pending='';return;
    }
    flush();
    if(button.dataset.kanaAction==='listen'){if(field.value.trim())listen(field.value);return;}
    if(button.dataset.kanaAction==='copy'){
      try{await navigator.clipboard.writeText(field.value);notify(keyboardText.copied);}
      catch{field.select();notify(keyboardText.copyFallback);}
    }
  });
  disabled();
  return {flush,reset(){pending='';disabled();}};
}

export function setupKeyboard(app,{notify,send}) {
  const saved=readLocal(key,{});
  let text=typeof saved?.text==='string'?saved.text:'';
  let editor;
  return {
    mount(){
      app.innerHTML='<h1>Японская клавиатура</h1><section class="panel keyboard-panel">'+
        '<label class="field">'+keyboardText.text+'<textarea id="keyboard-text" lang="ja" rows="4">'+esc(text)+'</textarea></label>'+
        '<div class="jp-keyboard" data-jp-keyboard></div>'+
        '<p class="muted section">Печатайте ромадзи — латиница сама превращается в кану: ka → か, shi → し, kka → っか. С Shift — катакана, клавиша дефиса печатает ー.</p></section>'+
        '<section class="panel section keyboard-panel" aria-labelledby="keyboard-help"><h2 id="keyboard-help">Как пользоваться клавиатурой</h2><ol>'+
        '<li><strong>Нажимайте клавиши</strong><p>Мышью или пальцем — буквы появятся в поле выше. Экранный Shift переключает хирагану и катакану до следующего нажатия.</p></li>'+
        '<li><strong>Меняйте звучание знака</strong><p>Наберите か и нажмите «Озвончить», чтобы получить が. Наберите は и нажмите кнопку со знаком ゜, чтобы получить ぱ. С катаканой кнопки работают так же: カ → ガ, ハ → パ.</p></li>'+
        '<li><strong>Или печатайте на своей клавиатуре</strong><p>Когда включено «Печатать с клавиатуры компьютера», японский набирается ромадзи: ka превращается в か, с Shift — в катакану. Ничего не нужно устанавливать.</p></li>'+
        '<li><strong>Послушайте текст</strong><p>«Слушать» открывает текст в озвучке, где его прочитает вслух естественный голос, — так удобно проверить написание и произношение.</p></li>'+
        '<li><strong>Скопируйте и вставьте</strong><p>Скопируйте текст и вставьте его в сообщение, письмо, поиск или документ. Текст остаётся в этом браузере, пока вы его не очистите.</p></li>'+
        '</ol></section>';
      editor=mountJapaneseKeyboard(app.querySelector('[data-jp-keyboard]'),app.querySelector('#keyboard-text'),{
        notify,listen:send,onEdit:value=>{text=value;writeLocal(key,{text});}
      });
    },
    leave(){editor?.flush();editor=null;}
  };
}
