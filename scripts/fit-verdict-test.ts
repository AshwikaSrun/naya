import { buildVerdict, profileFromKeptGarments } from '../lib/fit/verdict';
import { detectSize, detectArchetype } from '../lib/fit/archetypes';

let fail = 0;
const eq = (n: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fail++; console.log(`  FAIL ${n}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
  else console.log(`  ok   ${n}`);
};
const has = (n: string, hay: string[], needle: string) => {
  const ok = hay.some(s => s.toLowerCase().includes(needle.toLowerCase()));
  if (!ok) { fail++; console.log(`  FAIL ${n}\n    none of ${JSON.stringify(hay)} contains "${needle}"`); }
  else console.log(`  ok   ${n}`);
};

const ME = { chestMin: 22, chestMax: 25, keptCount: 4 } as const;

console.log('\nsize + archetype detection');
eq('XXL not read as L', detectSize('Vintage Y2k J97 Detroit Jacket. XXL Tall'), 'XXL');
eq('explicit "Size M"', detectSize('Carhartt Detroit Jacket Size M Tall'), 'M');
eq('XLT reads XL', detectSize('Vtg J97 DKB Brown Carhartt Detroit Jacket. Size XLT'), 'XL');
eq('no size -> null', detectSize('Sun faded Sandstone Carhartt blanket lined detroit jacket'), null);
eq('detroit archetype', detectArchetype('Vintage Carhartt J97 Detroit Jacket')?.id, 'carhartt_detroit');
eq('unknown garment -> null', detectArchetype('Levis 501 Vintage Jeans 32x30'), null);

console.log('\nabstention — the behaviour that matters most');
const noProfile = buildVerdict({ title: 'Carhartt Detroit Jacket Size M', price: 150, source: 'grailed' }, null);
eq('no profile -> unknown', noProfile.call, 'unknown');
eq('no profile -> no confidence', noProfile.confidence, 'none');

const unmeasured = buildVerdict({ title: 'Levis 501 Vintage Jeans 32x30', price: 55, source: 'ebay' }, ME);
eq('unmeasured archetype -> unknown', unmeasured.call, 'unknown');
eq('  and basis none', unmeasured.basis, 'none');
has('  explains why', unmeasured.reasons, "hasn't measured");
has('  offers a fix', unmeasured.askSeller, 'pit-to-pit');

const noSize = buildVerdict({ title: 'Sun faded Carhartt blanket lined detroit jacket', price: 175, source: 'grailed' }, ME);
eq('archetype but no size -> unknown', noSize.call, 'unknown');

console.log('\nsize-table path (no seller measurements)');
const tbl = buildVerdict({ title: 'Carhartt Detroit Jacket Size M Tall', price: 260, source: 'grailed' }, ME);
eq('basis is size_table', tbl.basis, 'size_table');
eq('never claims "fits" off a table', tbl.call, 'probably_fits');
eq('never high confidence off a table', tbl.confidence === 'high', false);
eq('estimate is the measured M mean', tbl.estimatedChest, 23);
eq('margin is half the measured spread', tbl.estimatedChestMargin, 0.75);
has('asks for the measurement', tbl.askSeller, 'ten seconds');

const big = buildVerdict({ title: 'Vintage 2000 Carhartt J97PTL Detroit Jacket. Tagged 2XL', price: 180, source: 'grailed' }, ME);
eq('XXL vs 22-25in range -> probably not', big.call, 'probably_not');

console.log('\nL/XL overlap must be disclosed');
const lge = buildVerdict({ title: 'Vintage Carhartt Detroit Jacket L', price: 215, source: 'grailed' }, ME);
has('overlap flagged', lge.flags, 'overlaps');

console.log('\nseller-measured path');
const measured = buildVerdict(
  { title: 'Carhartt Detroit Jacket', price: 175, source: 'grailed', measurements: { pitToPit: 23.5 } }, ME);
eq('basis is seller_measurements', measured.basis, 'seller_measurements');
eq('can say fits', measured.call, 'fits');
eq('high confidence with 4 kept', measured.confidence, 'high');

const tooBig = buildVerdict(
  { title: 'Carhartt Detroit Jacket', price: 175, source: 'grailed', measurements: { pitToPit: 29 } }, ME);
eq('29in vs 22-25 -> probably not', tooBig.call, 'probably_not');

console.log('\nlisting-integrity flag (the real 91174360 case)');
const liar = buildVerdict(
  { title: 'Carhartt RNJ001 Detroit Jacket', price: 300, source: 'grailed',
    measurements: { pitToPit: 18.5, shoulder: 20 } }, ME);
has('contradiction flagged', liar.flags, "don't add up");
eq('refuses to call it', liar.call, 'unknown');
eq('confidence drops to low', liar.confidence, 'low');

console.log('\nprofile from kept garments');
eq('range from kept', profileFromKeptGarments([{pitToPit:23},{pitToPit:25},{pitToPit:22}]),
   { chestMin: 22, chestMax: 25, keptCount: 3 });
eq('empty is safe', profileFromKeptGarments([]), { keptCount: 0 });

console.log(fail === 0 ? '\nAll assertions passed.\n' : `\n${fail} FAILED\n`);
process.exit(fail ? 1 : 0);
