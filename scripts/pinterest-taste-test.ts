import { extractTaste, mergeIntoProfile } from '../lib/pinterest/tasteFromPins';

let fail = 0;
const ok = (n: string, cond: boolean, extra = '') => {
  if (!cond) { fail++; console.log(`  FAIL ${n} ${extra}`); } else console.log(`  ok   ${n}`);
};

console.log('\na workwear/vintage pinterest');
const boards = [
  { id: 'b1', name: '90s workwear', pin_count: 240 },
  { id: 'b2', name: 'carhartt inspo', pin_count: 120 },
  { id: 'b3', name: 'baggy denim y2k', pin_count: 60 },
  { id: 'b4', name: 'apartment plants', pin_count: 300 },
];
const pins = [
  { id:'p1', title:'faded carhartt detroit jacket', description:'workwear vintage', link:'https://grailed.com/x' },
  { id:'p2', title:'levis 501 raw denim', description:'90s', link:'https://depop.com/y' },
  { id:'p3', title:'brown chore coat', description:'utilitarian earth tones' },
  { id:'p4', title:'baggy jeans outfit', description:'y2k skater' },
  { id:'p5', title:'sourdough starter recipe', description:'baking' },
  { id:'p6', title:'monstera care guide', description:'plants' },
  { id:'p7', title:'carhartt beanie', description:'streetwear' },
  { id:'p8', title:'vintage flannel', description:'grunge 90s' },
];
const t = extractTaste(boards, pins);
console.log('   ', JSON.stringify({b:t.preferred_brands,c:t.preferred_categories,s:t.style_tags,e:t.era_preference,conf:t.confidence}));
ok('finds carhartt', t.preferred_brands.includes('carhartt'));
ok('finds levis', t.preferred_brands.some(b=>b.startsWith('levi')));
ok('finds outerwear', t.preferred_categories.includes('outerwear'));
ok('finds denim', t.preferred_categories.includes('denim'));
ok('finds workwear style', t.style_tags.includes('workwear'));
ok('finds 90s era', t.era_preference.includes('90s'));
ok('finds y2k era', t.era_preference.includes('y2k'));
ok('non-fashion pins ignored', t.ignoredPins >= 2, `ignored=${t.ignoredPins}`);
ok('confidence is capped on a small sample', t.confidence <= 0.5, `conf=${t.confidence}`);

console.log('\na pinterest with no fashion at all — must abstain');
const noFash = extractTaste(
  [{ id:'b1', name:'recipes', pin_count: 400 }, { id:'b2', name:'garden ideas', pin_count: 200 }],
  Array.from({length:40},(_,i)=>({ id:`p${i}`, title:'slow cooker chili', description:'dinner' })),
);
ok('no brands invented', noFash.preferred_brands.length === 0);
ok('no categories invented', noFash.preferred_categories.length === 0);
ok('low confidence', noFash.confidence < 0.35, `conf=${noFash.confidence}`);

console.log('\nsingle stray mention must not become a preference');
const stray = extractTaste([{ id:'b1', name:'random', pin_count: 5 }], [
  { id:'p1', title:'gucci bag once', description:'' },
  ...Array.from({length:30},(_,i)=>({ id:`q${i}`, title:'carhartt jacket', description:'workwear' })),
]);
ok('repeated brand kept', stray.preferred_brands.includes('carhartt'));
ok('one-off brand dropped', !stray.preferred_brands.includes('gucci'));

console.log('\nmerge rules');
const base = { preferred_brands:['nike'], preferred_categories:['footwear'], style_tags:['minimal'], era_preference:['2010s'] };
const merged = mergeIntoProfile(base, t);
ok('applies above threshold', merged.applied);
ok('unions, never replaces', merged.profile.preferred_brands.includes('nike') && merged.profile.preferred_brands.includes('carhartt'));
const blocked = mergeIntoProfile(base, noFash);
ok('low confidence does not pollute', !blocked.applied);
ok('  profile untouched', JSON.stringify(blocked.profile) === JSON.stringify(base));

console.log('\nempty input is safe');
const empty = extractTaste([], []);
ok('no crash, zero confidence', empty.confidence === 0 && empty.preferred_brands.length === 0);

console.log(fail === 0 ? '\nAll assertions passed.\n' : `\n${fail} FAILED\n`);
process.exit(fail ? 1 : 0);
