import {tegakiText as label} from './keyboard-text.mjs';

export function setupTegaki(app,{notify,listen,base}){
  let text='';
  let dispose=()=>{};

  function mount(){
    dispose();
    app.innerHTML='<h1>'+label.title+'</h1><p>'+label.help+'</p><section class="panel tegaki">'
      +'<canvas width="400" height="400" aria-label="'+label.canvas+'"></canvas>'
      +'<div class="row tegaki-actions"><button class="primary" type="button" data-ink="find">'+label.find+'</button>'
      +'<button type="button" data-ink="undo">'+label.undo+'</button><button type="button" data-ink="clear">'+label.clear+'</button></div>'
      +'<div class="tegaki-results" aria-label="'+label.candidates+'" role="group"></div><p class="tegaki-status" role="status"></p>'
      +'<label class="field">'+label.text+'<textarea rows="3" lang="ja"></textarea></label>'
      +'<div class="row"><button class="primary" type="button" data-ink="listen">'+label.listen+'</button>'
      +'<button type="button" data-ink="copy">'+label.copy+'</button></div>'
      +'<small class="tegaki-credit">Шаблоны штрихов: <a href="https://kanjivg.tagaini.net/">KanjiVG</a>, Ульрих Апель и соавторы, <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>. Штрихи преобразованы в сетку точек.</small></section>';
    const panel=app.querySelector('.tegaki');
    const canvas=panel.querySelector('canvas');
    const field=panel.querySelector('textarea');
    const results=panel.querySelector('.tegaki-results');
    const status=panel.querySelector('.tegaki-status');
    const controls=Object.fromEntries([...panel.querySelectorAll('[data-ink]')].map(button=>[button.dataset.ink,button]));
    const context=canvas.getContext('2d');
    const strokes=[];
    let side=0, pointer=null, pending=null, frame=0;
    field.value=text;

    function updateButtons(){
      controls.find.disabled=!strokes.length||pointer!==null||Boolean(pending);
      controls.undo.disabled=!strokes.length;
      controls.listen.disabled=controls.copy.disabled=!text.trim();
    }
    function paint(){
      const size=canvas.getBoundingClientRect().width;
      const pixels=Math.max(1,Math.round(size*Math.max(2,devicePixelRatio||1)));
      if(canvas.width!==pixels||canvas.height!==pixels){canvas.width=pixels;canvas.height=pixels;}
      context.setTransform(1,0,0,1,0,0);
      context.clearRect(0,0,pixels,pixels);
      if(!side||!size)return;
      const scale=pixels/side;
      context.scale(scale,scale);
      context.lineWidth=3.5*side/size;
      context.lineCap=context.lineJoin='round';
      context.strokeStyle=context.fillStyle=getComputedStyle(canvas).color;
      for(const [x,y] of strokes){
        context.beginPath();
        if(x.length===1){
          context.arc(x[0],y[0],context.lineWidth/2,0,2*Math.PI);
          context.fill();
          continue;
        }
        context.moveTo(x[0],y[0]);
        for(let i=1;i<x.length-1;i++)context.quadraticCurveTo(x[i],y[i],(x[i]+x[i+1])/2,(y[i]+y[i+1])/2);
        context.lineTo(x.at(-1),y.at(-1));
        context.stroke();
      }
    }
    function schedulePaint(){
      if(frame)return;
      frame=requestAnimationFrame(()=>{frame=0;paint();});
    }
    function invalidate(){
      pending?.abort();pending=null;
      status.textContent='';results.replaceChildren();
    }
    function finishStroke(){
      if(pointer===null)return;
      const id=pointer;pointer=null;
      if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
      updateButtons();
    }
    function clear(){
      strokes.length=0;side=0;
      finishStroke();invalidate();paint();updateButtons();
    }
    function addPoint(event){
      const rect=canvas.getBoundingClientRect();
      const [x,y]=strokes.at(-1);
      const point=(value,offset)=>Math.round(Math.max(0,Math.min(side,(value-offset)*side/rect.width))*100)/100;
      const nextX=point(event.clientX,rect.left),nextY=point(event.clientY,rect.top);
      if(nextX!==x.at(-1)||nextY!==y.at(-1)){x.push(nextX);y.push(nextY);}
    }
    canvas.addEventListener('pointerdown',event=>{
      if(pointer!==null||event.button!==0)return;
      event.preventDefault();
      invalidate();
      side ||= canvas.getBoundingClientRect().width;
      pointer=event.pointerId;canvas.setPointerCapture(pointer);
      strokes.push([[],[]]);addPoint(event);schedulePaint();updateButtons();
    });
    canvas.addEventListener('pointermove',event=>{
      if(event.pointerId!==pointer)return;
      for(const point of event.getCoalescedEvents?.()??[])addPoint(point);
      addPoint(event);schedulePaint();
    });
    canvas.addEventListener('pointerup',event=>{
      if(event.pointerId!==pointer)return;
      addPoint(event);finishStroke();schedulePaint();
    });
    for(const name of ['pointercancel','lostpointercapture']){
      canvas.addEventListener(name,event=>{if(event.pointerId===pointer)finishStroke();});
    }
    controls.undo.addEventListener('click',()=>{
      finishStroke();strokes.pop();
      if(!strokes.length)side=0;
      invalidate();paint();updateButtons();
    });
    controls.clear.addEventListener('click',clear);
    field.addEventListener('input',()=>{text=field.value;updateButtons();});
    controls.listen.addEventListener('click',()=>{if(text.trim())listen(text);});
    controls.copy.addEventListener('click',async()=>{
      try{await navigator.clipboard.writeText(text);notify(label.copied);}
      catch{field.select();notify(label.copyFallback);}
    });
    controls.find.addEventListener('click',async()=>{
      if(!strokes.length||pointer!==null||pending)return;
      invalidate();
      const job=new AbortController();pending=job;updateButtons();
      status.textContent=label.loading;
      const timer=setTimeout(()=>job.abort(),9500);
      try{
        const response=await fetch(base+'/api/tegaki',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({width:side,height:side,strokes}),signal:job.signal
        });
        if(!response.ok)throw Error();
        const candidates=await response.json();
        if(pending!==job)return;
        const signs=Array.isArray(candidates)?candidates.filter(sign=>typeof sign==='string'&&sign.trim()&&!sign.includes('~')).slice(0,5):[];
        status.textContent=signs.length?'':label.failure;
        for(const sign of signs){
          const button=document.createElement('button');
          button.type='button';button.lang='ja';button.textContent=sign;
          button.addEventListener('click',()=>{
            field.value=text+=sign;clear();controls.find.focus();
          });
          results.append(button);
        }
      }catch{
        if(pending===job)status.textContent=label.failure;
      }finally{
        clearTimeout(timer);
        if(pending===job){pending=null;updateButtons();}
      }
    });
    const resize=new ResizeObserver(paint);
    resize.observe(canvas);
    dispose=()=>{invalidate();resize.disconnect();cancelAnimationFrame(frame);finishStroke();};
    updateButtons();paint();
  }
  return {mount,leave:()=>dispose()};
}
