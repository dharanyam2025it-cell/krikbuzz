import { useState } from 'react';
import { CheckCircle2, Clock, Lock, Target, TrendingUp } from 'lucide-react';
import { api } from '../lib/api';

const BUCKETS = [
  { id: '0-5', label: '0–5 runs', desc: 'Tight over / wicket' },
  { id: '6-10', label: '6–10 runs', desc: 'Balanced over' },
  { id: '11+', label: '11+ runs', desc: 'Big boundary over' },
];

export function PredictionsPanel({
  matchId,
  scorecard,
  user,
  token,
  predictions,
  onPredictionAdded,
  onRequireAuth,
}) {
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const innings = scorecard?.currentInnings || 1;
  const maxOvers = scorecard?.oversPerInnings || 5;
  const nextOver = scorecard?.nextPredictableOver;
  const alreadyPredicted = nextOver
    ? predictions.find((p) => p.innings === innings && p.over === nextOver)
    : null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    if (!nextOver) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.submitPrediction(matchId, token, {
        innings,
        over: nextOver,
        bucket: selectedBucket,
      });
      onPredictionAdded(res.prediction);
      setFeedback({ type: 'success', text: `Locked in ${selectedBucket} for Innings ${innings}, Over ${nextOver}!` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-800/90 bg-[#0b1826]/85 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-2 text-sm font-bold text-white">
              <Target className="h-4 w-4 text-amber-400" aria-hidden="true" />
              Over Run Predictor
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              <strong className="text-emerald-300">+10 pts</strong> exact bucket ·{' '}
              <strong className="text-sky-300">+3 pts</strong> adjacent bucket
            </p>
          </div>
          {nextOver && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
              <Clock className="h-3 w-3" aria-hidden="true" />
              Inn {innings} · Over {nextOver}
            </span>
          )}
        </div>

        {!nextOver || scorecard?.status === 'completed' ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-xs text-slate-400">
            <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <span>
              All {maxOvers} overs in this innings have started or completed. Next prediction window opens when the next innings starts.
            </span>
          </div>
        ) : alreadyPredicted ? (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold text-emerald-200">
                  Prediction locked for Over {alreadyPredicted.over}
                </p>
                <p className="text-[11px] text-emerald-300/80">
                  You picked <strong className="text-white">{alreadyPredicted.bucket} runs</strong>. Results score automatically when the over ends.
                </p>
              </div>
            </div>
            <span className="rounded-lg bg-emerald-500/20 px-2.5 py-1 font-mono text-xs font-bold text-emerald-200">
              {alreadyPredicted.bucket}
            </span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <fieldset>
              <legend className="sr-only">Choose runs bucket for Over {nextOver}</legend>
              <div className="grid grid-cols-3 gap-2">
                {BUCKETS.map((b) => {
                  const active = selectedBucket === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedBucket(b.id)}
                      aria-pressed={active}
                      className={`flex flex-col items-center rounded-xl border px-2 py-3 text-center transition focus:outline-none focus:ring-2 focus:ring-emerald-400/60 ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/15 text-white shadow-sm shadow-emerald-500/20'
                          : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span className="font-mono text-sm font-bold tabular-nums">{b.id}</span>
                      <span className="mt-0.5 text-[10px] text-slate-400">{b.desc}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {user
                ? submitting
                  ? 'Locking prediction…'
                  : `Lock in "${selectedBucket}" for Over ${nextOver}`
                : 'Sign in to predict this over'}
            </button>
          </form>
        )}

        {feedback && (
          <div
            role="alert"
            className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
              feedback.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* User prediction history */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0b1826]/85">
        <div className="flex items-center gap-2 border-b border-slate-800/80 px-4 py-3">
          <TrendingUp className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-200">
            Your Predictions (This Match)
          </h3>
        </div>
        {!user ? (
          <div className="px-4 py-6 text-center text-xs text-slate-400">
            Sign in to track your predictions and climb the live leaderboard.
          </div>
        ) : predictions.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-slate-400">
            No predictions yet in this match cycle. Pick a bucket before the next over starts!
          </div>
        ) : (
          <ul className="divide-y divide-slate-800/60">
            {predictions.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <div>
                  <span className="font-semibold text-slate-200">
                    Inn {p.innings} · Over {p.over}
                  </span>
                  <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                    Pick: {p.bucket}
                  </span>
                  {p.status === 'scored' && (
                    <span className="ml-2 text-slate-400">
                      Actual: <strong className="text-slate-200">{p.actualRuns}</strong> ({p.actualBucket})
                    </span>
                  )}
                </div>
                {p.status === 'scored' ? (
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      p.points === 10
                        ? 'text-emerald-400'
                        : p.points === 3
                          ? 'text-sky-400'
                          : 'text-slate-500'
                    }`}
                  >
                    +{p.points} pts
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-amber-300">Pending</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
