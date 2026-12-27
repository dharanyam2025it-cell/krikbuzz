import { Sparkles } from 'lucide-react';

export function InningsBanner({ summaries }) {
  if (!summaries || summaries.length === 0) return null;
  const latest = summaries[summaries.length - 1];

  return (
    <section
      aria-label={`Innings ${latest.innings} AI summary`}
      className="rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-emerald-950/45 via-slate-900/70 to-sky-950/35 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="font-display text-sm font-bold text-white">
            Innings {latest.innings} AI Summary · {latest.battingTeam} {latest.runs}/{latest.wickets} ({latest.overs} ov)
          </h2>
        </div>
        <span className="rounded-full border border-slate-700/80 bg-slate-900/80 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">
          {latest.engine}
        </span>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-200 sm:text-sm">{latest.summary}</p>
      {Array.isArray(latest.highlights) && latest.highlights.length > 0 && (
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {latest.highlights.map((h, i) => (
            <li
              key={i}
              className="rounded-xl border border-slate-800/80 bg-slate-950/55 px-3 py-2 text-xs leading-relaxed text-slate-300"
            >
              <span className="mr-1.5 font-mono text-[10px] font-bold text-emerald-400">
                0{i + 1}
              </span>
              {h}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
