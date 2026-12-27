import { Bell, BellOff, LogIn, LogOut, Radio, ShieldCheck, Wifi, WifiOff } from 'lucide-react';

const STATUS_MAP = {
  live: { label: 'LIVE', dot: 'bg-emerald-400 animate-pulse', text: 'text-emerald-300', ring: 'border-emerald-500/35 bg-emerald-500/10' },
  connecting: { label: 'CONNECTING', dot: 'bg-amber-400 animate-pulse', text: 'text-amber-300', ring: 'border-amber-500/35 bg-amber-500/10' },
  reconnecting: { label: 'SYNCING', dot: 'bg-amber-400 animate-pulse', text: 'text-amber-300', ring: 'border-amber-500/35 bg-amber-500/10' },
  offline: { label: 'OFFLINE', dot: 'bg-rose-500', text: 'text-rose-300', ring: 'border-rose-500/35 bg-rose-500/10' },
};

export function Header({
  matches,
  selectedMatchId,
  onSelectMatch,
  wsStatus,
  viewerCount,
  isOffline,
  user,
  onOpenAuth,
  onLogout,
  wicketAlerts,
  onToggleWicketAlerts,
}) {
  const st = isOffline ? STATUS_MAP.offline : STATUS_MAP[wsStatus] || STATUS_MAP.connecting;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#07111a]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        {/* Brand */}
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 shadow-lg shadow-emerald-900/40">
            <Radio className="h-4.5 w-4.5 text-slate-950" aria-hidden="true" />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-[#07111a]" />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="font-display flex items-center gap-1.5 text-base font-bold tracking-tight text-white sm:text-lg">
              <span>Krikbuzz</span>
              <span className="text-emerald-400">Live</span>
            </div>
            <p className="hidden truncate text-[11px] text-slate-400 sm:block">
              Real-time AI Match Centre
            </p>
          </div>
        </div>

        {/* Center: Status pill + Match Switcher */}
        <div className="flex items-center gap-2">
          {matches.length > 1 && (
            <label className="sr-only" htmlFor="match-selector">
              Select match
            </label>
          )}
          {matches.length > 1 && (
            <select
              id="match-selector"
              value={selectedMatchId}
              onChange={(e) => onSelectMatch(e.target.value)}
              className="hidden max-w-[190px] truncate rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-emerald-500 focus:outline-none md:block"
            >
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.teamA.shortName} vs {m.teamB.shortName} ({m.id})
                </option>
              ))}
            </select>
          )}

          <div
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide ${st.ring} ${st.text}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} aria-hidden="true" />
            <span>{st.label}</span>
            {wsStatus === 'live' && !isOffline && (
              <Wifi className="hidden h-3 w-3 opacity-80 sm:block" aria-hidden="true" />
            )}
            {(wsStatus === 'offline' || isOffline) && (
              <WifiOff className="h-3 w-3 opacity-90" aria-hidden="true" />
            )}
            {viewerCount > 0 && wsStatus === 'live' && (
              <span className="tabular-nums hidden text-slate-300 sm:inline">· {viewerCount}</span>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleWicketAlerts}
            aria-label={wicketAlerts ? 'Disable wicket push notifications' : 'Enable wicket push notifications'}
            title={wicketAlerts ? 'Wicket alerts ON' : 'Enable wicket alerts'}
            className={`inline-flex h-8.5 w-8.5 items-center justify-center rounded-lg border transition focus:outline-none focus:ring-2 focus:ring-emerald-500/60 ${
              wicketAlerts
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700/80 bg-slate-900/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            {wicketAlerts ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </button>

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="hidden items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-xs sm:flex">
                {user.role === 'admin' && (
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-400" aria-label="Admin" />
                )}
                <span className="max-w-[110px] truncate font-medium text-slate-200">
                  {user.name}
                </span>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="inline-flex h-8.5 items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/70 px-2.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-300"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Match Switcher */}
      {matches.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto border-t border-slate-800/70 px-3 py-1.5 no-scrollbar md:hidden">
          {matches.map((m) => {
            const active = m.id === selectedMatchId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatch(m.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                    : 'bg-slate-900/60 text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.teamA.shortName} vs {m.teamB.shortName}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
