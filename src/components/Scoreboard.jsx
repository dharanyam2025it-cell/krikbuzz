import { MapPin, Target, Trophy, Zap } from 'lucide-react';
import { getOutcomeChip, getTeamColor, getTeamFullName } from '../lib/format';

export function Scoreboard({ match, scorecard, flashKind, isOffline, offlineSavedAt }) {
  if (!match || !scorecard) {
    return (
      <section className="animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="h-4 w-44 rounded bg-slate-800" />
        <div className="mt-4 h-12 w-52 rounded bg-slate-800" />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="h-14 rounded-xl bg-slate-800" />
          <div className="h-14 rounded-xl bg-slate-800" />
        </div>
      </section>
    );
  }

  const battingColor = getTeamColor(match, scorecard.battingTeam);
  const battingFull = getTeamFullName(match, scorecard.battingTeam);
  const inn1 = scorecard.innings?.[0];
  const flashClass =
    flashKind === 'wicket'
      ? 'animate-wicket-flash border-rose-500/50'
      : flashKind === 'boundary'
        ? 'animate-score-flash border-emerald-500/50'
        : 'border-slate-800/90';

  const statusPill =
    scorecard.status === 'completed'
      ? { label: 'RESULT', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' }
      : scorecard.status === 'innings_break'
        ? { label: 'INNINGS BREAK', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' }
        : { label: `${scorecard.currentInnings === 1 ? '1ST' : '2ND'} INN · LIVE`, cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' };

  return (
    <section
      aria-label="Live scoreboard"
      className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br from-[#0e2032] via-[#0b1826] to-[#08131f] p-4 shadow-2xl shadow-black/40 transition-colors sm:p-6 ${flashClass}`}
    >
      {/* Ambient team color glow */}
      <div
        className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full opacity-15 blur-3xl"
        style={{ backgroundColor: battingColor }}
        aria-hidden="true"
      />

      {/* Offline snapshot banner */}
      {isOffline && (
        <div className="mb-3 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
          <span>Showing cached offline scorecard</span>
          {offlineSavedAt && (
            <span className="tabular-nums text-amber-300/80">
              {new Date(offlineSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>
      )}

      {/* Top metadata row */}
      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider ${statusPill.cls}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
            {statusPill.label}
          </span>
          <span className="font-medium text-slate-300">{match.format}</span>
          {match.venue && (
            <span className="hidden items-center gap-1 sm:inline-flex">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              {match.venue}
            </span>
          )}
        </div>
        <span className="tabular-nums text-[11px] font-mono text-slate-400">
          Seq #{scorecard.lastSeq}
        </span>
      </div>

      {/* Main score display */}
      <div className="relative mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <span
              className="h-3 w-3 rounded-full ring-2 ring-white/15"
              style={{ backgroundColor: battingColor }}
              aria-hidden="true"
            />
            <span className="text-sm font-semibold tracking-wide text-slate-200 sm:text-base">
              {battingFull}
            </span>
            <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
              BAT
            </span>
          </div>

          <div
            aria-live="polite"
            aria-atomic="true"
            className="mt-1 flex items-baseline gap-2.5"
          >
            <span className="font-display tabular-nums text-5xl font-bold tracking-tight text-white sm:text-6xl">
              {scorecard.runs}/{scorecard.wickets}
            </span>
            <span className="font-mono tabular-nums text-lg font-semibold text-emerald-300 sm:text-xl">
              ({scorecard.overs}/{scorecard.oversPerInnings})
            </span>
          </div>

          {/* 1st innings summary when chasing */}
          {scorecard.currentInnings === 2 && inn1 && (
            <p className="mt-1 text-xs text-slate-400">
              1st Inn: <span className="font-semibold text-slate-200">{inn1.battingTeam} {inn1.runs}/{inn1.wickets}</span> ({inn1.overs} ov)
            </p>
          )}
        </div>

        {/* Rate metrics */}
        <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          <div className="flex items-center gap-2">
            <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 px-3 py-1.5 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">CRR</div>
              <div className="font-mono tabular-nums text-sm font-bold text-white sm:text-base">
                {scorecard.runRate.toFixed(2)}
              </div>
            </div>
            {scorecard.requiredRunRate !== null && scorecard.status !== 'completed' && (
              <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">RRR</div>
                <div className="font-mono tabular-nums text-sm font-bold text-sky-200 sm:text-base">
                  {scorecard.requiredRunRate.toFixed(2)}
                </div>
              </div>
            )}
            {scorecard.target != null && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-center">
                <div className="flex items-center justify-center gap-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  <Target className="h-2.5 w-2.5" aria-hidden="true" />
                  TGT
                </div>
                <div className="font-mono tabular-nums text-sm font-bold text-amber-200 sm:text-base">
                  {scorecard.target}
                </div>
              </div>
            )}
          </div>

          {scorecard.resultText ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200">
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              {scorecard.resultText}
            </div>
          ) : scorecard.currentInnings === 2 && scorecard.runsNeeded != null ? (
            <p className="text-xs font-medium text-sky-300">
              Need <span className="tabular-nums font-bold text-white">{scorecard.runsNeeded}</span> runs in{' '}
              <span className="tabular-nums font-bold text-white">{scorecard.ballsRemaining}</span> balls
            </p>
          ) : (
            <p className="text-xs text-slate-400">
              vs <span className="font-semibold text-slate-200">{getTeamFullName(match, scorecard.bowlingTeam)}</span>
            </p>
          )}
        </div>
      </div>

      {/* Crease batters & bowler */}
      <div className="relative mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            At the Crease
          </div>
          <div className="space-y-1 text-sm">
            {[scorecard.currentStriker, scorecard.currentNonStriker].filter(Boolean).map((bt, idx) => (
              <div key={bt.name} className="flex items-center justify-between gap-2">
                <span className={`truncate ${idx === 0 ? 'font-semibold text-white' : 'text-slate-300'}`}>
                  {bt.name}
                  {idx === 0 && <span className="ml-1 text-emerald-400">*</span>}
                </span>
                <span className="font-mono tabular-nums text-xs text-slate-300">
                  <strong className="text-white">{bt.runs}</strong>({bt.balls})
                  <span className="ml-2 hidden text-slate-500 sm:inline">SR {bt.strikeRate}</span>
                </span>
              </div>
            ))}
            {!scorecard.currentStriker && <p className="text-xs text-slate-500">Waiting for first ball…</p>}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Current Bowler
          </div>
          {scorecard.currentBowler ? (
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate font-semibold text-white">{scorecard.currentBowler.name}</span>
              <span className="font-mono tabular-nums text-xs text-slate-300">
                <strong className="text-white">
                  {scorecard.currentBowler.wickets}/{scorecard.currentBowler.runs}
                </strong>{' '}
                ({scorecard.currentBowler.overs})
                <span className="ml-2 hidden text-slate-500 sm:inline">
                  EC {scorecard.currentBowler.economy}
                </span>
              </span>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Waiting for bowler…</p>
          )}

          {/* Last 6 balls strip */}
          <div className="mt-2.5 flex items-center gap-1.5">
            <span className="mr-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              <Zap className="h-3 w-3 text-emerald-400" aria-hidden="true" />
              Last 6
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(scorecard.recentBalls || []).map((b) => {
                const chip = getOutcomeChip(b);
                return (
                  <span
                    key={b.seq}
                    title={`Ball ${b.overDisplay}: ${chip.label}`}
                    className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-semibold tabular-nums ${chip.className}`}
                  >
                    {chip.label}
                  </span>
                );
              })}
              {(!scorecard.recentBalls || scorecard.recentBalls.length === 0) && (
                <span className="text-xs text-slate-500">—</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
