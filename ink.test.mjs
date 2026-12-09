import test from 'node:test';
import assert from 'node:assert/strict';
import {setupInk,smoothInkPoint,traceInk} from './dist/ink.mjs';

const at=(x,y,time=0)=>({x,y,time});
function recorder(){
  const operations=[];
  return {
    operations,
    context:Object.fromEntries(['beginPath','moveTo','lineTo','quadraticCurveTo','arc','fill','stroke','clearRect','setTransform']
      .map(name=>[name,(...args)=>operations.push([name,...args])]))
  };
}

test('smoothing removes small jitter without moving corners, tips or taps',()=>{
  const jitter=at(5,.75,20),a=at(0,0),c=at(10,0,40);
  const adjusted=smoothInkPoint(a,jitter,c,1);
  const fast=smoothInkPoint(a,at(5,.75,1),at(10,0,2),1);
  assert.ok(adjusted.y<fast.y&&fast.y<jitter.y);
  assert.equal(smoothInkPoint(at(0,0),at(10,0),at(10,10),1).y,0);
  const {context,operations}=recorder();
  traceInk(context,[at(0,0),at(10,0),at(10,10),at(8,10)],1);
  assert.deepEqual(operations.slice(1,5),[['moveTo',0,0],['lineTo',10,0],['lineTo',10,10],['lineTo',8,10]]);
  traceInk(context,[at(2,3)],1);
  assert.equal(operations.at(-2)[0],'arc');
  assert.equal(operations.at(-1)[0],'fill');
});

test('pointer capture keeps raw points, frames, stroke boundaries and resized position',t=>{
  const {context,operations}=recorder();
  const paintQueue=new Map();
  let id=0,width=100,resize;
  const replacements={
    requestAnimationFrame:callback=>{paintQueue.set(++id,callback);return id;},
    cancelAnimationFrame:frame=>paintQueue.delete(frame),
    getComputedStyle:()=>({color:'black'}),
    devicePixelRatio:3,
    ResizeObserver:class{constructor(callback){resize=callback;}observe(){}disconnect(){}}
  };
  for(const [key,value] of Object.entries(replacements)){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key];});
  }
  class Canvas extends EventTarget{
    captured=null;
    getContext(){return context;}
    getBoundingClientRect(){return {left:0,top:0,width,height:width};}
    setPointerCapture(pointer){this.captured=pointer;}
    hasPointerCapture(pointer){return this.captured===pointer;}
    releasePointerCapture(){this.captured=null;}
  }
  const canvas=new Canvas(),board=setupInk(canvas);
  function fire(name,x,y,pointerId=1,points=[]){
    canvas.dispatchEvent(Object.assign(new Event(name,{cancelable:true}),{
      button:0,pointerId,clientX:x,clientY:y,getCoalescedEvents:()=>points
    }));
  }
  function frame(){
    const callbacks=[...paintQueue.values()];paintQueue.clear();callbacks.forEach(fn=>fn());
  }
  fire('pointerdown',10,10);
  fire('pointermove',70,10,1,[{clientX:30,clientY:10.5,timeStamp:1},{clientX:50,clientY:10,timeStamp:2}]);
  fire('pointerup',120,10);
  assert.equal(paintQueue.size,1);
  assert.deepEqual(board.rawDrawing(),{width:100,height:100,strokes:[[[10,30,50,70,100],[10,10.5,10,10,10]]]});
  assert.equal(canvas.captured,null);
  frame();assert.equal(canvas.width,300);
  const beforeResize=board.rawDrawing();
  width=50;resize();frame();
  assert.equal(canvas.width,150);assert.deepEqual(board.rawDrawing(),beforeResize);
  fire('pointerdown',25,25,2);
  fire('lostpointercapture',0,0,1);assert.equal(board.drawing,true);
  fire('pointercancel',0,0,2);assert.equal(board.drawing,false);
  assert.deepEqual(board.rawDrawing().strokes.at(-1),[[50],[50]]);
  board.undo();assert.deepEqual(board.rawDrawing(),beforeResize);
  board.clear();frame();assert.equal(board.length,0);
  assert.ok(operations.some(operation=>operation[0]==='quadraticCurveTo'));
  board.dispose();
});
