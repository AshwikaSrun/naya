'use client';

/**
 * Pinterest connect card.
 *
 * The pitch is one line and it's true: a board someone curated over years is a
 * better description of their taste than any quiz they'd sit through. The card
 * says exactly what is read and exactly what is kept, because "we only keep the
 * tags" is a real differentiator right now and worth spending a sentence on.
 */

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';

const COPY: Record<string, { tone: 'ok' | 'warn' | 'err'; text: string }> = {
  connected:      { tone: 'ok',   text: 'Pinterest connected — your taste profile just got sharper.' },
  low_signal:     { tone: 'warn', text: "Connected, but your boards didn't have enough fashion in them to learn from. Nothing was changed." },
  declined:       { tone: 'warn', text: 'No problem — nothing was connected.' },
  state_mismatch: { tone: 'err',  text: "That link expired. Try connecting again." },
  no_code:        { tone: 'err',  text: 'Pinterest didn\'t send us anything back. Try again.' },
  not_configured: { tone: 'err',  text: 'Pinterest isn\'t set up on this environment yet.' },
  db_unavailable: { tone: 'err',  text: 'Couldn\'t save your profile just now. Try again shortly.' },
  failed:         { tone: 'err',  text: 'Something went wrong talking to Pinterest.' },
};

export default function PinterestConnect() {
  const params = useSearchParams();
  const [status, setStatus] = useState<string | null>(null);
  const [learned, setLearned] = useState<string[]>([]);

  useEffect(() => {
    const s = params.get('pinterest');
    if (s) setStatus(s);
    const l = params.get('pin_learned');
    if (l) setLearned(l.split(',').filter(Boolean));
  }, [params]);

  const msg = status ? COPY[status] : null;

  return (
    <div className="rounded-xl border border-black/8 bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-black/60">
        Taste
      </p>

      <p className="mt-2 text-[13px] leading-relaxed text-black/70">
        Connect Pinterest and Naya learns what you actually like — from boards you
        already made, instead of a quiz you'd have to sit through.
      </p>

      {msg && (
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-[12px] leading-relaxed ${
            msg.tone === 'ok'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
              : msg.tone === 'warn'
                ? 'border-[#e0d5c0] bg-[#faf7f1] text-[#7d6538]'
                : 'border-red-200 bg-red-50/70 text-red-900'
          }`}
        >
          {msg.text}
          {learned.length > 0 && (
            <span className="mt-1.5 flex flex-wrap gap-1.5">
              {learned.map((t) => (
                <span
                  key={t}
                  className="rounded-full border border-black/8 bg-white px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-black/60"
                >
                  {t}
                </span>
              ))}
            </span>
          )}
        </div>
      )}

      <a
        href="/api/pinterest/connect"
        className="mt-3 inline-flex items-center gap-2 rounded-lg bg-black px-4 py-2 text-[11px] uppercase tracking-[0.15em] text-white transition hover:bg-black/85"
      >
        {status === 'connected' ? 'Refresh from Pinterest' : 'Connect Pinterest'}
      </a>

      <p className="mt-3 border-t border-black/5 pt-3 text-[10.5px] leading-relaxed text-black/45">
        Read-only. Naya reads your board names and pin descriptions once, keeps the
        style tags it learns, and stores none of your pins — and no access token.
        We never post anything.
      </p>
    </div>
  );
}
