/**
 * Curated registry of independent vintage stores exposing Shopify's public
 * /products.json feed.
 *
 * Every number here is measured, not estimated — from a probe of 34 domains and
 * 297 real products on 2026-07-27. Re-run `scripts/eval-measurements.ts` to
 * refresh them.
 *
 * THE KEY FINDING: measurement coverage is bimodal and store-level, not
 * per-listing. Seven stores sit at ~100%, eleven sit at exactly 0%, and almost
 * nothing lives in between. That means structured fit data is a *sourcing
 * decision*, not an extraction problem. You do not need to solve computer
 * vision to get measurements. You need to ingest from the shops that publish
 * them.
 *
 * THE OPEN PROBLEM: the measurement-rich shops skew to graphic tees and
 * women's designer vintage. The two best workwear sellers found —
 * midwesttrader.shop (Carhartt) and vintagerareusa.com (Levi's) — publish no
 * measurements at all. Naya's core category is currently the data-poor one.
 * Closing that gap is a supply problem: either recruit workwear sellers who
 * measure, or capture measurements at intake through a first-party listing
 * tool.
 */

export type MeasurementTier =
  /** ≥75% of listings carry parseable garment measurements. Ingest first. */
  | 'rich'
  /** 30-74%. Worth ingesting; expect to abstain on a lot of listings. */
  | 'partial'
  /** ~0%. Inventory only — no fit signal. */
  | 'none';

export interface VintageStore {
  domain: string;
  /** Measured share of products yielding at least one parsed measurement. */
  measurementRate: number;
  tier: MeasurementTier;
  /** Units the store writes in. Some mix. */
  units: ('in' | 'cm')[];
  /** Rough merchandise focus, for category-aware routing. */
  focus: 'graphic_tees' | 'workwear_denim' | 'womens_designer' | 'general_vintage' | 'y2k' | 'accessories' | 'repro';
  /** Sample size behind measurementRate. Small n — treat as directional. */
  sampled: number;
  notes?: string;
}

