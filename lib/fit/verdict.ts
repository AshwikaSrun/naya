/**
 * The fit verdict engine.
 *
 * Answers one question about one listing: **will this fit you, and how sure are we?**
 *
 * DESIGN RULE, ABOVE ALL OTHERS: it must be willing to say "I don't know."
 *
 * A wrong fit verdict costs a user a return, a refund cycle, and their trust —
 * permanently. A missing verdict costs them nothing; they're exactly where they
 * were before Naya existed. So every branch below defaults toward abstention,
 * and confidence is reported rather than implied.
 *
 * This is the "agent should not infer" principle, made executable.
 */

import {
  detectArchetype,
  detectSize,
  overlappingSizes,
  WITHIN_SIZE_SPREAD_IN,
  type Archetype,
  type SizeLabel,
} from './archetypes';

export interface Measurements {
  pitToPit?: number;
  length?: number;
  shoulder?: number;
}

export interface FitProfile {
  /** Half-chest range, inches, of garments this person owns and keeps. */
  chestMin?: number;
  chestMax?: number;
  /** What they usually buy. Used only when no measured range exists. */
  usualSize?: SizeLabel;
  /** How they like things to sit. */
  preference?: 'fitted' | 'true' | 'roomy';
  /** How many kept garments the range is derived from. Drives confidence. */
  keptCount?: number;
}

export interface ListingInput {
  title: string;
  price: number;
  originalPrice?: number;
  source: string;
  /** Present when the source publishes them (Shopify feeds, Grailed detail pages). */
  measurements?: Measurements;
}

export type Call = 'fits' | 'probably_fits' | 'probably_not' | 'unknown';
export type Confidence = 'high' | 'medium' | 'low' | 'none';

