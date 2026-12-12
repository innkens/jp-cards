import {readFileSync,writeFileSync} from 'node:fs';
import {inkCells} from '../server/tegaki-shape.mjs';
import {catalogTemplates} from '../server/tegaki-catalog-templates.mjs';
const file=process.argv[2];
if(!file)throw Error('Pass the pinned AnimCJK graphicsJa.txt release file.');
const extra=new Set(catalogTemplates.map(([sign])=>sign));
const result=readFileSync(file,'utf8').trim().split('\n').map(JSON.parse)
  .filter(({character,medians})=>extra.has(character)&&medians?.length&&medians.every(s=>s.length))
  .map(({character,medians})=>[character,medians.length,String.fromCharCode(...inkCells(medians.map(s=>s.map(([x,y])=>[x,-y]))).map(i=>i+256)),1]);
if(result.length!==525)throw Error('Unexpected coverage; verify the pinned source and catalog.');
writeFileSync(new URL('../src/tegaki-data/animcjk-shapes.mjs',import.meta.url),
  '// AnimCJK (c) 2016–2026 FM&SH; derivatives of Arphic fonts (c) 1999 Arphic Technology Co., Ltd.\n'+
  '// Arphic Public License, no warranty; see ARPHICPL.TXT and ANIMCJK-COPYING.txt.\n'+
  '// Source: https://github.com/parsimonhi/animCJK/blob/5bcfadee2ecdea8f87bea22fef6985017b116191/graphicsJa.txt\n'+
  '// Modified 2026-12-12: selected catalog gaps, inverted Y, rasterized stroke centerlines on a 16×16 grid.\n'+
  'export const animCjkTemplates='+JSON.stringify(result)+';\n');
