const SNAPSHOT_PREFIX = 'krikbuzz_snapshot_';

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js');
    return reg;
  } catch {
    return null;
  }
}

export function saveOfflineSnapshot(matchId, payload) {
  try {
    localStorage.setItem(
      `${SNAPSHOT_PREFIX}${matchId}`,
      JSON.stringify({ savedAt: new Date().toISOString(), ...payload })
    );
  } catch {
    // Ignore storage issues
  }
}

export function loadOfflineSnapshot(matchId) {
  try {
    const raw = localStorage.getItem(`${SNAPSHOT_PREFIX}${matchId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function requestNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function getNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function sendWicketNotification(ball) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const title = `WICKET! ${ball.battingTeam} ${ball.score.runs}/${ball.score.wickets}`;
  const body = `${ball.batter} is ${ball.wicketType || 'out'} b ${ball.bowler} (${ball.overDisplay} ov)`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.showNotification) {
        await reg.showNotification(title, {
          body,
          icon: '/icons/icon.svg',
          badge: '/icons/icon.svg',
          tag: `wicket-${ball.matchId}-${ball.seq}`,
          vibrate: [160, 80, 160],
        });
        return;
      }
    }
    // Fallback to direct Notification API
    new Notification(title, {
      body,
      icon: '/icons/icon.svg',
      tag: `wicket-${ball.matchId}-${ball.seq}`,
    });
  } catch {
    // Non-fatal
  }
}
