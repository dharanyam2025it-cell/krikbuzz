import { useState } from 'react';
import { Radio, Sparkles } from 'lucide-react';
import { getOutcomeChip } from '../lib/format';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'boundaries', label: '4s & 6s' },
  { id: 'wickets', label: 'Wickets' },
  { id: 'extras', label: 'Extras' },
];

export function BallFeed({ balls, loading }) {
  const [filter, setFilter] = useState('all');

  const filtered = balls.filter((b) => {
    if (filter === 'boundaries') return b.runsBat === 4 || b.runsBat === 6;
    if (filter === 'wickets') return b.isWicket;
    if (filter === 'extras') return b.extras > 0;
    return true;
  });

  return (
    <div className="flex flex-col rounded-2xl border border-slate-800/90 bg-[#0b1826]/85">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-white">Ball-by-Ball Commentary</h2>
          <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-300 tabular-nums">
            {balls.length}
          </span>
        </div>

        <div className="flex items-center gap-1" role="tablist" aria-label="Filter commentary">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                filter === f.id
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="kb-scroll max-h-[520px] divide-y divide-slate-800/60 overflow-y-auto">
        {loading && balls.length === 0 ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex animate-pulse gap-3">
                <div className="h-9 w-9 shrink-0 rounded-full bg-slate-800" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-1/3 rounded bg-slate-800" />
                  <div className="h-3 w-5/6 rounded bg-slate-800/70" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-slate-400">
            {balls.length === 0
              ? 'Waiting for the first delivery…'
              : `No deliveries match the "${filter}" filter yet.`}
          </div>
        ) : (
          filtered.map((ball, idx) => {
            const chip = getOutcomeChip(ball);
            const isAI = ball.commentaryEngine && !ball.commentaryEngine.startsWith('instant');
            return (
              <article
                key={ball.id || ball.seq}
                className={`flex items-start gap-3 px-4 py-3 transition hover:bg-slate-800/25 ${
                  idx === 0 && filter === 'all' ? 'animate-ball-pop bg-emerald-500/[0.03]' : ''
                }`}
              >
                <div className="flex w-11 shrink-0 flex-col items-center gap-1 pt-0.5">
                  <span
                    className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full border px-2 font-mono text-xs font-bold tabular-nums ${chip.className}`}
                  >
                    {chip.label}
                  </span>
                  <span className="font-mono text-[10px] font-medium text-slate-400 tabular-nums">
                    {ball.overDisplay}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                    <span className="font-semibold text-slate-200">
                      {ball.bowler} <span className="font-normal text-slate-500">to</span> {ball.batter}
                    </span>
                    <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400 tabular-nums">
                      <span>{ball.battingTeam} {ball.score?.runs}/{ball.score?.wickets}</span>
                      <span className="text-slate-600">·</span>
                      <span>#{ball.seq}</span>
                    </div>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                    {ball.commentary}
                  </p>
                  <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
                    <Sparkles className={`h-2.5 w-2.5 ${isAI ? 'text-sky-400' : 'text-emerald-500/70'}`} aria-hidden="true" />
                    <span>{isAI ? `AI (${ball.commentaryEngine})` : 'Grounded commentary'}</span>
                    {ball.replayed && (
                      <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.2 text-[9px] font-semibold text-amber-300">
                        REPLAYED
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
