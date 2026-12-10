const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);

function corner(a,b,c,pixel){
  const inX=b.x-a.x,inY=b.y-a.y,outX=c.x-b.x,outY=c.y-b.y;
  const left=Math.hypot(inX,inY),right=Math.hypot(outX,outY);
  if(Math.min(left,right)<.65*pixel)return false;
  return (inX*outX+inY*outY)/(left*right)<.7;
}

// The latest input point is always the tip. Only intermediate points can move.
export function smoothInkPoint(before,point,after,pixel){
  if(!before||!after||corner(before,point,after,pixel))return point;
  const first=distance(before,point),second=distance(point,after);
  const length=first+second;
  if(length===0)return point;
  const speed=length/Math.max(1,after.time-before.time)/pixel;
  const strength=.48/(1+speed*.9);
  const fraction=first/length;
  const dx=before.x+(after.x-before.x)*fraction-point.x;
  const dy=before.y+(after.y-before.y)*fraction-point.y;
  const shift=Math.min(strength,.8*pixel/Math.max(Math.hypot(dx,dy),Number.EPSILON));
  return {...point,x:point.x+dx*shift,y:point.y+dy*shift};
}

export function traceInk(context,points,pixel){
  const first=points[0];
  context.beginPath();
  if(points.length===1){
    context.arc(first.x,first.y,context.lineWidth/2,0,Math.PI*2);
    context.fill();
    return;
  }
  context.moveTo(first.x,first.y);
  for(let i=1;i<points.length-1;i++){
    const previous=points[i-1],point=points[i],next=points[i+1];
    if(corner(previous,point,next,pixel))context.lineTo(point.x,point.y);
    else context.quadraticCurveTo(point.x,point.y,(point.x+next.x)/2,(point.y+next.y)/2);
  }
  const last=points.at(-1);
  context.lineTo(last.x,last.y);context.stroke();
}

export function setupInk(canvas,{coordinateSize,lineWidth=3.5,onStart,onChange}={}){
  const context=canvas.getContext('2d');
  const life=new AbortController();
  const listening={signal:life.signal};
  const strokes=[];
  let side=coordinateSize??0,pointer=null,frame=0;

  function redraw(){
    frame=0;
    const width=canvas.getBoundingClientRect().width;
    if(!width)return;
    const pixels=Math.max(1,Math.round(width*Math.max(globalThis.devicePixelRatio||1,2)));
    if(canvas.width!==pixels||canvas.height!==pixels){canvas.width=pixels;canvas.height=pixels;}
    context.setTransform(1,0,0,1,0,0);
    context.clearRect(0,0,pixels,pixels);
    if(!side)return;
    const pixel=side/width;
    context.setTransform(pixels/side,0,0,pixels/side,0,0);
    context.lineWidth=lineWidth*pixel;
    context.lineCap=context.lineJoin='round';
    context.strokeStyle=context.fillStyle=getComputedStyle(canvas).color;
    for(const {visible} of strokes)traceInk(context,visible,pixel);
  }
  function schedule(){
    if(!frame)frame=requestAnimationFrame(redraw);
  }
  function append(event,rect){
    const {raw,visible}=strokes.at(-1);
    const bound=value=>Math.max(0,Math.min(side,value));
    const point={x:bound(side*(event.clientX-rect.left)/rect.width),
      y:bound(side*(event.clientY-rect.top)/rect.height),time:event.timeStamp};
    const previous=raw.at(-1);
    if(previous&&distance(previous,point)===0)return;
    if(raw.length>1)visible[visible.length-1]=smoothInkPoint(raw.at(-2),previous,point,side/rect.width);
    raw.push(point);visible.push(point);
  }
  function finish(){
    if(pointer===null)return;
    const id=pointer;pointer=null;
    if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    onChange?.();
  }
  canvas.addEventListener('pointerdown',event=>{
    if(pointer!==null||event.button!==0)return;
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    event.preventDefault();
    side ||= rect.width;
    pointer=event.pointerId;canvas.setPointerCapture(pointer);
    strokes.push({raw:[],visible:[]});
    append(event,rect);onStart?.();onChange?.();schedule();
  },listening);
  canvas.addEventListener('pointermove',event=>{
    if(event.pointerId!==pointer)return;
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    for(const point of event.getCoalescedEvents?.()??[])append(point,rect);
    append(event,rect);schedule();
  },listening);
  canvas.addEventListener('pointerup',event=>{
    if(event.pointerId!==pointer)return;
    const rect=canvas.getBoundingClientRect();
    if(rect.width&&rect.height)append(event,rect);
    finish();schedule();
  },listening);
  for(const name of ['pointercancel','lostpointercapture']){
    canvas.addEventListener(name,event=>{if(event.pointerId===pointer)finish();},listening);
  }
  const observer=new ResizeObserver(schedule);
  observer.observe(canvas);
  schedule();
  function afterEdit(){
    if(!strokes.length)side=coordinateSize??0;
    onChange?.();schedule();
  }
  return {
    get length(){return strokes.length;},
    get drawing(){return pointer!==null;},
    refresh:schedule,
    rawDrawing(){
      return {width:side,height:side,strokes:strokes.map(({raw})=>[raw.map(p=>p.x),raw.map(p=>p.y)])};
    },
    clear(){finish();strokes.length=0;afterEdit();},
    undo(){finish();strokes.pop();afterEdit();},
    dispose(){life.abort();finish();observer.disconnect();cancelAnimationFrame(frame);}
  };
}
