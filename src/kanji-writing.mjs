export function setupKanjiWriting(section){
  const board=section.querySelector('.kanji-board');
  const canvas=board.querySelector('canvas');
  const context=canvas.getContext('2d');
  const paths=[...board.querySelectorAll('.kanji-animated path')];
  const sample=section.querySelector('[data-kanji-sample]');
  const order=section.querySelector('[data-kanji-order]');
  const start=section.querySelector('[data-kanji-start]');
  const play=section.querySelector('[data-kanji-play]');
  const clear=section.querySelector('[data-kanji-clear]');
  const status=section.querySelector('[role=status]');
  const ink=[];
  const lifetime=new AbortController();
  const options={signal:lifetime.signal};
  let pointer=null,playing=null,frame=0;

  function paint(){
    const size=board.getBoundingClientRect().width;
    const pixels=Math.max(1,Math.round(size*Math.max(devicePixelRatio||1,2)));
    if(canvas.width!==pixels||canvas.height!==pixels){canvas.width=pixels;canvas.height=pixels;}
    context.setTransform(pixels/109,0,0,pixels/109,0,0);
    context.clearRect(0,0,109,109);
    context.strokeStyle=context.fillStyle=getComputedStyle(canvas).color;
    context.lineWidth=3.3*109/Math.max(1,size);
    context.lineCap=context.lineJoin='round';
    for(const line of ink){
      context.beginPath();
      if(line.length===1){
        context.arc(...line[0],context.lineWidth/2,0,2*Math.PI);context.fill();continue;
      }
      context.moveTo(...line[0]);
      for(let i=1;i<line.length-1;i++){
        const [x,y]=line[i], [nextX,nextY]=line[i+1];
        context.quadraticCurveTo(x,y,(x+nextX)/2,(y+nextY)/2);
      }
      context.lineTo(...line.at(-1));context.stroke();
    }
  }
  function drawSoon(){
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;paint();});
  }
  function append(event){
    const r=canvas.getBoundingClientRect();
    const bound=value=>Math.max(0,Math.min(109,value));
    const x=bound(109*(event.clientX-r.left)/r.width),y=bound(109*(event.clientY-r.top)/r.height);
    const current=ink.at(-1), last=current.at(-1);
    if(!last||x!==last[0]||y!==last[1])current.push([x,y]);
  }
  function release(){
    if(pointer===null)return;
    const id=pointer;pointer=null;
    if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
  }
  canvas.addEventListener('pointerdown',event=>{
    if(pointer!==null||event.button!==0)return;
    event.preventDefault();
    ink.push([]);pointer=event.pointerId;
    canvas.setPointerCapture(pointer);append(event);drawSoon();clear.disabled=false;
  },options);
  canvas.addEventListener('pointermove',event=>{
    if(pointer!==event.pointerId)return;
    for(const point of event.getCoalescedEvents?.()??[])append(point);
    append(event);drawSoon();
  },options);
  canvas.addEventListener('pointerup',event=>{
    if(pointer!==event.pointerId)return;
    append(event);release();drawSoon();
  },options);
  for(const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>{release();drawSoon();},options);
  function updateHints(){
    board.querySelector('.kanji-guide').toggleAttribute('hidden',!sample.checked);
    board.querySelector('.kanji-numbers').toggleAttribute('hidden',!order.checked);
  }
  for(const control of [sample,order])control.addEventListener('change',updateHints,options);
  function resetPlayback(){
    playing?.abort();playing=null;
    for(const path of paths){path.getAnimations().forEach(animation=>animation.cancel());path.style.visibility='hidden';}
    play.setAttribute('aria-pressed','false');play.textContent='Показать написание';
  }
  start.addEventListener('click',()=>{
    resetPlayback();canvas.hidden=false;paint();canvas.focus();
    start.setAttribute('aria-pressed','true');status.textContent='Можно писать на холсте.';
  },options);
  clear.addEventListener('click',()=>{
    release();ink.length=0;paint();clear.disabled=true;status.textContent='Холст очищен.';
  },options);
  play.addEventListener('click',async()=>{
    resetPlayback();
    const job=new AbortController();playing=job;
    play.setAttribute('aria-pressed','true');play.textContent='Начать показ заново';
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    try{
      for(const [i,path] of paths.entries()){
        if(job.signal.aborted)return;
        status.textContent='Черта '+(i+1)+' из '+paths.length;
        path.style.visibility='visible';
        const length=path.getTotalLength();
        const animation=path.animate([{strokeDasharray:length,strokeDashoffset:length},{strokeDasharray:length,strokeDashoffset:0}],
          {duration:reduced?170:360+Math.min(240,length*2),fill:'both',easing:'linear'});
        await animation.finished;
      }
      if(playing===job){play.setAttribute('aria-pressed','false');play.textContent='Повторить написание';status.textContent='Показ завершён.';}
    }catch(error){if(!job.signal.aborted)throw error;}
  },options);
  const resize=new ResizeObserver(drawSoon);resize.observe(board);
  updateHints();
  return ()=>{lifetime.abort();resetPlayback();release();resize.disconnect();cancelAnimationFrame(frame);};
}
