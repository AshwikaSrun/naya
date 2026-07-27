/**
 * Garment archetypes — measured size→dimension tables.
 *
 * WHY A LOOKUP TABLE
 * ------------------
 * On 2026-07-27 we ran a blinded three-arm test on 12 real Grailed listings.
 * A frontier model given photographs predicted half-chest with 0.86in mean
 * error. The same model with no photographs at all scored 0.82in. A five-line
 * size→chest dictionary scored 0.59in and beat both.
 *
 * So this file is not a fallback for when the model is unavailable. It IS the
 * best available estimator, and it costs nothing to run.
 *
 * THE HONEST LIMIT
 * ----------------
 * Within a single size, real listings spread about 1.5in. That means a size tag
 * alone carries roughly +/-0.75in of irreducible ambiguity, and on Detroit
 * jackets L (26.2 mean) and XL (26.8 mean) overlap so heavily they are not
 * meaningfully distinguishable by label. The verdict engine must surface that
 * rather than hide it behind a single number.
 *
 * EXTENDING THIS
 * --------------
 * Only add an archetype once you have measured it. An unmeasured archetype
 * returns null and the verdict abstains — which is correct. Guessing a table
 * for flannels because it "feels similar to" a jacket is how you produce a
 * confident wrong answer, which is the one failure mode this product cannot
 * survive.
 */

export type SizeLabel = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'XXXL';

export interface SizeStats {
  /** Mean half-chest (pit-to-pit), inches, laid flat. */
  chestMean: number;
  /** Observed min/max across sampled listings. */
  chestRange: [number, number];
  /** Mean back length, inches. */
  lengthMean: number;
  /** Listings behind these numbers. Small n is disclosed, not hidden. */
  n: number;
}

export interface Archetype {
  id: string;
  label: string;
  /** Title patterns that identify this garment. Order matters — first match wins. */
  match: RegExp;
  /** Set-in sleeve structured garments can use the shoulder/chest geometry check. */
  construction: 'structured_setin' | 'relaxed_or_unknown';
  sizes: Partial<Record<SizeLabel, SizeStats>>;
  /** Total listings measured for this archetype. */
  sampleSize: number;
  /** When the table was last measured. */
  measuredOn: string;
  notes?: string;
}

/**
 * MEASURED ARCHETYPES.
 * Every number below came from real listings with seller-published measurements.
 * One listing (id 91174360) was excluded: seller reported an 18.5in half-chest
 * alongside 20in shoulders, which is physically impossible.
 */
export const ARCHETYPES: Archetype[] = [
  {
    id: 'carhartt_detroit',
    label: 'Carhartt Detroit jacket',
    match: /\b(detroit)\b.*\b(jacket|coat)\b|\bj97\b|\bj001\b|\brnj001\b|\bwj097\b|\bj22\b/i,
    construction: 'structured_setin',
    sizes: {
      S:   { chestMean: 23.0, chestRange: [23, 23],     lengthMean: 25.0, n: 1 },
      M:   { chestMean: 23.0, chestRange: [22, 23.5],   lengthMean: 25.9, n: 4 },
      L:   { chestMean: 26.2, chestRange: [25.5, 27],   lengthMean: 26.0, n: 2 },
      XL:  { chestMean: 26.8, chestRange: [26, 27.5],   lengthMean: 26.2, n: 2 },
      XXL: { chestMean: 29.0, chestRange: [29, 29],     lengthMean: 27.0, n: 2 },
    },
    sampleSize: 11,
    measuredOn: '2026-07-27',
    notes:
      'L and XL means differ by 0.6in while each spans 1.5in — the size label does not ' +
      'reliably separate them. Say so rather than pretending precision.',
  },
];

/** Typical within-size spread in inches, measured. Drives the confidence interval. */
export const WITHIN_SIZE_SPREAD_IN = 1.5;

const SIZE_TOKENS: [SizeLabel, RegExp][] = [
  ['XXXL', /\b(xxxl|3xl|xxx-?large)\b/i],
  ['XXL',  /\b(xxl|2xl|xx-?large|2x)\b/i],
  ['XL',   /\b(xl|x-?large|xlt|xl\s*tall)\b/i],
  ['XS',   /\b(xs|x-?small)\b/i],
  ['L',    /\b(l|lg|large|lt)\b/i],
  ['M',    /\b(m|med|medium|mt)\b/i],
  ['S',    /\b(s|sm|small)\b/i],
];

/**
 * Pull a size label out of a listing title. Longest/most specific tokens are
 * tested first so "XXL" never matches as "L".
 *
 * Returns null when no size is stated — which is common, and must lead to
 * abstention rather than a guess.
 */
export function detectSize(title: string): SizeLabel | null {
  // Look at an explicit "size X" phrase first; it's the least ambiguous signal.
  const explicit = title.match(/\bsize\s*[:\-]?\s*([a-z0-9]{1,4})\b/i);
  const haystacks = explicit ? [explicit[1], title] : [title];
  for (const hay of haystacks) {
    for (const [label, re] of SIZE_TOKENS) {
      if (re.test(hay)) return label;
    }
  }
  return null;
}

/** Identify which measured archetype a listing belongs to, if any. */
export function detectArchetype(title: string): Archetype | null {
  for (const a of ARCHETYPES) {
    if (a.match.test(title)) return a;
  }
  return null;
}

/**
 * Sizes whose ranges overlap the given size within this archetype. Used to warn
 * that the label isn't doing the work people assume it is.
 */
export function overlappingSizes(a: Archetype, size: SizeLabel): SizeLabel[] {
  const s = a.sizes[size];
  if (!s) return [];
  const out: SizeLabel[] = [];
  for (const [k, v] of Object.entries(a.sizes) as [SizeLabel, SizeStats][]) {
    if (k === size || !v) continue;
    const overlap = Math.min(s.chestRange[1], v.chestRange[1]) - Math.max(s.chestRange[0], v.chestRange[0]);
    if (overlap >= 0) out.push(k);
  }
  return out;
}
