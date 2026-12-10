const shape = '<path d="M0 1C-7-2-14-9-12-16c1-4 6-6 10-3 2 1 2 3 3 4 1-2 2-4 4-5 5-2 10 2 9 7-1 6-7 11-14 14Z"/>';
const flower = '<g id="sakura-flower">'+shape
  +[72,144,216,288].map(angle=>'<g transform="rotate('+angle+')">'+shape+'</g>').join('')
  +'<path d="M-4 1 2-4m-1 7 5 3m-8-7-5-4m6 4 3 5m-1-5 6-2"/>'
  +'<path d="M-7-4h.4m9-1h.5m4 2h.4m-1 9h.4m-5-2h.4"/></g>';

export function SakuraCorner({variant}) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 392 270');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  svg.setAttribute('class','sakura-corner');
  svg.dataset.variant=variant;
  svg.innerHTML='<defs>'+flower+'</defs><g fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">'
    +'<path d="M409 3C369 27 334 44 300 66c-26 17-45 35-78 53-40 22-85 23-127 47-26 15-48 30-70 52"/>'
    +'<path d="M405 12c-38 24-76 41-106 60-31 19-48 37-74 48m73-53c-14-22-31-35-54-44-17-7-34-9-47-13m61 91c1 20-2 36-14 49-8 9-17 15-21 28m-56-38c-7-18-20-26-33-32-11-5-21-6-31-7m-38 58c2 11-2 27-11 41-5 8-11 14-14 24m269-168c-4-13-10-25-18-31"/>'
    +'<path d="M98 166c-10-2-20-2-32 2m158-49c12 6 24 5 35-1m41-52c4 6 7 7 12 11m-176 33-9-14"/>'
    +'<use href="#sakura-flower" transform="translate(194 31) rotate(-19) scale(1.15)"/>'
    +'<use href="#sakura-flower" transform="translate(314 103) rotate(22) scale(1.25)"/>'
    +'<use href="#sakura-flower" transform="translate(223 188) rotate(17) scale(.95)"/>'
    +'<use href="#sakura-flower" transform="translate(103 102) rotate(-12) scale(.9)"/>'
    +'<use href="#sakura-flower" transform="translate(61 231) rotate(20) scale(.8)"/></g>';
  return svg;
}

const storageKey='jp-cards.petals.v1';
const TAU=Math.PI*2;
function enabled(){
  try{return localStorage.getItem(storageKey)==='on';}catch{return false;}
}
function paintPetal(context,x,y,size,angle,color,alpha){
  context.save();
  context.translate(x,y);
  context.rotate(angle);
  context.scale(size,size);
  context.globalAlpha=alpha;
  context.fillStyle=color;
  context.beginPath();
  context.moveTo(0,0.76);
  context.bezierCurveTo(-0.28,0.48,-0.62,0.12,-0.56,-0.23);
  context.bezierCurveTo(-0.51,-0.58,-0.17,-0.74,0,-0.4);
  context.bezierCurveTo(0.18,-0.74,0.53,-0.64,0.56,-0.31);
  context.bezierCurveTo(0.61,0.07,0.26,0.53,0,0.76);
  context.fill();
  context.restore();
}
export function setupDecoration() {
  const layer=document.createElement('div');
  layer.className='sakura-layer';
  layer.setAttribute('aria-hidden','true');
  const canvas=document.createElement('canvas');
  const corner=SakuraCorner({variant:'hero'});
  canvas.className='sakura-petals';
  layer.append(canvas,corner);
  document.body.prepend(layer);
  const ctx=canvas.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const small=matchMedia('(max-width: 700px)');
  const palette=['--petal-peach','--petal-rose'];
  const seeds=Array.from({length:16},(_,i)=>({
    x:Math.random(),
    phase:Math.random(),
    duration:14+Math.random()*12,
    sway:20+Math.random()*40,
    wobble:Math.random()*TAU,
    size:7+Math.random()*9,
    rotation:Math.PI*(1+Math.random())*(i%2?1:-1),
    alpha:0.12+Math.random()*0.16
  }));
  let width=0,height=0,home=true,on=enabled(),last=null,elapsed=0,frame=0,colors=[];
  const toggle=document.querySelector('#petals-setting');
  if(toggle)toggle.checked=on;
  function refreshColors(){
    const style=getComputedStyle(document.documentElement);
    colors=palette.map(name=>style.getPropertyValue(name).trim());
  }
  function resize(){
    width=canvas.clientWidth;
    height=canvas.clientHeight;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(width*dpr);
    canvas.height=Math.round(height*dpr);
    ctx?.setTransform(dpr,0,0,dpr,0,0);
  }
  function draw(){
    if(!ctx)return;
    ctx.clearRect(0,0,width,height);
    if(reduced.matches){
      [[52,162,10,0.5],[84,212,12,1.2],[28,247,8,-0.5]].forEach(([x,y,size,angle],i)=>{
        paintPetal(ctx,width-x,y,size,angle,colors[i%2],0.22);
      });
      return;
    }
    seeds.slice(0,small.matches?9:16).forEach((seed,i)=>{
      const progress=(elapsed/seed.duration+seed.phase)%1;
      const x=seed.x*(width+44)-22+Math.sin(progress*TAU+seed.wobble)*seed.sway*0.5;
      const y=-24+progress*(height+48);
      paintPetal(ctx,x,y,seed.size,seed.wobble+progress*seed.rotation,colors[i%2],seed.alpha);
    });
  }
  function animate(now){
    frame=0;
    if(last!==null)elapsed+=Math.min(0.05,(now-last)/1000);
    last=now;
    draw();
    synchronize();
  }
  function synchronize(){
    const visible=home&&on;
    canvas.hidden=!visible;
    if(visible&&(!width||!height))resize();
    const animateNow=visible&&!document.hidden&&!reduced.matches&&ctx;
    if(!animateNow){
      if(frame)cancelAnimationFrame(frame);
      frame=0;last=null;
      if(visible&&!document.hidden&&reduced.matches)draw();
      return;
    }
    if(!frame)frame=requestAnimationFrame(animate);
  }
  const resized=()=>{resize();synchronize();};
  window.addEventListener('resize',resized);
  document.addEventListener('visibilitychange',synchronize);
  reduced.addEventListener('change',synchronize);
  toggle?.addEventListener('change',()=>{
    on=toggle.checked;
    try{localStorage.setItem(storageKey,on?'on':'off');}catch{}
    synchronize();
  });
  refreshColors();
  resize();
  return {
    update(isHome){
      home=isHome;
      corner.dataset.variant=home?'hero':'small';
      refreshColors();
      if(home&&on&&(canvas.hidden||!width)) {
        canvas.hidden=false;
        resize();
      }
      synchronize();
    }
  };
}
