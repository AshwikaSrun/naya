import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { resolveUserId } from '@/lib/agent/userId';
import { authorizeUrl, getConfig } from '@/lib/pinterest/client';

export const dynamic = 'force-dynamic';

/**
 * Start the Pinterest connection.
 *
 * Read-only scopes, minimum set, no write access — Naya never posts to anyone's
 * Pinterest. A random `state` is issued as an httpOnly cookie and verified on
 * callback so a third party can't hand us an authorization code.
 */
export async function GET(req: NextRequest) {
  const userId = await resolveUserId(req);
  if (!userId) return NextResponse.json({ error: 'no_user' }, { status: 401 });

  const cfg = getConfig();
  if (!cfg) {
    return NextResponse.json(
      { error: 'pinterest_not_configured', need: ['PINTEREST_APP_ID', 'PINTEREST_APP_SECRET', 'PINTEREST_REDIRECT_URI'] },
      { status: 503 },
    );
  }

  const state = randomBytes(16).toString('hex');
  const res = NextResponse.redirect(authorizeUrl(cfg, state));
  res.cookies.set('naya-pin-state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600, // ten minutes is plenty to click "allow"
  });
  return res;
}
