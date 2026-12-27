import { Medal, Trophy } from 'lucide-react';

export function LeaderboardPanel({ leaderboard, currentUserId }) {
  return (
    <div className="rounded-2xl border border-slate-800/90 bg-[#0b1826]/85">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-white">Live Leaderboard</h2>
        </div>
        <span className="text-[11px] text-slate-400">10 exact · 3 adjacent</span>
      </div>

      {!leaderboard || leaderboard.length === 0 ? (
        <div className="px-4 py-10 text-center text-xs text-slate-400">
          No predictions scored yet. Make a prediction before the next over starts to take #1!
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800/70 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="px-4 py-2.5 font-semibold">Rank</th>
                <th className="px-2 py-2.5 font-semibold">Fan</th>
                <th className="px-2 py-2.5 text-center font-semibold">Exact</th>
                <th className="px-2 py-2.5 text-center font-semibold">Close</th>
                <th className="px-4 py-2.5 text-right font-semibold">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {leaderboard.map((row) => {
                const isMe = row.userId === currentUserId;
                return (
                  <tr
                    key={row.userId}
                    className={`${isMe ? 'bg-emerald-500/10' : 'hover:bg-slate-800/30'}`}
                  >
                    <td className="px-4 py-2.5 font-mono font-bold tabular-nums">
                      {row.rank <= 3 ? (
                        <span
                          className={`inline-flex items-center gap-1 ${
                            row.rank === 1
                              ? 'text-amber-400'
                              : row.rank === 2
                                ? 'text-slate-300'
                                : 'text-orange-400'
                          }`}
                        >
                          <Medal className="h-3.5 w-3.5" aria-hidden="true" />
                          {row.rank}
                        </span>
                      ) : (
                        <span className="text-slate-400">#{row.rank}</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 font-medium text-slate-100">
                      {row.name}
                      {isMe && (
                        <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                          YOU
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono tabular-nums text-emerald-300">
                      {row.exactHits}
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono tabular-nums text-sky-300">
                      {row.closeHits}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-sm font-bold tabular-nums text-white">
                      {row.totalPoints}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
