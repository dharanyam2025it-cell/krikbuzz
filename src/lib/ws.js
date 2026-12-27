/**
 * Reconnecting WebSocket client that tracks `lastSeq` and requests exact replay
 * via `/ws?matchId=<id>&since=<lastSeq>` whenever the connection drops.
 */
export function createMatchSocket({ matchId, initialSeq = 0, onStatus, onEvent }) {
  let ws = null;
  let lastSeq = initialSeq;
  let closedByUser = false;
  let retryAttempt = 0;
  let retryTimer = null;

  function buildUrl() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    return `${proto}//${host}/ws?matchId=${encodeURIComponent(matchId)}&since=${encodeURIComponent(lastSeq)}`;
  }

  function connect() {
    if (closedByUser) return;
    onStatus?.(retryAttempt > 0 ? 'reconnecting' : 'connecting');

    try {
      ws = new WebSocket(buildUrl());
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      retryAttempt = 0;
      onStatus?.('live');
    };

    ws.onmessage = (evt) => {
      let msg;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }

      if (msg.type === 'ball' && Number.isInteger(msg.seq)) {
        if (msg.seq <= lastSeq) return; // client-side dedup safety belt
        lastSeq = msg.seq;
      }
      if (msg.type === 'connected' && Number.isInteger(msg.latestSeq) && lastSeq === 0 && msg.since === 0) {
        // Replay will advance lastSeq ball-by-ball
      }
      onEvent?.(msg);
    };

    ws.onclose = () => {
      if (closedByUser) return;
      onStatus?.('offline');
      scheduleReconnect();
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  }

  function scheduleReconnect() {
    clearTimeout(retryTimer);
    retryAttempt += 1;
    const base = Math.min(8000, 600 * Math.pow(1.6, retryAttempt - 1));
    const jitter = Math.random() * 400;
    retryTimer = setTimeout(connect, base + jitter);
  }

  connect();

  return {
    getLastSeq: () => lastSeq,
    setLastSeq: (seq) => {
      if (Number.isInteger(seq) && seq > lastSeq) lastSeq = seq;
    },
    close: () => {
      closedByUser = true;
      clearTimeout(retryTimer);
      if (ws) ws.close();
    },
  };
}
