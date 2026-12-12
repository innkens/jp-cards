import {inkCells} from './tegaki-shape.mjs';

// Alternate handwritten proportions; original positions, separate from KanjiVG.
// This variant compresses the three upper-left horizontals, slopes the
// crossbar of 寸 and writes the bottom 心 wider than the printed reference.
const comfort=[
 [[12,13],[38,6],[40,7],[36,22]], [[14,16],[14,30],[11,47],[7,59]], [[15,29],[36,22]],
 [[16,40],[35,34]], [[15,48],[38,43]], [[25,46],[24,57],[21,62],[17,58]],
 [[20,53],[13,63]], [[29,54],[35,60],[45,63]], [[45,20],[64,14],[80,12]],
 [[60,2],[62,14],[66,35],[68,54],[66,61],[55,54]], [[47,30],[56,38]],
 [[19,73],[10,85]], [[31,80],[26,88],[29,92],[56,94],[64,92],[51,82]],
 [[39,70],[49,76]], [[66,66],[82,76]]
];
export const handwrittenVariants=[
  ['慰',comfort.length,String.fromCharCode(...inkCells(comfort).map(cell=>cell+0x100)),1]
];
