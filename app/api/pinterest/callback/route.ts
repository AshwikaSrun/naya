import { NextRequest, NextResponse } from 'next/server';
import { resolveUserId } from '@/lib/agent/userId';
import { getAgentDb } from '@/lib/agent/db';
import { exchangeCode, getConfig, sampleForTaste } from '@/lib/pinterest/client';
import { extractTaste, mergeIntoProfile } from '@/lib/pinterest/tasteFromPins';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Pinterest OAuth callback.
 *
 * Reads boards and pins once, derives taste tags, merges them into the user's
 * profile, and then **throws the source material away**. No pins, no board
 * contents, and no access token are persisted — the token is used for this one
 * request and discarded.
 *
 * That is a deliberate product decision, not just hygiene. Naya's whole pitch
 * is an agent that works only for the user; quietly warehousing someone's
 * Pinterest would contradict it, and after the Phia cookie-stuffing story the
 * category has no credibility left to spend on data it didn't need to keep.
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const home = new URL('/for-you', url.origin);

  const userId = await resolveUserId(req);
  if (!userId) return NextResponse.redirect(new URL('/signup', url.origin));

  const cfg = getConfig();
  if (!cfg) {
    home.searchParams.set('pinterest', 'not_configured');
    return NextResponse.redirect(home);
  }

  // CSRF: the state we issued must come back unchanged.
  const expected = req.cookies.get('naya-pin-state')?.value;
  const got = url.searchParams.get('state');
  if (!expected || !got || expected !== got) {
    home.searchParams.set('pinterest', 'state_mismatch');
    return NextResponse.redirect(home);
  }

  if (url.searchParams.get('error')) {
    home.searchParams.set('pinterest', 'declined');
    return NextResponse.redirect(home);
  }

  const code = url.searchParams.get('code');
  if (!code) {
    home.searchParams.set('pinterest', 'no_code');
    return NextResponse.redirect(home);
  }

  try {
    const { access_token } = await exchangeCode(cfg, code);
    const { boards, pins } = await sampleForTaste(access_token, { boardsToSample: 6, pinsPerBoard: 50 });
    const signal = extractTaste(boards, pins);

    const db = getAgentDb();
    if (!db) {
      home.searchParams.set('pinterest', 'db_unavailable');
      return NextResponse.redirect(home);
    }

    const { data: existing } = await db
      .from('user_taste_profile')
      .select('preferred_brands, preferred_categories, style_tags, era_preference')
      .eq('user_id', userId)
      .maybeSingle();

    const base = {
      preferred_brands: existing?.preferred_brands ?? [],
      preferred_categories: existing?.preferred_categories ?? [],
      style_tags: existing?.style_tags ?? [],
      era_preference: existing?.era_preference ?? [],
    };

    const { profile, applied } = mergeIntoProfile(base, signal);

    if (applied) {
      const { error } = await db.from('user_taste_profile').upsert(
        { user_id: userId, ...profile, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      );
      if (error) console.error('[pinterest/callback] upsert:', error.message);
    }

    // Log what we learned, never what we read.
    console.log(
      `[pinterest] user=${userId} boards=${signal.scannedBoards} pins=${signal.scannedPins} ` +
        `conf=${signal.confidence} applied=${applied}`,
    );

    home.searchParams.set('pinterest', applied ? 'connected' : 'low_signal');
    home.searchParams.set('pin_conf', String(signal.confidence));
    if (applied) {
      const learned = [...signal.style_tags.slice(0, 2), ...signal.preferred_brands.slice(0, 2)];
      if (learned.length) home.searchParams.set('pin_learned', learned.join(','));
    }

    const res = NextResponse.redirect(home);
    res.cookies.delete('naya-pin-state'); // token is never written anywhere
    return res;
  } catch (err) {
    console.error('[pinterest/callback]', (err as Error).message);
    home.searchParams.set('pinterest', 'failed');
    return NextResponse.redirect(home);
  }
}