export const VINTAGE_STORES: VintageStore[] = [
  // ── Tier: rich ────────────────────────────────────────────────────────────
  { domain: 'cobblestore.com', measurementRate: 1.0, tier: 'rich', units: ['in'], focus: 'graphic_tees', sampled: 7, notes: 'Clean "Pit to Pit: 23" Length: 29"" block on every listing. Also stocks Carhartt.' },
  { domain: 'eveliina-vintage.com', measurementRate: 1.0, tier: 'rich', units: ['in'], focus: 'womens_designer', sampled: 14 },
  { domain: 'retrostar.com.au', measurementRate: 1.0, tier: 'rich', units: ['cm'], focus: 'graphic_tees', sampled: 18, notes: 'Publishes cm and states measurements are seam-to-seam laid flat.' },
  { domain: 'shy-online.com', measurementRate: 1.0, tier: 'rich', units: ['cm', 'in'], focus: 'womens_designer', sampled: 10, notes: 'Mixes units within the same store — normalise carefully.' },
  { domain: 'studdedpetals.com', measurementRate: 1.0, tier: 'rich', units: ['in'], focus: 'womens_designer', sampled: 12 },
  { domain: 'vintage-folk.com', measurementRate: 0.89, tier: 'rich', units: ['in'], focus: 'general_vintage', sampled: 9, notes: 'Format is "Chest (in): 44" — FULL circumference, not pit-to-pit. Parser halves it.' },
  { domain: 'newlifeclo.com', measurementRate: 0.76, tier: 'rich', units: ['in'], focus: 'graphic_tees', sampled: 17, notes: 'Carries Carhartt. Closest thing found to on-category and measurement-rich.' },

  // ── Tier: partial ─────────────────────────────────────────────────────────
  { domain: 'caramiavintage.com', measurementRate: 0.67, tier: 'partial', units: ['in'], focus: 'womens_designer', sampled: 9, notes: 'Misses are accessories (bags, earrings) where W×H×D is correctly not a garment measurement.' },
  { domain: 'shrimptoncouture.com', measurementRate: 0.6, tier: 'partial', units: ['in'], focus: 'womens_designer', sampled: 5 },
  { domain: 'kikovintage.com.au', measurementRate: 0.56, tier: 'partial', units: ['in'], focus: 'womens_designer', sampled: 16 },
  { domain: 'evoiia.com', measurementRate: 0.45, tier: 'partial', units: ['cm'], focus: 'womens_designer', sampled: 20, notes: 'Publishes numbers without ever writing the word "measurements".' },
  { domain: 'tootsvintage.com', measurementRate: 0.3, tier: 'partial', units: ['in'], focus: 'general_vintage', sampled: 10 },

  // ── Tier: none — inventory only ───────────────────────────────────────────
  { domain: 'midwesttrader.shop', measurementRate: 0, tier: 'none', units: [], focus: 'workwear_denim', sampled: 20, notes: 'Carhartt specialist. ON CATEGORY but zero measurements — relies on tag size. Prime candidate to ask for a measurement feed.' },
  { domain: 'vintagerareusa.com', measurementRate: 0, tier: 'none', units: [], focus: 'workwear_denim', sampled: 15, notes: 'Levi\'s/denim. Same gap as midwesttrader.' },
  { domain: 'thrifttale.com', measurementRate: 0, tier: 'none', units: [], focus: 'workwear_denim', sampled: 15 },
  { domain: 'lavintage.com', measurementRate: 0, tier: 'none', units: [], focus: 'general_vintage', sampled: 13 },
  { domain: 'thriftvintagefashion.com', measurementRate: 0, tier: 'none', units: [], focus: 'general_vintage', sampled: 20 },
  { domain: 'tradinginstyle.com', measurementRate: 0, tier: 'none', units: [], focus: 'womens_designer', sampled: 20 },
  { domain: 'unique-vintage.com', measurementRate: 0, tier: 'none', units: [], focus: 'repro', sampled: 13, notes: 'Reproduction clothing with standard XS-5X sizing — structurally has nothing to measure.' },
  { domain: 'y2kfusion.com', measurementRate: 0, tier: 'none', units: [], focus: 'y2k', sampled: 9 },
  { domain: 'bluespinach.com.au', measurementRate: 0, tier: 'none', units: [], focus: 'womens_designer', sampled: 10 },
  { domain: 'lovedbychi.com', measurementRate: 0, tier: 'none', units: [], focus: 'general_vintage', sampled: 14, notes: 'Uses "38 x 91 cm (Width x length)" shorthand — a real format the parser does not yet handle.' },
  { domain: 'bragvintage.co.uk', measurementRate: 0, tier: 'none', units: [], focus: 'general_vintage', sampled: 1, notes: 'n=1, not meaningfully sampled.' },
];

/** Domains probed where /products.json is NOT available. Do not retry these blindly. */
export const UNAVAILABLE: Record<string, string> = {
  'sororitevintage.com': 'endpoint disabled',
  'losfelizshop.com': 'endpoint disabled',
  'thevintagebar.com': 'endpoint disabled',
  'miishka.com': 'endpoint disabled',
  'myvintage.uk': 'endpoint disabled',
  'reignvintage.com': 'endpoint disabled',
  'streetwearstudios.com': 'endpoint disabled',
  'usvintagewear.com': 'not Shopify (WordPress)',
  'cowvintage.com': 'parked domain',
  'arthausco.com.au': 'failed to load',
  'thelende.com': 'failed to load',
};

export const storesByTier = (tier: MeasurementTier) => VINTAGE_STORES.filter((s) => s.tier === tier);

/** Ingest order: measurement-rich first, so the fit dataset compounds fastest. */
export const ingestPriority = (): string[] =>
  [...VINTAGE_STORES].sort((a, b) => b.measurementRate - a.measurementRate).map((s) => s.domain);
