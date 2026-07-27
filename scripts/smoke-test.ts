import { extractMeasurements, shoulderChestAnomaly } from '../lib/sources/shopify/measurements';
import { normalizeTags, toNayaListing } from '../lib/sources/shopify/fetchStore';
import { VINTAGE_STORES, storesByTier, ingestPriority } from '../lib/sources/shopify/stores';

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
  else console.log(`  ok   ${name}`);
};

console.log('\nmeasurement parser');
eq('pit to pit + length', extractMeasurements('<p>Measurements: Pit to Pit: 23" Length: 29"</p>').measurements, { pitToPit: 23, length: 29 });
eq('cm converts to inches', extractMeasurements('Chest: 50cm Length: 73cm').measurements, { pitToPit: 19.7, length: 28.7 });
eq('paren unit + full circumference halved', extractMeasurements('Chest (in): 44 Length (in): 27').measurements, { pitToPit: 22, length: 27 });
eq('circumference flagged', extractMeasurements('Chest (in): 44 Length (in): 27').chestHalvedFromCircumference, true);
eq('doubled single quote', extractMeasurements("Chest: 23.0'' Length: 30.0''").measurements, { pitToPit: 23, length: 30 });
eq('curly quotes', extractMeasurements('Pit to Pit: 21” Length: 26”').measurements, { pitToPit: 21, length: 26 });
eq('header-declared units, bare numbers', extractMeasurements('Approximate measurements taken laying flat, in inches: Waist: 14 Shoulder: 14').measurements, { shoulder: 14, waist: 14 });
eq('bag dims are NOT garment measurements', extractMeasurements('Measurements: width: 10"/26cm x height: 5"/13.5cm x depth: 6.5"/17cm').found, []);
eq('implausible value rejected', extractMeasurements('Length: 2"').found, []);
eq('no measurements -> empty', extractMeasurements('<p>Great gently used condition, no flaws.</p>').found, []);
eq('declared but unparsed is flagged', extractMeasurements('Approximate measurements taken laying flat, in inches').suspectedMiss, true);
eq('br treated as separator', extractMeasurements('Chest: 22"<br>Length: 27"').measurements, { pitToPit: 22, length: 27 });

console.log('\ngeometry gate (must abstain unless told the garment class)');
eq('abstains by default', shoulderChestAnomaly({ shoulder: 20, pitToPit: 18.5 }), null);
eq('flags impossible on structured', shoulderChestAnomaly({ shoulder: 20, pitToPit: 18.5 }, 'structured_setin')?.implausible, true);
eq('passes normal on structured', shoulderChestAnomaly({ shoulder: 19, pitToPit: 23.5 }, 'structured_setin')?.implausible, false);
eq('abstains when chest convention ambiguous', shoulderChestAnomaly({ shoulder: 19, pitToPit: 36 }, 'structured_setin', { chestConventionAmbiguous: true }), null);

console.log('\ntags normalisation (the documented cross-store inconsistency)');
eq('array passthrough', normalizeTags(['vintage', 'carhartt']), ['vintage', 'carhartt']);
eq('comma string split', normalizeTags('vintage, carhartt , workwear'), ['vintage', 'carhartt', 'workwear']);
eq('null safe', normalizeTags(null), []);

console.log('\nlisting mapping');
const l = toNayaListing('cobblestore.com', {
  id: 1, title: 'Vintage Carhartt Detroit Jacket', handle: 'vtg-carhartt', vendor: 'Carhartt',
  product_type: 'Jacket', tags: 'vintage,carhartt', published_at: '2026-07-01',
  body_html: 'Measurements: Pit to Pit: 25" Length: 27"',
  variants: [{ id: 9, title: 'L', price: '120.00', compare_at_price: '160.00', available: true, sku: 'X' }],
  images: [{ src: 'https://img/1.jpg' }],
});
eq('price', l?.price, 120);
eq('discount computed', l?.discountPercent, 25);
eq('url built from handle', l?.url, 'https://cobblestore.com/products/vtg-carhartt');
eq('measurements attached', l?.measurements, { pitToPit: 25, length: 27 });
eq('tags normalised', l?.tags, ['vintage', 'carhartt']);

console.log('\nstore registry');
eq('rich tier count', storesByTier('rich').length, 7);
eq('priority is measurement-desc', ingestPriority()[0], 'cobblestore.com');
eq('every store has a sample size', VINTAGE_STORES.every(s => s.sampled > 0), true);

console.log(fail === 0 ? '\nAll assertions passed.\n' : `\n${fail} FAILED\n`);
process.exit(fail === 0 ? 0 : 1);
