/**
 * The unified verdict — Naya's single answer about a single garment.
 *
 * Phia answers "is this price fair." Daydream answers "does this match your
 * taste." Neither answers "will this fit your body," because Daydream sells new
 * retail (where a Medium is a Medium and the problem doesn't exist) and Phia is
 * a product-matching engine, not a garment-modelling one.
 *
 * This fuses four dimensions into one call a person can act on:
 *
 *   TASTE      does it look like what you actually like
 *   FIT        will it fit your body            ← nobody else has this
 *   PRICE      is it fairly priced
 *   INTEGRITY  is the listing telling the truth ← nobody else has this either
 *
 * TWO RULES THAT OVERRIDE EVERYTHING ELSE
 *
 * 1. Integrity is a veto. If the seller's own numbers contradict each other, no
 *    amount of taste match or good pricing earns a "buy." A cheap jacket that
 *    doesn't exist as described is not a deal.
 *
 * 2. Confidence never gets rounded up. If fit is unknown we say so in the
 *    headline rather than burying it under a green checkmark. Most sales in
 *    resale are final — a wrong call costs the user real money they cannot get
 *    back, which is a very different risk profile from recommending a sweater
 *    they can return.
 */

import { buildVerdict, type FitProfile, type ListingInput, type Verdict as FitVerdict } from '@/lib/fit/verdict';

export type Call = 'get_it' | 'worth_it' | 'maybe' | 'skip' | 'cant_tell';
export type DimState = 'good' | 'ok' | 'bad' | 'unknown';

export interface Dimension {
  key: 'taste' | 'fit' | 'price' | 'integrity';
  state: DimState;
  /** One short human line. Never a number on its own. */
  line: string;
}

export interface TasteContext {
  /** 0..1 from the existing agent scoring engine. */
  score?: number;
  /** Which of the user's own preferences this listing hit. */
  matched?: string[];
}

export interface PriceContext {
  /** Median of comparable sold/listed items, if known. */
  median?: number;
  sampleSize?: number;
}

export interface UnifiedVerdict {
  call: Call;
  /** The line a person reads first. Written like a stylist, not a spreadsheet. */
  headline: string;
  /** One sentence of why, under the headline. */
  subhead: string;
  dimensions: Dimension[];
  confidence: 'high' | 'medium' | 'low' | 'none';
  /** Concrete next step when we can't decide. */
  action?: { label: string; kind: 'ask_seller' | 'set_fit' | 'none'; message?: string };
  /** Things worth knowing that are NOT grounds to reject the listing. */
  caveats: string[];
  fit: FitVerdict;
}

function priceDimension(price: number, ctx?: PriceContext): Dimension {
  if (!ctx?.median || !ctx.sampleSize || ctx.sampleSize < 3) {
    return { key: 'price', state: 'unknown', line: "Not enough comparable sales to price this." };
  }
  const delta = (price - ctx.median) / ctx.median;
  if (delta <= -0.25) return { key: 'price', state: 'good', line: `Well under the going rate (~$${Math.round(ctx.median)}).` };
  if (delta <= 0.1) return { key: 'price', state: 'good', line: `About what these go for (~$${Math.round(ctx.median)}).` };
  if (delta <= 0.35) return { key: 'price', state: 'ok', line: `A bit above the going rate of ~$${Math.round(ctx.median)}.` };
  return { key: 'price', state: 'bad', line: `Overpriced — these usually go for ~$${Math.round(ctx.median)}.` };
}

function tasteDimension(t?: TasteContext): Dimension {
  if (t?.score == null) return { key: 'taste', state: 'unknown', line: 'Naya is still learning your taste.' };
  const hits = t.matched?.length ? ` — ${t.matched.slice(0, 3).join(', ')}` : '';
  if (t.score >= 0.7) return { key: 'taste', state: 'good', line: `Squarely your thing${hits}.` };
  if (t.score >= 0.45) return { key: 'taste', state: 'ok', line: `Adjacent to what you like${hits}.` };
  return { key: 'taste', state: 'bad', line: "Not really what you go for." };
}

function fitDimension(f: FitVerdict): Dimension {
  switch (f.call) {
    case 'fits':          return { key: 'fit', state: 'good',    line: f.reasons[1] ?? 'Lands inside the range you keep.' };
    case 'probably_fits': return { key: 'fit', state: 'ok',      line: f.reasons[0] ?? 'Likely fits, but unmeasured.' };
    case 'probably_not':  return { key: 'fit', state: 'bad',     line: f.reasons[1] ?? 'Outside the range you keep.' };
    default:              return { key: 'fit', state: 'unknown', line: f.reasons[0] ?? "Can't tell from this listing." };
  }
}

