/**
 * Verification harness for the Shopify measurement extractor.
 *
 * Runs the parser over every product captured from real vintage store feeds and
 * reports coverage per store, unit mix, geometry flags, and — most importantly —
 * "suspected misses": listings whose description clearly announces measurements
 * but from which nothing parsed. That number is the parser's to-do list, and
 * watching it go to zero is how you know the extractor is done.
 *
 * Run:  npx tsx scripts/eval-measurements.ts <feeds-dir>
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractMeasurements, declaresMeasurements, toPlainText } from '../lib/sources/shopify/measurements';
import { shoulderChestAnomaly } from '../lib/sources/shopify/measurements';

const dir = process.argv[2] ?? '/home/claude/shopify-probe/feeds';

interface Row {
  domain: string;
  title: string;
  body_html: string;
}

const rows: Row[] = [];
for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const parsed = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  for (const p of parsed) rows.push({ domain: p.domain ?? f.replace('.json', ''), title: p.title, body_html: p.body_html ?? '' });
}

interface Stat {
  total: number;
  parsed: number;
  declares: number;
  misses: number;
  fields: Record<string, number>;
  units: Record<string, number>;
  anomalies: number;
  comparable: number;
}

const byStore = new Map<string, Stat>();
let halved = 0;
let ambiguous = 0;
const missExamples: { domain: string; title: string; snippet: string }[] = [];
const anomalyExamples: { domain: string; title: string; ratio: number }[] = [];
const parsedExamples: { domain: string; title: string; ev: string }[] = [];

function stat(d: string): Stat {
  let s = byStore.get(d);
  if (!s) {
    s = { total: 0, parsed: 0, declares: 0, misses: 0, fields: {}, units: {}, anomalies: 0, comparable: 0 };
    byStore.set(d, s);
  }
  return s;
}

for (const r of rows) {
  const s = stat(r.domain);
  s.total += 1;

  const text = toPlainText(r.body_html);
  const declared = declaresMeasurements(text);
  if (declared) s.declares += 1;

  const ex = extractMeasurements(r.body_html);
  if (ex.chestHalvedFromCircumference) halved += 1;
  if (ex.chestConventionAmbiguous) ambiguous += 1;
  if (ex.found.length > 0) {
    s.parsed += 1;
    for (const f of ex.found) s.fields[f] = (s.fields[f] ?? 0) + 1;
    for (const u of ex.unitsSeen) s.units[u] = (s.units[u] ?? 0) + 1;
    if (parsedExamples.length < 12) {
      parsedExamples.push({ domain: r.domain, title: r.title.slice(0, 44), ev: Object.values(ex.evidence).join('  |  ').slice(0, 90) });
    }
  } else if (declared) {
    s.misses += 1;
    if (missExamples.length < 10) {
      const idx = text.search(/measurements?/i);
      missExamples.push({ domain: r.domain, title: r.title.slice(0, 40), snippet: text.slice(Math.max(0, idx - 20), idx + 130).replace(/\s+/g, ' ') });
    }
  }

  // Gated to structured set-in-sleeve garments only; see measurements.ts.
  const looksStructured = /jacket|coat|blazer|denim jacket|chore|parka|bomber/i.test(r.title);
  const geo = shoulderChestAnomaly(ex.measurements, looksStructured ? 'structured_setin' : 'relaxed_or_unknown', { chestConventionAmbiguous: ex.chestConventionAmbiguous });
  if (geo) {
    s.comparable += 1;
    if (geo.implausible) {
      s.anomalies += 1;
      if (anomalyExamples.length < 10) anomalyExamples.push({ domain: r.domain, title: r.title.slice(0, 44), ratio: geo.ratio });
    }
  }
}

const totals = [...byStore.values()].reduce(
  (a, s) => ({
    total: a.total + s.total,
    parsed: a.parsed + s.parsed,
    declares: a.declares + s.declares,
    misses: a.misses + s.misses,
    anomalies: a.anomalies + s.anomalies,
    comparable: a.comparable + s.comparable,
  }),
  { total: 0, parsed: 0, declares: 0, misses: 0, anomalies: 0, comparable: 0 },
);

const pct = (n: number, d: number) => (d === 0 ? '  -  ' : `${((n / d) * 100).toFixed(0).padStart(3)}%`);

console.log(`\n${'='.repeat(76)}`);
console.log('  SHOPIFY MEASUREMENT EXTRACTION — coverage by store');
console.log('='.repeat(76));
console.log(`${'store'.padEnd(30)}${'n'.padStart(5)}${'parsed'.padStart(9)}${'declared'.padStart(10)}${'missed'.padStart(8)}   units`);

const sorted = [...byStore.entries()].sort((a, b) => b[1].parsed / b[1].total - a[1].parsed / a[1].total);
for (const [d, s] of sorted) {
  const units = Object.keys(s.units).join('+') || '-';
  console.log(`${d.padEnd(30)}${String(s.total).padStart(5)}${pct(s.parsed, s.total).padStart(9)}${pct(s.declares, s.total).padStart(10)}${String(s.misses).padStart(8)}   ${units}`);
}

console.log('-'.repeat(76));
console.log(`${'ALL'.padEnd(30)}${String(totals.total).padStart(5)}${pct(totals.parsed, totals.total).padStart(9)}${pct(totals.declares, totals.total).padStart(10)}${String(totals.misses).padStart(8)}`);

console.log(`\nRecall on declared: ${totals.declares - totals.misses}/${totals.declares} listings that announce measurements yielded at least one parsed field (${pct(totals.declares - totals.misses, totals.declares).trim()}).`);
console.log(`Parsed without declaring: ${totals.parsed - (totals.declares - totals.misses)} (sellers who list numbers without the word "measurements").`);
console.log(`Suspected parser misses: ${totals.misses}  (listings that say "measurements" but yielded nothing)`);
console.log(`Geometry check (structured garments only): ${totals.comparable} judgeable; ${totals.anomalies} internally inconsistent. Everything else abstained.`);
console.log(`Chest convention: ${halved} halved from circumference, ${ambiguous} ambiguous (34-40in, no "flat" declared).`);

console.log('\n--- sample successful parses ---');
for (const e of parsedExamples) console.log(`  ${e.domain.padEnd(24)} ${e.title.padEnd(46)} ${e.ev}`);

if (missExamples.length) {
  console.log('\n--- suspected misses (parser to-do list) ---');
  for (const e of missExamples) console.log(`  ${e.domain.padEnd(24)} ${e.title.padEnd(42)} …${e.snippet}`);
}

if (anomalyExamples.length) {
  console.log('\n--- geometry anomalies (seller numbers contradict each other) ---');
  for (const e of anomalyExamples) console.log(`  ${e.domain.padEnd(24)} ${e.title.padEnd(46)} shoulder/chest = ${e.ratio}`);
}
console.log('');
