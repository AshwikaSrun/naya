'use client';

/**
 * Fit verdict card for the product detail panel.
 *
 * Renders the one thing Phia and Daydream structurally cannot say: whether this
 * specific one-of-one garment fits this specific body — including, loudly, when
 * we don't know.
 *
 * The "can't tell" state is not an error state. It is the product working
 * correctly, and it is styled to look considered rather than broken.
 */

import { useEffect, useState } from 'react';
import { buildVerdict, type FitProfile, type Verdict } from '@/lib/fit/verdict';

const PROFILE_KEY = 'naya-fit-profile';

export function getFitProfile(): FitProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    return raw ? (JSON.parse(raw) as FitProfile) : null;
  } catch {
    return null;
  }
}

export function saveFitProfile(p: FitProfile) {
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
    window.dispatchEvent(new CustomEvent('naya-fit-profile-update'));
  } catch {
    /* storage unavailable — verdict simply stays in its unknown state */
  }
}

const TONE: Record<Verdict['call'], { dot: string; text: string; ring: string }> = {
  fits:          { dot: 'bg-emerald-600', text: 'text-emerald-800', ring: 'border-emerald-200 bg-emerald-50/60' },
  probably_fits: { dot: 'bg-[#a68b5b]',   text: 'text-[#7d6538]',   ring: 'border-[#e0d5c0] bg-[#faf7f1]' },
  probably_not:  { dot: 'bg-red-500',     text: 'text-red-800',     ring: 'border-red-200 bg-red-50/60' },
  unknown:       { dot: 'bg-black/25',    text: 'text-black/70',    ring: 'border-black/10 bg-white/70' },
};

const CONF_LABEL: Record<Verdict['confidence'], string> = {
  high: 'high confidence',
  medium: 'medium confidence',
  low: 'low confidence',
  none: 'not enough to judge',
};

interface Props {
  title: string;
  price: number;
  originalPrice?: number;
  source: string;
  measurements?: { pitToPit?: number; length?: number; shoulder?: number };
}

export default function FitVerdict({ title, price, originalPrice, source, measurements }: Props) {
  const [profile, setProfile] = useState<FitProfile | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftMin, setDraftMin] = useState('');
  const [draftMax, setDraftMax] = useState('');

  useEffect(() => {
    const load = () => setProfile(getFitProfile());
    load();
    window.addEventListener('naya-fit-profile-update', load);
    return () => window.removeEventListener('naya-fit-profile-update', load);
  }, []);

  useEffect(() => {
    if (profile?.chestMin != null) setDraftMin(String(profile.chestMin));
    if (profile?.chestMax != null) setDraftMax(String(profile.chestMax));
  }, [profile]);

  const v = buildVerdict({ title, price, originalPrice, source, measurements }, profile);
  const tone = TONE[v.call];

  const commit = () => {
    const lo = parseFloat(draftMin);
    const hi = parseFloat(draftMax);
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo <= 0 || hi < lo) return;
    saveFitProfile({ ...(profile ?? {}), chestMin: lo, chestMax: hi, keptCount: profile?.keptCount ?? 0 });
    setEditing(false);
  };

  return (
    <div className={`mt-4 rounded-xl border p-4 ${tone.ring}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className={`mt-[6px] h-2 w-2 shrink-0 rounded-full ${tone.dot}`} aria-hidden />
          <div>
            <p className={`text-[13px] font-medium leading-snug ${tone.text}`}>{v.headline}</p>
            <p className="mt-0.5 text-[9px] uppercase tracking-[0.15em] text-black/40">
              fit check · {CONF_LABEL[v.confidence]}
              {v.archetypeLabel ? ` · ${v.archetypeLabel}` : ''}
            </p>
          </div>
        </div>
        {v.estimatedChest != null && (
          <div className="shrink-0 text-right">
            <p className="text-[9px] uppercase tracking-[0.15em] text-black/40">est. pit to pit</p>
            <p className="text-xs font-medium tabular-nums text-black">
              {v.estimatedChest}
              {v.estimatedChestMargin ? ` ±${v.estimatedChestMargin}` : ''} in
            </p>
          </div>
        )}
      </div>

      {v.reasons.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {v.reasons.map((r, i) => (
            <li key={i} className="text-[11.5px] leading-relaxed text-black/65">{r}</li>
          ))}
        </ul>
      )}

      {v.flags.length > 0 && (
        <ul className="mt-3 space-y-1.5 border-t border-black/5 pt-3">
          {v.flags.map((f, i) => (
            <li key={i} className="flex gap-2 text-[11.5px] leading-relaxed text-amber-900">
              <span aria-hidden className="select-none">⚠</span>
              <span>{f}</span>
            </li>
          ))}
        </ul>
      )}

      {v.askSeller.length > 0 && (
        <div className="mt-3 border-t border-black/5 pt-3">
          {v.askSeller.map((a, i) => (
            <p key={i} className="text-[11.5px] leading-relaxed text-black/55">{a}</p>
          ))}
        </div>
      )}

      {/* Profile capture — the verdict is useless without a body to compare against. */}
      <div className="mt-3 border-t border-black/5 pt-3">
        {!editing ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-[10px] uppercase tracking-[0.15em] text-[#a68b5b] underline-offset-2 hover:underline"
          >
            {profile?.chestMin != null
              ? `your range: ${profile.chestMin}–${profile.chestMax} in · edit`
              : 'set your fit range'}
          </button>
        ) : (
          <div>
            <p className="text-[10px] uppercase tracking-[0.15em] text-black/40">
              pit to pit of jackets you actually wear
            </p>
            <div className="mt-2 flex items-center gap-2">
              <input
                inputMode="decimal"
                value={draftMin}
                onChange={(e) => setDraftMin(e.target.value)}
                placeholder="22"
                aria-label="minimum pit to pit in inches"
                className="w-16 rounded-md border border-black/10 bg-white px-2 py-1 text-xs tabular-nums outline-none focus:border-[#a68b5b]"
              />
              <span className="text-xs text-black/40">to</span>
              <input
                inputMode="decimal"
                value={draftMax}
                onChange={(e) => setDraftMax(e.target.value)}
                placeholder="25"
                aria-label="maximum pit to pit in inches"
                className="w-16 rounded-md border border-black/10 bg-white px-2 py-1 text-xs tabular-nums outline-none focus:border-[#a68b5b]"
              />
              <span className="text-xs text-black/40">in</span>
              <button
                type="button"
                onClick={commit}
                className="ml-auto rounded-md bg-black px-3 py-1 text-[10px] uppercase tracking-[0.15em] text-white"
              >
                save
              </button>
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-black/45">
              Lay a jacket you love flat, measure armpit to armpit. Do it for your loosest and
              tightest and you're done.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
