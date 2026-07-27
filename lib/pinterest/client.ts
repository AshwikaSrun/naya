/**
 * Pinterest API v5 — OAuth + read-only board/pin access.
 *
 * Access tiers: a Trial app can read boards and pins immediately, which is all
 * Naya needs. Standard access (higher rate limits) requires submitting a video
 * of the OAuth flow. Start on Trial.
 *
 * Scopes used — deliberately the minimum:
 *   boards:read, pins:read, user_accounts:read
 * No write scopes are requested. Naya never posts to anyone's Pinterest.
 */

const API = 'https://api.pinterest.com/v5';
const AUTH = 'https://www.pinterest.com/oauth/';

export const PINTEREST_SCOPES = ['boards:read', 'pins:read', 'user_accounts:read'] as const;

export interface PinterestConfig {
  appId: string;
  appSecret: string;
  redirectUri: string;
}

export function getConfig(): PinterestConfig | null {
  const appId = process.env.PINTEREST_APP_ID;
  const appSecret = process.env.PINTEREST_APP_SECRET;
  const redirectUri = process.env.PINTEREST_REDIRECT_URI;
  if (!appId || !appSecret || !redirectUri) return null;
  return { appId, appSecret, redirectUri };
}

/** Build the consent URL. `state` must be verified on callback (CSRF). */
export function authorizeUrl(cfg: PinterestConfig, state: string): string {
  const p = new URLSearchParams({
    client_id: cfg.appId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: PINTEREST_SCOPES.join(','),
    state,
  });
  return `${AUTH}?${p.toString()}`;
}

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
}

/** Exchange the authorization code. Pinterest expects Basic auth + form body. */
export async function exchangeCode(cfg: PinterestConfig, code: string): Promise<TokenResponse> {
  const basic = Buffer.from(`${cfg.appId}:${cfg.appSecret}`).toString('base64');
  const res = await fetch(`${API}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: cfg.redirectUri,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`pinterest token exchange failed: ${res.status} ${await res.text().catch(() => '')}`);
  }
  return (await res.json()) as TokenResponse;
}

async function get<T>(token: string, path: string, params: Record<string, string> = {}): Promise<T> {
  const url = `${API}${path}${Object.keys(params).length ? `?${new URLSearchParams(params)}` : ''}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`pinterest GET ${path} -> ${res.status}`);
  return (await res.json()) as T;
}

interface Paged<T> { items: T[]; bookmark?: string | null }

/** All of the authorised user's boards. Bounded — nobody needs 40 pages. */
export async function listBoards(token: string, maxPages = 4) {
  const out: { id: string; name: string; description?: string | null; pin_count?: number }[] = [];
  let bookmark: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const params: Record<string, string> = { page_size: '25' };
    if (bookmark) params.bookmark = bookmark;
    const page = await get<Paged<{ id: string; name: string; description?: string | null; pin_count?: number }>>(
      token, '/boards', params,
    );
    out.push(...(page.items ?? []));
    if (!page.bookmark) break;
    bookmark = page.bookmark;
  }
  return out;
}

/** Pins within a board. Capped — we want a taste sample, not an archive. */
export async function listPins(token: string, boardId: string, maxPins = 100) {
  const out: {
    id: string; title?: string | null; description?: string | null;
    alt_text?: string | null; link?: string | null; created_at?: string | null;
  }[] = [];
  let bookmark: string | undefined;
  while (out.length < maxPins) {
    const params: Record<string, string> = { page_size: '25' };
    if (bookmark) params.bookmark = bookmark;
    const page = await get<Paged<(typeof out)[number]>>(token, `/boards/${boardId}/pins`, params);
    out.push(...(page.items ?? []));
    if (!page.bookmark || (page.items ?? []).length === 0) break;
    bookmark = page.bookmark;
  }
  return out.slice(0, maxPins).map((p) => ({ ...p, board_id: boardId }));
}

/**
 * Sample a user's taste: every board, and pins from the largest few.
 * Bounded on purpose — 300 pins is plenty to characterise someone, and it keeps
 * us well inside Trial-tier rate limits.
 */
export async function sampleForTaste(token: string, opts: { boardsToSample?: number; pinsPerBoard?: number } = {}) {
  const { boardsToSample = 6, pinsPerBoard = 50 } = opts;
  const boards = await listBoards(token);
  const ranked = [...boards].sort((a, b) => (b.pin_count ?? 0) - (a.pin_count ?? 0)).slice(0, boardsToSample);

  const pins: Awaited<ReturnType<typeof listPins>> = [];
  for (const b of ranked) {
    try {
      pins.push(...(await listPins(token, b.id, pinsPerBoard)));
    } catch {
      // One unreadable board (deleted, secret, rate-limited) must not sink the
      // whole connection — partial taste beats no taste.
    }
  }
  return { boards, pins };
}
