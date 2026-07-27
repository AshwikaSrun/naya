/**
 * Pinterest → taste profile.
 *
 * WHY PINTEREST
 * -------------
 * An onboarding quiz asks people to describe their taste, which they are bad at.
 * A Pinterest board is taste people already curated, over years, with no one
 * watching and nothing to prove. It is the highest-signal, lowest-effort taste
 * input available, and unlike browsing cookies it is explicitly user-authorized
 * and easy to explain.
 *
 * WHAT WE KEEP
 * ------------
 * Derived tags only. We read boards and pins, extract brands / categories /
 * eras / style words, and throw the source content away. No pin images, no
 * descriptions, no board contents are persisted. That is partly a privacy
 * stance and partly a positioning one: Naya is the agent that works only for
 * the user, and hoarding their Pinterest would quietly contradict that.
 *
 * ABSTENTION
 * ----------
 * If someone's Pinterest is recipes and home decor, this returns an empty
 * profile with low confidence rather than inventing a fashion identity from
 * noise. Same rule as the fit verdict: no signal means say so.
 */

export interface PinterestBoard {
  id: string;
  name: string;
  description?: string | null;
  pin_count?: number;
}

export interface PinterestPin {
  id: string;
  board_id?: string;
  title?: string | null;
  description?: string | null;
  alt_text?: string | null;
  /** Domain the pin links to, e.g. "grailed.com". Strong brand/retail signal. */
  link?: string | null;
  created_at?: string | null;
}

export interface TasteSignal {
  preferred_brands: string[];
  preferred_categories: string[];
  style_tags: string[];
  era_preference: string[];
  /** 0..1 — how much of the source material actually looked like fashion. */
  confidence: number;
  /** Human-readable account of what drove the result. Shown to the user. */
  evidence: string[];
  /** Pins that produced no fashion signal at all. High share ⇒ low confidence. */
  ignoredPins: number;
  scannedPins: number;
  scannedBoards: number;
}

/**
 * Local lexicon. NOTE: `lib/vocab.ts` already holds a much richer fashion
 * ontology (category synonyms, garment slots). This file deliberately stays
 * self-contained so it can be tested in isolation; the intended end state is a
 * single shared vocabulary, with vocab.ts as the source of truth.
 */
const BRANDS = [
  'carhartt', 'levis', "levi's", 'dickies', 'wrangler', 'ralph lauren', 'polo', 'tommy hilfiger',
  'nike', 'adidas', 'jordan', 'new balance', 'asics', 'reebok', 'converse', 'vans', 'salomon',
  'the north face', 'patagonia', 'arcteryx', "arc'teryx", 'columbia', 'll bean', 'eddie bauer',
  'stussy', 'supreme', 'palace', 'aime leon dore', 'noah', 'kapital', 'engineered garments',
  'margiela', 'rick owens', 'issey miyake', 'comme des garcons', 'yohji', 'prada', 'miu miu',
  'gucci', 'chanel', 'dior', 'balenciaga', 'acne studios', 'apc', 'a.p.c.', 'lemaire', 'toteme',
  'champion', 'russell athletic', 'starter', 'gap', 'uniqlo', 'jnco', 'ecko', 'fubu',
  'brandy melville', 'urban outfitters', 'free people', 'realisation par', 'reformation',
];

const CATEGORIES: [string, string[]][] = [
  ['outerwear',  ['jacket', 'coat', 'parka', 'bomber', 'anorak', 'trench', 'chore coat', 'puffer', 'windbreaker', 'overshirt', 'shacket']],
  ['denim',      ['jeans', 'denim', 'jorts', 'trucker jacket', 'carpenter pants']],
  ['knitwear',   ['sweater', 'knit', 'cardigan', 'jumper', 'fair isle', 'mohair']],
  ['tops',       ['tee', 't-shirt', 'shirt', 'blouse', 'tank', 'polo shirt', 'flannel', 'baby tee']],
  ['sweats',     ['hoodie', 'sweatshirt', 'crewneck', 'sweatpants', 'joggers']],
  ['bottoms',    ['trousers', 'pants', 'cargos', 'chinos', 'skirt', 'shorts']],
  ['dresses',    ['dress', 'slip dress', 'maxi', 'midi dress', 'gown']],
  ['footwear',   ['sneakers', 'boots', 'loafers', 'clogs', 'mary janes', 'trainers']],
  ['bags',       ['bag', 'tote', 'shoulder bag', 'baguette', 'backpack']],
];

