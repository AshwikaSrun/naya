import { buildUnifiedVerdict } from '../lib/verdict/unified';
let fail=0; const ok=(n:string,c:boolean,x='')=>{if(!c){fail++;console.log(`  FAIL ${n} ${x}`)}else console.log(`  ok   ${n}`)};
const ME = { chestMin:22, chestMax:25, keptCount:4 };
const GOOD_TASTE = { score:0.85, matched:['carhartt','workwear','90s'] };
const FAIR = { median:180, sampleSize:40 };

console.log('\nintegrity vetoes everything');
const liar = buildUnifiedVerdict(
  { title:'Carhartt RNJ001 Detroit Jacket', price:60, source:'grailed', measurements:{ pitToPit:18.5, shoulder:20 } },
  { fitProfile:ME, taste:GOOD_TASTE, price:FAIR });
ok('cheap + on-taste + contradictory -> skip', liar.call==='skip', liar.call);
ok('  high confidence in the skip', liar.confidence==='high');
ok('  offers a re-measure message', liar.action?.kind==='ask_seller');

console.log('\nno fit profile -> asks for one');
const noProf = buildUnifiedVerdict({ title:'Carhartt Detroit Jacket Size M', price:150, source:'grailed' },
  { fitProfile:null, taste:GOOD_TASTE, price:FAIR });
ok('cant_tell', noProf.call==='cant_tell');
ok('  action is set_fit', noProf.action?.kind==='set_fit');

console.log('\nunknown fit is never dressed up');
const unk = buildUnifiedVerdict({ title:'Vintage flannel shirt', price:40, source:'depop' },
  { fitProfile:ME, taste:GOOD_TASTE, price:FAIR });
ok('cant_tell despite great taste match', unk.call==='cant_tell', unk.call);
ok('  headline admits it', /can.t call the fit|can.t tell/i.test(unk.headline), unk.headline);
ok('  gives a seller message', !!unk.action?.message);

console.log('\nwrong size kills a perfect match');
const tooBig = buildUnifiedVerdict(
  { title:'Carhartt Detroit Jacket', price:150, source:'grailed', measurements:{ pitToPit:29 } },
  { fitProfile:ME, taste:GOOD_TASTE, price:FAIR });
ok('skip', tooBig.call==='skip');
ok('  headline names the problem', tooBig.headline==='Right jacket, wrong size.', tooBig.headline);

console.log('\nthe full yes');
const perfect = buildUnifiedVerdict(
  { title:'Carhartt Detroit Jacket', price:150, source:'grailed', measurements:{ pitToPit:23.5 } },
  { fitProfile:ME, taste:GOOD_TASTE, price:FAIR });
ok('get_it', perfect.call==='get_it', perfect.call);
ok('  headline is decisive', perfect.headline==='Get it.');
ok('  high confidence', perfect.confidence==='high');

console.log('\nmeasured fit but overpriced');
const pricey = buildUnifiedVerdict(
  { title:'Carhartt Detroit Jacket', price:400, source:'grailed', measurements:{ pitToPit:23.5 } },
  { fitProfile:ME, taste:GOOD_TASTE, price:FAIR });
ok('maybe, not get_it', pricey.call==='maybe', pricey.call);
ok('  says you are overpaying', /overpay/i.test(pricey.headline), pricey.headline);

console.log('\nsize-table fit downgrades confidence, still actionable');
const tbl = buildUnifiedVerdict({ title:'Carhartt Detroit Jacket Size M Tall', price:150, source:'grailed' },
  { fitProfile:ME, taste:GOOD_TASTE, price:FAIR });
ok('worth_it not get_it', tbl.call==='worth_it', tbl.call);
ok('  medium confidence', tbl.confidence==='medium');
ok('  still asks for the measurement', tbl.action?.kind==='ask_seller');

console.log('\nfour dimensions always present');
ok('4 dims', perfect.dimensions.length===4);
ok('dims named', perfect.dimensions.map(d=>d.key).join()==='taste,fit,price,integrity');

console.log(fail===0?'\nAll assertions passed.\n':`\n${fail} FAILED\n`);
process.exit(fail?1:0);
