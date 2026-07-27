/**
 * Shopify public product-feed ingester.
 *
 * Every Shopify storefront ships an unauthenticated JSON endpoint at
 * /products.json, paginated with ?limit=250&page=N. In a probe of 34
 * independent vintage stores, 23 had it live (~68%). This replaces headless-
 * browser scraping for that entire class of supply: one fetch, no Playwright,
 * no anti-bot arms race, no Railway browser pool, and no adversarial
 * relationship with the store — these sellers want the traffic.
 *
 * Deliberately conservative: sequential pages, a courtesy delay between
 * requests, a hard page cap, and an honest User-Agent. This endpoint is public
 * by design; behaving well on it is how it stays usable.
 */

import { extractMeasurements, shoulderChestAnomaly, type Measurements } from './measurements';

export interface ShopifyVariant {
  id: number;
  title: string;
  price: string;
  compare_at_price: string | null;
  available: boolean;
  sku: string | null;
}

export interface ShopifyProduct {
  id: number;
  title: string;
  handle: string;
  body_html: string;
  vendor: string;
  product_type: string;
  tags: string[] | string;
  published_at: string;
  variants: ShopifyVariant[];
  images?: { src: string }[];
}

/** Naya's normalised listing shape, plus the structured data that makes this source worth having. */
export interface NayaListing {
  source: 'shopify';
  storeDomain: string;
  externalId: string;
  title: string;
  url: string;
  price: number;
  originalPrice: number | null;
  discountPercent: number | null;
  image: string | null;
  brand: string | null;
  productType: string | null;
  tags: string[];
  available: boolean;
  publishedAt: string | null;
  measurements: Measurements;
  measurementFields: string[];
  measurementEvidence: Partial<Record<string, string>>;
  /** Description claims measurements but none parsed — log these, they are the parser's to-do list. */
  suspectedParserMiss: boolean;
  /** Seller's own numbers contradict each other. Null when undeterminable. */
  geometryFlag: { ratio: number; implausible: boolean } | null;
}

export interface FetchOptions {
  /** Products per page. Shopify caps this at 250. */
  limit?: number;
  /** Safety cap on pages walked per store. */
  maxPages?: number;
  /** Courtesy delay between page requests, ms. */
  delayMs?: number;
  /** Per-request timeout, ms. */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface StoreFetchResult {
  domain: string;
  status: 'live' | 'empty' | 'disabled' | 'not_shopify' | 'error';
  listings: NayaListing[];
  pagesFetched: number;
  error?: string;
}

/**
 * Tags arrive as a real array from some stores and a comma-joined string from
 * others. Normalise before anything downstream tries to filter on them.
 */
export function normalizeTags(tags: string[] | string | null | undefined): string[] {
  if (Array.isArray(tags)) return tags.map((t) => String(t).trim()).filter(Boolean);
  if (typeof tags === 'string') {
    return tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
}

function money(v: string | null | undefined): number | null {
  if (v == null) return null;
  const n = parseFloat(String(v).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function toNayaListing(domain: string, p: ShopifyProduct): NayaListing | null {
  const variant = p.variants?.[0];
  const price = money(variant?.price);
  if (price == null) return null;

  const original = money(variant?.compare_at_price);
  const discountPercent =
    original != null && original > price ? Math.round(((original - price) / original) * 100) : null;

  const ex = extractMeasurements(p.body_html || '');

  return {
    source: 'shopify',
    storeDomain: domain,
    externalId: String(p.id),
    title: p.title,
    url: `https://${domain}/products/${p.handle}`,
    price,
    originalPrice: original != null && original > price ? original : null,
    discountPercent,
    image: p.images?.[0]?.src ?? null,
    brand: p.vendor || null,
    productType: p.product_type || null,
    tags: normalizeTags(p.tags),
    available: Boolean(variant?.available),
    publishedAt: p.published_at ?? null,
    measurements: ex.measurements,
    measurementFields: ex.found,
    measurementEvidence: ex.evidence,
    suspectedParserMiss: ex.suspectedMiss,
    geometryFlag: shoulderChestAnomaly(ex.measurements),
  };
}

export async function fetchStore(domain: string, opts: FetchOptions = {}): Promise<StoreFetchResult> {
  const {
    limit = 250,
    maxPages = 8,
    delayMs = 400,
    timeoutMs = 15000,
    fetchImpl = fetch,
  } = opts;

  const listings: NayaListing[] = [];
  let pagesFetched = 0;

  for (let page = 1; page <= maxPages; page++) {
    const url = `https://${domain}/products.json?limit=${limit}&page=${page}`;
    let res: Response;
    try {
      res = await fetchImpl(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'NayaBot/1.0 (+https://nayaeditorial.shop; secondhand search index)',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      return { domain, status: page === 1 ? 'error' : 'live', listings, pagesFetched, error: (err as Error).message };
    }

    if (!res.ok) {
      // 404/401/403 on page 1 means the endpoint is off for this store.
      return {
        domain,
        status: page === 1 ? 'disabled' : 'live',
        listings,
        pagesFetched,
        error: page === 1 ? `HTTP ${res.status}` : undefined,
      };
    }

    // Some non-Shopify hosts return HTML with a 200.
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('json')) {
      return { domain, status: 'not_shopify', listings, pagesFetched, error: `content-type: ${ct}` };
    }

    let body: { products?: ShopifyProduct[] };
    try {
      body = await res.json();
    } catch {
      return { domain, status: 'not_shopify', listings, pagesFetched, error: 'invalid JSON' };
    }

    const products = body.products ?? [];
    pagesFetched = page;

    for (const p of products) {
      const l = toNayaListing(domain, p);
      if (l) listings.push(l);
    }

    // A short page means we've reached the end. No cursors needed.
    if (products.length < limit) break;
    if (page < maxPages && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
  }

  return {
    domain,
    status: listings.length > 0 ? 'live' : 'empty',
    listings,
    pagesFetched,
  };
}

/** Fetch several stores with bounded concurrency. */
export async function fetchStores(
  domains: string[],
  opts: FetchOptions & { concurrency?: number } = {},
): Promise<StoreFetchResult[]> {
  const { concurrency = 4, ...rest } = opts;
  const out: StoreFetchResult[] = [];
  const queue = [...domains];

  async function worker() {
    for (;;) {
      const d = queue.shift();
      if (!d) return;
      try {
        out.push(await fetchStore(d, rest));
      } catch (err) {
        out.push({ domain: d, status: 'error', listings: [], pagesFetched: 0, error: (err as Error).message });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, domains.length) }, worker));
  return out;
}