const STYLE_TAGS = [
  'workwear', 'vintage', 'y2k', 'grunge', 'streetwear', 'minimalist', 'minimal', 'preppy', 'prep',
  'gorpcore', 'techwear', 'normcore', 'cottagecore', 'coquette', 'balletcore', 'skater', 'skate',
  'americana', 'militaria', 'military', 'avant garde', 'archive', 'boho', 'western', 'mod',
  'oversized', 'baggy', 'cropped', 'tailored', 'distressed', 'faded', 'washed', 'raw denim',
  'earth tones', 'monochrome', 'utilitarian', 'outdoorsy', 'collegiate', 'ivy',
];

const ERAS: [string, RegExp][] = [
  ['70s',  /\b(70s|1970s|seventies)\b/i],
  ['80s',  /\b(80s|1980s|eighties)\b/i],
  ['90s',  /\b(90s|1990s|nineties)\b/i],
  ['y2k',  /\b(y2k|2000s|00s|early 2000s)\b/i],
  ['2010s',/\b(2010s|10s)\b/i],
];

/** Domains that indicate the pin came from somewhere fashion-relevant. */
const FASHION_DOMAINS = [
  'grailed.com', 'depop.com', 'poshmark.com', 'vinted', 'ebay.com', 'etsy.com',
  'ssense.com', 'farfetch.com', 'net-a-porter', 'endclothing', 'mrporter',
  'therealreal', 'vestiairecollective', 'carhartt', 'uniqlo', 'zara',
];

/**
 * Brand names that are also ordinary English words. Matching these on text
 * alone produces nonsense — "sourdough starter" is not the Starter jacket
 * brand, and a "gap year" board is not about Gap. These only count when a
 * fashion term appears alongside them.
 */