export interface Verdict {
  call: Call;
  confidence: Confidence;
  /** One-line headline for the UI. */
  headline: string;
  /** Supporting statements, most important first. Always plain English. */
  reasons: string[];
  /** Problems with the listing itself, not with the fit. */
  flags: string[];
  /** What the user could do to resolve an unknown. Empty when nothing would help. */
  askSeller: string[];
  /** Estimated half-chest, inches, if determinable. */
  estimatedChest?: number;
  /** Plus/minus on that estimate. */
  estimatedChestMargin?: number;
  /** Where the estimate came from — shown so the user can judge it themselves. */
  basis: 'seller_measurements' | 'size_table' | 'none';
  archetypeLabel?: string;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** Does an estimated chest, with margin, land inside the user's kept range? */
function overlapCall(
  est: number,
  margin: number,
  min: number,
  max: number,
): { call: Call; detail: string } {
  const lo = est - margin;
  const hi = est + margin;
  if (lo >= min && hi <= max) return { call: 'fits', detail: 'inside the range you keep' };
  if (hi < min) return { call: 'probably_not', detail: `narrower than anything you've kept (${fmt(min)}in)` };
  if (lo > max) return { call: 'probably_not', detail: `wider than anything you've kept (${fmt(max)}in)` };
  return { call: 'probably_fits', detail: 'overlaps the range you keep, but not cleanly' };
}

export function buildVerdict(listing: ListingInput, profile: FitProfile | null): Verdict {
  const reasons: string[] = [];
  const flags: string[] = [];
  const askSeller: string[] = [];

  const archetype = detectArchetype(listing.title);
  const size = detectSize(listing.title);
  const m = listing.measurements;

  // ── Listing-integrity checks. These run regardless of whether we can call fit.
  if (m?.shoulder != null && m?.pitToPit != null && archetype?.construction === 'structured_setin') {
    const ratio = m.shoulder / m.pitToPit;
    if (ratio > 0.95 || ratio < 0.6) {
      flags.push(
        `The seller's own numbers don't add up — ${fmt(m.shoulder)}in shoulders against a ` +
          `${fmt(m.pitToPit)}in half-chest isn't a shape this jacket comes in.`,
      );
    }
  }

  // ── No fit profile: we can still describe the garment, but not judge it.
  const hasRange = profile?.chestMin != null && profile?.chestMax != null;

  // ── Path 1: the seller published measurements. Best case.
  if (m?.pitToPit != null) {
    const est = m.pitToPit;
    const margin = 0.5; // seller measurement error, not size ambiguity
    reasons.push(`Seller measured it at ${fmt(est)}in pit to pit.`);

    if (!hasRange) {
      return {
        call: 'unknown',
        confidence: 'none',
        headline: `Measured at ${fmt(est)}in — tell Naya your size to get a verdict`,
        reasons,
        flags,
        askSeller,
        estimatedChest: est,
        estimatedChestMargin: margin,
        basis: 'seller_measurements',
        archetypeLabel: archetype?.label,
      };
    }

    const { call, detail } = overlapCall(est, margin, profile!.chestMin!, profile!.chestMax!);
    reasons.push(`That's ${detail}.`);
    if (profile?.preference === 'roomy' && call === 'fits') reasons.push('You like things roomy — this sits mid-range.');

    const confidence: Confidence = flags.length > 0 ? 'low' : (profile!.keptCount ?? 0) >= 3 ? 'high' : 'medium';
    return {
      call: flags.length > 0 ? 'unknown' : call,
      confidence,
      headline:
        flags.length > 0
          ? "Can't call it — the listing contradicts itself"
          : call === 'fits'
            ? 'Should fit you'
            : call === 'probably_fits'
              ? 'Probably fits'
              : 'Probably not your fit',
      reasons,
      flags,
      askSeller,
      estimatedChest: est,
      estimatedChestMargin: margin,
      basis: 'seller_measurements',
      archetypeLabel: archetype?.label,
    };
  }

  // ── Path 2: no measurements, but we've measured this archetype and a size is stated.
  if (archetype && size && archetype.sizes[size]) {
    const stats = archetype.sizes[size]!;
    const est = stats.chestMean;
    const margin = WITHIN_SIZE_SPREAD_IN / 2;

    reasons.push(
      `No measurements posted. Across ${archetype.sampleSize} measured ${archetype.label}s, ` +
        `a ${size} runs about ${fmt(est)}in pit to pit.`,
    );

    if (stats.n <= 2) {
      flags.push(`That size figure rests on only ${stats.n} measured listing${stats.n === 1 ? '' : 's'}.`);
    }

    const overlaps = overlappingSizes(archetype, size);
    if (overlaps.length) {
      flags.push(
        `${size} overlaps ${overlaps.join(' and ')} on this jacket — the size label isn't ` +
          `separating them, so treat the tag as a hint, not a fact.`,
      );
    }

    askSeller.push('Ask for a pit-to-pit measurement — it takes them ten seconds and removes all of this doubt.');

    if (!hasRange) {
      return {
        call: 'unknown',
        confidence: 'none',
        headline: `A ${size} usually runs ~${fmt(est)}in — tell Naya your size for a verdict`,
        reasons,
        flags,
        askSeller,
        estimatedChest: est,
        estimatedChestMargin: margin,
        basis: 'size_table',
        archetypeLabel: archetype.label,
      };
    }

    const { call, detail } = overlapCall(est, margin, profile!.chestMin!, profile!.chestMax!);
    reasons.push(`That's ${detail}.`);

    // Never claim high confidence off a size table. The spread forbids it.
    const confidence: Confidence = flags.length > 1 ? 'low' : 'medium';
    return {
      call: call === 'fits' ? 'probably_fits' : call, // downgrade: a table can't promise
      confidence,
      headline:
        call === 'probably_not'
          ? 'Probably not your fit'
          : 'Likely fits, but unmeasured',
      reasons,
      flags,
      askSeller,
      estimatedChest: est,
      estimatedChestMargin: margin,
      basis: 'size_table',
      archetypeLabel: archetype.label,
    };
  }

  // ── Path 3: abstain. Say why, and say what would fix it.
  if (archetype && !size) {
    reasons.push(`We know ${archetype.label}s, but this listing doesn't state a size.`);
    askSeller.push('Ask the seller for the tagged size and a pit-to-pit measurement.');
  } else if (!archetype && size) {
    reasons.push(`Size ${size} is stated, but Naya hasn't measured this kind of garment yet.`);
    askSeller.push('Ask for a pit-to-pit measurement and we can compare it to what you keep.');
  } else {
    reasons.push("Naya hasn't measured this kind of garment yet, and no size is posted.");
    askSeller.push('Ask the seller for pit-to-pit and length.');
  }

  return {
    call: 'unknown',
    confidence: 'none',
    headline: "Can't tell you if this fits",
    reasons,
    flags,
    askSeller,
    basis: 'none',
    archetypeLabel: archetype?.label,
  };
}

/**
 * Derive a fit range from garments the user has kept. Revealed preference beats
 * a signup quiz: these are things they chose, received, and did not send back.
 */
export function profileFromKeptGarments(
  kept: { pitToPit: number }[],
): Pick<FitProfile, 'chestMin' | 'chestMax' | 'keptCount'> {
  if (kept.length === 0) return { keptCount: 0 };
  const v = kept.map((k) => k.pitToPit).sort((a, b) => a - b);
  return { chestMin: v[0], chestMax: v[v.length - 1], keptCount: v.length };
}
