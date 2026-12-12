import {readFileSync} from 'node:fs';
import {rankInk} from '../server/tegaki-shape.mjs';
import {templates} from '../server/tegaki-templates.mjs';
import {handwrittenVariants} from '../server/tegaki-variants.mjs';
import {catalogTemplates} from '../server/tegaki-catalog-templates.mjs';
import {animCjkTemplates} from '../src/tegaki-data/animcjk-shapes.mjs';
const file=process.argv[2];
if(!file)throw Error('Pass a local copy of AnimCJK graphicsJa.txt');
const common=[...templates,...handwrittenVariants];
const known=new Set(common.map(x=>x[0]));
const rare=new Set(catalogTemplates.map(x=>x[0]));
const pool=readFileSync(file,'utf8').trim().split('\n').map(JSON.parse)
  .filter(({character,medians})=>(known.has(character)||rare.has(character))&&medians?.length&&medians.every(s=>s.length));
const pick=(list,n)=>Array.from({length:Math.min(n,list.length)},(_,i)=>list[Math.floor(i*list.length/Math.min(n,list.length))]);
function run(list,wobbled,includeReference=false){
  const result={n:list.length,oldTop1:0,oldTop5:0,newTop1:0,newTop5:0,newTop10:0,elapsedMs:0};
  const start=performance.now();
  for(const {character,medians} of list){
    const strokes=medians.map((s,i)=>[s.map(([x],k)=>x+(wobbled?12*Math.sin(k+i):0)),
      s.map(([,y],k)=>900-y+(wobbled?14*Math.cos(k+i):0))]);
    const base=rankInk(strokes,common);
    const primary=includeReference?rankInk(strokes,[...common,...animCjkTemplates]):base;
    const secondary=rankInk(strokes,catalogTemplates).map(x=>({...x,score:x.score+.24}));
    const merged=[...primary,...secondary].sort((a,b)=>a.score-b.score);
    const rank=merged.findIndex(x=>x.sign===character);
    const old=base.findIndex(x=>x.sign===character);
    result.oldTop1+=+(old===0);result.oldTop5+=+(old>=0&&old<5);
    result.newTop1+=+(rank===0);result.newTop5+=+(rank>=0&&rank<5);result.newTop10+=+(rank>=0&&rank<10);
  }
  result.elapsedMs=Math.round(performance.now()-start);
  return result;
}
const rarePool=pool.filter(x=>rare.has(x.character));
const commonPool=pool.filter(x=>known.has(x.character)&&!rare.has(x.character));
const r={reference:pool.length,overlapRare:rarePool.length,
  common:run(pick(commonPool,320),false),
  rare:run(pick(rarePool,320),false),
  perturbedRare:run(pick(rarePool,320),true),
  inSourcePerturbedRare:run(pick(rarePool,320),true,true)};
console.log(JSON.stringify(r,null,2));
