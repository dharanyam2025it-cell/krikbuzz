export function getOutcomeChip(ball) {
  if (ball.isWicket) {
    return {
      label: ball.runsBat > 0 ? `W+${ball.runsBat}` : 'W',
      className: 'bg-rose-500 text-white border-rose-400/70 shadow-sm shadow-rose-500/30',
    };
  }
  if (ball.extrasType === 'wide') {
    return {
      label: ball.extras > 1 ? `${ball.extras}Wd` : 'Wd',
      className: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
    };
  }
  if (ball.extrasType === 'noball') {
    return {
      label: ball.runsBat > 0 ? `${ball.runsBat}+Nb` : 'Nb',
      className: 'bg-amber-500/25 text-amber-200 border-amber-400/50',
    };
  }
  if (ball.extrasType === 'bye' || ball.extrasType === 'legbye') {
    const tag = ball.extrasType === 'bye' ? 'B' : 'Lb';
    return {
      label: `${ball.extras}${tag}`,
      className: 'bg-slate-700/80 text-slate-200 border-slate-500/40',
    };
  }
  if (ball.runsBat === 6) {
    return {
      label: '6',
      className: 'bg-sky-500 text-slate-950 border-sky-300/70 shadow-sm shadow-sky-500/30 font-bold',
    };
  }
  if (ball.runsBat === 4) {
    return {
      label: '4',
      className: 'bg-emerald-500 text-slate-950 border-emerald-300/70 shadow-sm shadow-emerald-500/30 font-bold',
    };
  }
  if (ball.runsBat === 0) {
    return {
      label: '•',
      className: 'bg-slate-800/90 text-slate-400 border-slate-700/70',
    };
  }
  return {
    label: String(ball.runsBat),
    className: 'bg-slate-700/70 text-slate-100 border-slate-600/60',
  };
}

export function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function getTeamColor(match, shortName) {
  if (!match) return '#10b981';
  if (match.teamA?.shortName === shortName) return match.teamA.color || '#38bdf8';
  if (match.teamB?.shortName === shortName) return match.teamB.color || '#facc15';
  return '#10b981';
}

export function getTeamFullName(match, shortName) {
  if (!match) return shortName;
  if (match.teamA?.shortName === shortName) return match.teamA.name;
  if (match.teamB?.shortName === shortName) return match.teamB.name;
  return shortName;
}
