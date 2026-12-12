export const shapeSize=16;
const cellCount=shapeSize**2;

export function inkCells(strokes){
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const stroke of strokes)for(const [x,y] of stroke){
    minX=Math.min(minX,x);minY=Math.min(minY,y);
    maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
  }
  const scale=(shapeSize-3)/Math.max(maxX-minX,maxY-minY,1e-6);
  const center=(shapeSize-1)/2;
  const cells=new Set();
  for(const stroke of strokes){
    let previous;
    for(const [x,y] of stroke){
      const px=(x-(minX+maxX)/2)*scale+center;
      const py=(y-(minY+maxY)/2)*scale+center;
      if(previous){
        const [fromX,fromY]=previous;
        const length=Math.max(1,Math.ceil(2*Math.hypot(px-fromX,py-fromY)));
        for(let step=1;step<length;step++){
          const fraction=step/length;
          cells.add(Math.round(fromX+(px-fromX)*fraction)+shapeSize*Math.round(fromY+(py-fromY)*fraction));
        }
      }
      cells.add(Math.round(px)+shapeSize*Math.round(py));
      previous=[px,py];
    }
  }
  return [...cells];
}

function distances(cells){
  const costs=new Float32Array(cellCount).fill(Infinity);
  for(const cell of cells)costs[cell]=0;
  for(let y=0;y<shapeSize;y++)for(let x=0;x<shapeSize;x++){
    const i=y*shapeSize+x;
    if(x)costs[i]=Math.min(costs[i],costs[i-1]+1);
    if(y)costs[i]=Math.min(costs[i],costs[i-shapeSize]+1);
    if(x&&y)costs[i]=Math.min(costs[i],costs[i-shapeSize-1]+1.414);
    if(x+1<shapeSize&&y)costs[i]=Math.min(costs[i],costs[i-shapeSize+1]+1.414);
  }
  for(let y=shapeSize-1;y>=0;y--)for(let x=shapeSize-1;x>=0;x--){
    const i=y*shapeSize+x;
    if(x+1<shapeSize)costs[i]=Math.min(costs[i],costs[i+1]+1);
    if(y+1<shapeSize)costs[i]=Math.min(costs[i],costs[i+shapeSize]+1);
    if(x&&y+1<shapeSize)costs[i]=Math.min(costs[i],costs[i+shapeSize-1]+1.414);
    if(x+1<shapeSize&&y+1<shapeSize)costs[i]=Math.min(costs[i],costs[i+shapeSize+1]+1.414);
  }
  return costs;
}

function averageDistance(cells,costs){
  let total=0;
  for(const i of cells)total+=costs[i];
  return total/cells.length;
}

export function rankInk(strokes,templates){
  const cells=inkCells(strokes.map(([x,y])=>x.map((value,index)=>[value,y[index]])));
  if(cells.length<3)return [];
  const costs=distances(cells);
  const shortlist=[];
  for(const [sign,count,shape,strokeFlex=0] of templates){
    const difference=Math.abs(strokes.length-count);
    if(difference>Math.max(2,Math.ceil(strokes.length*.3)))continue;
    let distance=0;
    for(let i=0;i<shape.length;i++)distance+=costs[shape.charCodeAt(i)-0x100];
    const strokePenalty=Math.max(0,difference-strokeFlex)*.36+Math.min(difference,strokeFlex)*.07;
    const score=distance/shape.length*.55+strokePenalty;
    if(shortlist.length===40&&score>=shortlist[39].score)continue;
    const points=Array.from(shape,char=>char.charCodeAt(0)-0x100);
    shortlist.push({sign,points,score});
    shortlist.sort((a,b)=>a.score-b.score);
    if(shortlist.length>40)shortlist.pop();
  }
  const bestBySign=new Map();
  for(const candidate of shortlist.map(({sign,points,score})=>({sign,score:score+averageDistance(cells,distances(points))*.45}))
    .sort((a,b)=>a.score-b.score)){
    if(candidate.score<=2.2&&!bestBySign.has(candidate.sign))bestBySign.set(candidate.sign,candidate);
  }
  return [...bestBySign.values()];
}

export function matchInk(strokes,templates){
  return rankInk(strokes,templates).slice(0,5).map(({sign})=>sign);
}
