import { useState } from 'react';
import { FastForward, Play, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';

const QUICK_OUTCOMES = [
  { value: null, label: 'Random Ball' },
  { value: '6', label: 'Force 6' },
  { value: '4', label: 'Force 4' },
  { value: 'W', label: 'Force Wicket' },
  { value: 'wide', label: 'Wide' },
  { value: '0', label: 'Dot' },
];

export function AdminPanel({ matchId, token, user }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  if (!user || user.role !== 'admin') return null;

  async function trigger({ count = 1, outcome = null }) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.simulate(matchId, token, { count, outcome: outcome || undefined });
      const last = res.ball;
      setMsg(
        last
          ? `Bowled ${res.simulatedCount} ball(s) · Latest #${last.seq}: ${last.batter} (${last.totalRuns}r${last.isWicket ? ' W' : ''})`
          : 'Match cycled to a fresh game!'
      );
    } catch (err) {
      setMsg(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Admin simulator controls"
      className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-amber-200">
            Admin Simulator Controls ({matchId})
          </h3>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ count: 6 })}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-500/30 disabled:opacity-50"
        >
          <FastForward className="h-3 w-3" aria-hidden="true" />
          Bowl 6 balls
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {QUICK_OUTCOMES.map((o) => (
          <button
            key={o.label}
            type="button"
            disabled={busy}
            onClick={() => trigger({ count: 1, outcome: o.value })}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200 disabled:opacity-50"
          >
            <Play className="h-2.5 w-2.5" aria-hidden="true" />
            {o.label}
          </button>
        ))}
      </div>

      {msg && <p className="mt-2 text-[11px] text-amber-200/90">{msg}</p>}
    </section>
  );
}