export function buildUnifiedVerdict(
  listing: ListingInput,
  opts: { fitProfile: FitProfile | null; taste?: TasteContext; price?: PriceContext },
): UnifiedVerdict {
  const fit = buildVerdict(listing, opts.fitProfile);

  const dTaste = tasteDimension(opts.taste);
  const dFit = fitDimension(fit);
  const dPrice = priceDimension(listing.price, opts.price);

  /**
   * Integrity means the seller's numbers cannot all be true — not merely that
   * we're uncertain. The fit verdict's `flags` array mixes both: genuine
   * contradictions AND benign caveats like "L overlaps XL on this cut" or "that
   * size figure rests on 2 listings."
   *
   * Conflating them was a real bug: an honest listing with an ambiguous size tag
   * got vetoed as though the seller were lying. So integrity is computed from
   * the measurements themselves, and the caveats stay caveats.
   */
  const m = listing.measurements;
  const contradiction =
    m?.pitToPit != null && m?.shoulder != null && m.pitToPit > 0
      ? (() => {
          const r = m.shoulder / m.pitToPit;
          return r > 0.95 || r < 0.6;
        })()
      : false;

  const dIntegrity: Dimension = contradiction
    ? {
        key: 'integrity',
        state: 'bad',
        line:
          fit.flags.find((f) => /add up/i.test(f)) ??
          "The seller's own measurements can't both be true.",
      }
    : { key: 'integrity', state: 'good', line: 'Nothing contradictory in the listing.' };

  /** Caveats worth showing, but never grounds for a veto. */
  const caveats = fit.flags.filter((f) => !/add up/i.test(f));

  const dimensions = [dTaste, dFit, dPrice, dIntegrity];

  // ── Rule 1: integrity vetoes everything.
  if (dIntegrity.state === 'bad') {
    return {
      call: 'skip',
      headline: 'Skip this one.',
      subhead: "The seller's own measurements contradict each other, so there's no version of this you can trust.",
      dimensions,
      confidence: 'high',
      action: { label: 'Ask the seller to re-measure', kind: 'ask_seller',
        message: 'Hi! Could you double-check the pit-to-pit and shoulder measurements? They look inconsistent in the listing.' },
      caveats,
      fit,
    };
  }

  // ── Rule 2: no fit profile at all — the product can't do its job yet.
  if (!opts.fitProfile?.chestMin) {
    return {
      call: 'cant_tell',
      headline: 'Tell Naya your size first.',
      subhead: 'Two numbers — the pit-to-pit of a jacket you love, loosest and tightest — and every listing gets a real answer.',
      dimensions,
      confidence: 'none',
      action: { label: 'Set your fit range', kind: 'set_fit' },
      caveats,
      fit,
    };
  }

  // ── Rule 3: fit unknown. Say so plainly rather than dressing it up.
  if (dFit.state === 'unknown') {
    const tasteGood = dTaste.state === 'good';
    return {
      call: 'cant_tell',
      headline: tasteGood ? "Your kind of thing — but I can't call the fit." : "Can't tell you if this fits.",
      subhead: fit.askSeller[0] ?? 'This listing does not carry enough information to judge.',
      dimensions,
      confidence: 'none',
      action: { label: 'Ask for a pit-to-pit', kind: 'ask_seller',
        message: 'Hi! Would you mind sharing the pit-to-pit and back length? Thanks!' },
      caveats,
      fit,
    };
  }

  // ── Rule 4: fit is wrong. Nothing else rescues it.
  if (dFit.state === 'bad') {
    return {
      call: 'skip',
      headline: dTaste.state === 'good' ? 'Right jacket, wrong size.' : 'Not your fit.',
      subhead: dFit.line,
      dimensions,
      confidence: fit.confidence === 'high' ? 'high' : 'medium',
      caveats,
      fit,
    };
  }

  // ── Rule 5: fit works. Now taste and price decide how loudly we say yes.
  const fitCertain = dFit.state === 'good' && fit.basis === 'seller_measurements';
  const priceOk = dPrice.state === 'good' || dPrice.state === 'unknown';

  if (fitCertain && dTaste.state === 'good' && dPrice.state === 'good') {
    return {
      call: 'get_it',
      headline: 'Get it.',
      subhead: 'Fits, priced right, and squarely your taste. This is the one.',
      dimensions,
      confidence: 'high',
      caveats,
      fit,
    };
  }

  if (dTaste.state !== 'bad' && priceOk) {
    return {
      call: 'worth_it',
      headline: fitCertain ? 'Worth it.' : 'Probably worth it.',
      subhead: fitCertain
        ? 'Fits you and the price is fair.'
        : 'Should fit based on how this cut usually runs — ask for a measurement if you want certainty.',
      dimensions,
      confidence: fitCertain ? 'high' : 'medium',
      action: fitCertain ? undefined : { label: 'Ask for a pit-to-pit', kind: 'ask_seller',
        message: 'Hi! Could you share the pit-to-pit measurement? Thanks!' },
      caveats,
      fit,
    };
  }

  return {
    call: 'maybe',
    headline: dPrice.state === 'bad' ? 'Fits — but you\'re overpaying.' : 'Your call.',
    subhead: dPrice.state === 'bad' ? dPrice.line : 'It fits, but it is not really your usual thing.',
    dimensions,
    confidence: 'medium',
    caveats,
    fit,
  };
}
