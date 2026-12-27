import { useState } from 'react';
import { getTeamFullName } from '../lib/format';

export function ScorecardTab({ match, scorecard }) {
  const inningsList = scorecard?.innings || [];
  const [selectedInn, setSelectedInn] = useState(inningsList.length ? inningsList[inningsList.length - 1].innings : 1);

  const inn = inningsList.find((i) => i.innings === selectedInn) || inningsList[0];

  if (!inn) {
    return (
      <div className="rounded-2xl border border-slate-800/90 bg-[#0b1826]/85 p-8 text-center text-xs text-slate-400">
        No scorecard data yet. Wait for the first delivery!
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {inningsList.length > 1 && (
        <div className="flex gap-2">
          {inningsList.map((i) => (
            <button
              key={i.innings}
              type="button"
              onClick={() => setSelectedInn(i.innings)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                inn.innings === i.innings
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              {getTeamFullName(match, i.battingTeam)} · {i.runs}/{i.wickets} ({i.overs})
            </button>
          ))}
        </div>
      )}

      {/* Batting Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0b1826]/85">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
          <h3 className="font-display text-sm font-bold text-white">
            {getTeamFullName(match, inn.battingTeam)} Batting
          </h3>
          <span className="font-mono text-xs text-slate-300 tabular-nums">
            {inn.runs}/{inn.wickets} ({inn.overs} ov)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800/70 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="px-4 py-2 font-semibold">Batter</th>
                <th className="px-2 py-2 text-right font-semibold">R</th>
                <th className="px-2 py-2 text-right font-semibold">B</th>
                <th className="px-2 py-2 text-right font-semibold">4s</th>
                <th className="px-2 py-2 text-right font-semibold">6s</th>
                <th className="px-4 py-2 text-right font-semibold">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {inn.batters.map((b) => (
                <tr key={b.name} className="hover:bg-slate-800/25">
                  <td className="px-4 py-2.5">
                    <div className={`font-semibold ${b.isOut ? 'text-slate-300' : 'text-white'}`}>
                      {b.name}
                      {!b.isOut && <span className="ml-1 text-emerald-400">*</span>}
                    </div>
                    <div className="text-[10px] text-slate-500">{b.dismissal}</div>
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono font-bold tabular-nums text-white">{b.runs}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-300">{b.balls}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-emerald-300">{b.fours}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-sky-300">{b.sixes}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-400">{b.strikeRate}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-800/80 bg-slate-950/40 text-xs text-slate-300">
                <td className="px-4 py-2 font-semibold" colSpan={6}>
                  Extras: <strong className="font-mono text-white">{inn.extras.total}</strong>{' '}
                  <span className="text-slate-400">
                    (wd {inn.extras.wide}, nb {inn.extras.noball}, b {inn.extras.bye}, lb {inn.extras.legbye})
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Bowling Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0b1826]/85">
        <div className="border-b border-slate-800/80 px-4 py-3">
          <h3 className="font-display text-sm font-bold text-white">
            {getTeamFullName(match, inn.bowlingTeam)} Bowling
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800/70 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="px-4 py-2 font-semibold">Bowler</th>
                <th className="px-2 py-2 text-right font-semibold">O</th>
                <th className="px-2 py-2 text-right font-semibold">R</th>
                <th className="px-2 py-2 text-right font-semibold">W</th>
                <th className="px-4 py-2 text-right font-semibold">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {inn.bowlers.map((bw) => (
                <tr key={bw.name} className="hover:bg-slate-800/25">
                  <td className="px-4 py-2.5 font-semibold text-slate-200">{bw.name}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-300">{bw.overs}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-300">{bw.runs}</td>
                  <td className="px-2 py-2.5 text-right font-mono font-bold tabular-nums text-rose-300">{bw.wickets}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-400">{bw.economy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fall of Wickets + Over by Over */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-800/90 bg-[#0b1826]/85 p-4">
          <h3 className="font-display mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            Fall of Wickets
          </h3>
          {inn.fallOfWickets.length === 0 ? (
            <p className="text-xs text-slate-500">No wickets lost yet.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {inn.fallOfWickets.map((fw) => (
                <span
                  key={fw.wicketNum}
                  className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-100"
                >
                  <strong className="font-mono">{fw.runsAtFall}-{fw.wicketNum}</strong> {fw.batter} ({fw.overDisplay})
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-[#0b1826]/85 p-4">
          <h3 className="font-display mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            Over Summary
          </h3>
          <div className="space-y-1.5">
            {inn.overSummaries.map((ov) => (
              <div
                key={ov.over}
                className="flex items-center justify-between rounded-lg bg-slate-950/50 px-2.5 py-1.5 text-xs"
              >
                <span className="font-medium text-slate-300">
                  Ov {ov.over} <span className="text-slate-500">· {ov.bowler}</span>
                </span>
                <span className="font-mono font-bold tabular-nums text-white">
                  {ov.runs} runs
                  {ov.wickets > 0 && <span className="ml-1 text-rose-400">({ov.wickets}W)</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
