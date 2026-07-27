# Shopify vintage-store ingester

A non-scraping supply source for Naya. Replaces headless-browser scraping for an
entire class of inventory: independent vintage shops running Shopify.

## Why

Every Shopify storefront ships an unauthenticated JSON product feed at
`/products.json`, paginated with `?limit=250&page=N`. It is public by design —
no key, no Playwright, no anti-bot arms race, no Railway browser pool, and no
adversarial relationship with the store. These sellers want the traffic.

Measured 2026-07-27 across 34 independent vintage domains:

| result | count |
|---|---|
| endpoint live | 23 (68%) |
| endpoint disabled | 7 |
| not Shopify | 2 |
| failed to load | 2 |

## The finding that actually matters

Across 297 real products, **38% carry parseable garment measurements** — but the
distribution is **bimodal, not average**:

- 7 stores at ~100%
- 11 stores at exactly 0%
- almost nothing in between

**Measurement coverage is a store-level property.** Structured fit data is
therefore a *sourcing decision*, not an extraction problem. You do not need to
solve computer vision to get measurements. You need to ingest from shops that
publish them.

Parser performance on the same corpus: **89% recall** on listings that declare
measurements (92/103), with 11 remaining misses tracked as an explicit to-do
list (see `suspectedMiss`).

## The open problem

The measurement-rich stores skew to graphic tees and women's designer vintage.
The two strongest workwear sellers found — `midwesttrader.shop` (Carhartt) and
`vintagerareusa.com` (Levi's) — publish **zero** measurements; they rely on tag
sizes. Naya's core category is currently the data-poor one.

Two ways to close it, both supply-side:
1. Recruit workwear sellers who already measure (`newlifeclo.com` and
   `cobblestore.com` both carry Carhartt *and* measure — start there).
2. Capture measurements at intake via a first-party listing tool, so the schema
   is specified rather than reverse-engineered.

## Files

| file | role |
|---|---|
| `measurements.ts` | Free-text → structured measurements. Pure, no I/O, heavily tested. |
| `fetchStore.ts` | Paginated feed fetch + normalisation to Naya's listing shape. |
| `stores.ts` | Curated registry with measured per-store coverage rates. |
| `../../../scripts/eval-measurements.ts` | Coverage harness. Run it after any parser change. |
| `../../../scripts/smoke-test.ts` | 28 assertions. Run before commit. |

## Design decisions worth preserving

**Require label + number + unit adjacency.** Keyword matching produces garbage:
a handbag listing saying "great condition, no flaws" matches a naive
`/chest|length/` search because those words appear elsewhere in the blurb. The
parser demands the three together.

**Bound every field.** A `length: 2"` is a parse error, not a crop top. Out-of-
range values are dropped, never coerced.

**Never guess.** An unparsed field returns `undefined` so callers can abstain. A
wrong measurement is far more expensive than a missing one — it produces a
confident recommendation that doesn't fit, which is the exact failure this
pipeline exists to prevent.

**Handle the circumference trap.** Some sellers publish full chest
circumference (`Chest (in): 44` on a size M tee), others publish flat
pit-to-pit, and nobody says which. Conflating them is a silent 2× error. Values
above 40in are halved and flagged; 34-40in is marked ambiguous rather than
guessed at.

**The geometry check abstains by default.** The shoulder/half-chest band
(0.72-0.93) was derived from structured set-in-sleeve workwear. Run blind across
mixed vintage it flags ~50% of listings, because 1930s organza dresses and
drop-shoulder boxy tees legitimately fall outside it. The caller must declare
the garment class; otherwise the function returns `null`. Guessing here would
manufacture false accusations against honest sellers.

## Usage

```ts
import { fetchStore, fetchStores } from '@/lib/sources/shopify/fetchStore';
import { ingestPriority, storesByTier } from '@/lib/sources/shopify/stores';

// Measurement-rich stores first, so the fit dataset compounds fastest.
const results = await fetchStores(storesByTier('rich').map(s => s.domain), {
  limit: 250,
  maxPages: 8,
  concurrency: 4,
});

for (const r of results) {
  for (const l of r.listings) {
    if (l.measurements.pitToPit) { /* has fit signal */ }
    if (l.suspectedParserMiss) { /* log — this is the parser to-do list */ }
  }
}
```

## Status

- `measurements.ts` — **tested** against 297 real products plus 28 unit assertions.
- `fetchStore.ts` — **not yet exercised against live stores.** It was authored in a
  sandbox whose egress proxy blocks these domains (403 on CONNECT). The endpoint
  behaviour it targets was verified independently via browser. Run
  `scripts/live-check.mts` from Railway or local before trusting it in a cron.

## Re-running the measurement audit

```bash
npx tsx scripts/eval-measurements.ts <feeds-dir>
```

Watch two numbers: overall coverage, and `suspected parser misses`. The second
going to zero is how you know the extractor is finished.