const AMBIGUOUS_BRANDS = new Set([
  'starter', 'gap', 'polo', 'noah', 'champion', 'supreme', 'palace',
  'converse', 'reformation', 'vans', 'kapital', 'jordan',
]);

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’'`]/g, "'")
    .replace(/[^a-z0-9'\s.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Whole-term match. Substring matching is how "baggy denim" becomes a
 * preference for bags and "sourdough starter" becomes a streetwear brand — both
 * of which this parser did, before this function existed.
 */
function hasTerm(haystack: string, term: string): boolean {
  const esc = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${esc}(?:[^a-z0-9]|$)`, 'i').test(haystack);
}

/** Count-weighted tally that keeps ordering deterministic. */
class Tally {
  private m = new Map<string, number>();
  add(k: string, w = 1) { this.m.set(k, (this.m.get(k) ?? 0) + w); }
  /** Terms seen at least `min` times, strongest first. */
  top(min: number, limit: number): string[] {
    return [...this.m.entries()]
      .filter(([, c]) => c >= min)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit)
      .map(([k]) => k);
  }
  get size() { return this.m.size; }
  count(k: string) { return this.m.get(k) ?? 0; }
}

/**
 * Board names are the strongest signal in the whole dataset: a user literally
 * wrote the label themselves. Weight them accordingly, scaled by how many pins
 * they bothered to put in it.
 */
function boardWeight(b: PinterestBoard): number {
  const pins = b.pin_count ?? 0;
  if (pins >= 100) return 6;
  if (pins >= 40) return 4;
  if (pins >= 10) return 3;
  return 2;
}

export function extractTaste(
  boards: PinterestBoard[],
  pins: PinterestPin[],
): TasteSignal {
  const brands = new Tally();
  const cats = new Tally();
  const styles = new Tally();
  const eras = new Tally();
  const evidence: string[] = [];

  const scan = (text: string, weight: number) => {
    const t = norm(text);
    if (!t) return false;
    let hit = false;

    // Categories, styles and eras first — they establish whether this text is
    // about clothing at all, which the ambiguous brand names then depend on.
    const catHits: string[] = [];
    for (const [cat, words] of CATEGORIES) {
      if (words.some((w) => hasTerm(t, w))) catHits.push(cat);
    }
    const styleHits = STYLE_TAGS.filter((s) => hasTerm(t, s));
    const eraHits = ERAS.filter(([, re]) => re.test(t)).map(([e]) => e);

    const looksLikeFashion = catHits.length > 0 || styleHits.length > 0;

    for (const b of BRANDS) {
      if (!hasTerm(t, b)) continue;
      // "sourdough starter" is not Starter. Require corroboration.
      if (AMBIGUOUS_BRANDS.has(b) && !looksLikeFashion) continue;
      brands.add(b === 'a.p.c.' ? 'apc' : b, weight);
      hit = true;
    }
    for (const c of catHits) { cats.add(c, weight); hit = true; }
    for (const s of styleHits) { styles.add(s, weight); hit = true; }
    for (const e of eraHits) { eras.add(e, weight); hit = true; }

    return hit;
  };

  // Boards first — highest weight.
  for (const b of boards) {
    const w = boardWeight(b);
    const hit = scan(`${b.name} ${b.description ?? ''}`, w);
    if (hit) evidence.push(`board "${b.name}"${b.pin_count ? ` (${b.pin_count} pins)` : ''}`);
  }

  // Then individual pins, weight 1.
  let ignored = 0;
  for (const p of pins) {
    const linkBoost = p.link && FASHION_DOMAINS.some((d) => p.link!.includes(d)) ? 1 : 0;
    const hit = scan(`${p.title ?? ''} ${p.description ?? ''} ${p.alt_text ?? ''}`, 1 + linkBoost);
    if (!hit) ignored += 1;
  }

  // Require repetition before believing a signal — a single stray mention of
  // "gucci" in one pin description is not a brand preference.
  const preferred_brands = brands.top(2, 12);
  const preferred_categories = cats.top(2, 8);
  const style_tags = styles.top(2, 10);
  const era_preference = eras.top(2, 4);

  const scanned = pins.length;
  const fashionShare = scanned === 0 ? 0 : (scanned - ignored) / scanned;
  const breadth = preferred_brands.length + preferred_categories.length + style_tags.length;

  // Confidence: how fashion-y the account is, tempered by how much distinct
  // signal we actually recovered, and capped when the sample is thin.
  let confidence = Math.min(1, fashionShare * 0.7 + Math.min(breadth, 10) / 10 * 0.3);
  if (scanned < 20) confidence = Math.min(confidence, 0.5);
  if (scanned < 5) confidence = Math.min(confidence, 0.2);
  confidence = Math.round(confidence * 100) / 100;

  return {
    preferred_brands,
    preferred_categories,
    style_tags,
    era_preference,
    confidence,
    evidence: evidence.slice(0, 8),
    ignoredPins: ignored,
    scannedPins: scanned,
    scannedBoards: boards.length,
  };
}

/**
 * Merge Pinterest-derived taste into an existing profile.
 *
 * Rules: never overwrite what the user told us directly, never let a
 * low-confidence read pollute a profile, and always union rather than replace —
 * Pinterest describes aspiration as much as wardrobe, so it should broaden the
 * profile, not redefine it.
 */
export function mergeIntoProfile<
  T extends {
    preferred_brands: string[];
    preferred_categories: string[];
    style_tags: string[];
    era_preference: string[];
  },
>(profile: T, signal: TasteSignal, opts: { minConfidence?: number } = {}): { profile: T; applied: boolean } {
  const min = opts.minConfidence ?? 0.35;
  if (signal.confidence < min) return { profile, applied: false };

  const union = (a: string[], b: string[], cap: number) =>
    [...new Set([...(a ?? []), ...b])].slice(0, cap);

  return {
    applied: true,
    profile: {
      ...profile,
      preferred_brands: union(profile.preferred_brands, signal.preferred_brands, 20),
      preferred_categories: union(profile.preferred_categories, signal.preferred_categories, 12),
      style_tags: union(profile.style_tags, signal.style_tags, 16),
      era_preference: union(profile.era_preference, signal.era_preference, 5),
    },
  };
}
