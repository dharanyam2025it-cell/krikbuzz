import { WebSocketServer } from 'ws';

/**
 * WebSocket Hub (/ws?matchId=<id>&since=<seq>)
 *
 * Guarantees (M3):
 * 1. Fan-out of every ball to every connected client of a match in < 1 second (typically < 10 ms).
 * 2. Exact reconnect replay: a client sending `since=<seq>` receives EVERY missed ball
 *    with `ball.seq > since` in strictly ascending `seq` order BEFORE any live ball.
 * 3. Race-free replay-to-live handoff: live events arriving while replay is flushing are
 *    queued and deduplicated against `lastSentSeq`.
 */
export function createWebSocketHub({ server, repo, pubsub }) {
  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map(); // matchId -> Set<clientCtx>

  function getRoom(matchId) {
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    return rooms.get(matchId);
  }

  function safeSend(ws, obj) {
    if (ws.readyState === 1) {
      ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
    }
  }

  function deliverEventToClient(ctx, event, serialized) {
    if (ctx.ws.readyState !== 1) return;

    if (ctx.state === 'replaying') {
      ctx.buffer.push({ event, serialized });
      return;
    }

    if (event.type === 'ball') {
      if (event.seq <= ctx.lastSentSeq) return; // deduplicate
      ctx.lastSentSeq = event.seq;
    }
    ctx.ws.send(serialized);
  }

  // Subscribe to pub/sub events (both local and remote Redis instances)
  pubsub.subscribe((matchId, event) => {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) return;
    const serialized = JSON.stringify(event);
    for (const ctx of room) {
      deliverEventToClient(ctx, event, serialized);
    }
  });

  // Handle HTTP Upgrade requests strictly on /ws
  server.on('upgrade', (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch {
      socket.destroy();
      return;
    }

    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, url);
    });
  });

  wss.on('connection', (ws, _req, url) => {
    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceParam = url.searchParams.get('since');
    const hasSince = sinceParam !== null && sinceParam !== '';
    const parsedSince = hasSince ? Number.parseInt(sinceParam, 10) : null;
    const sinceSeq = Number.isFinite(parsedSince) && parsedSince >= 0 ? parsedSince : null;

    const match = repo.getMatchById(matchId);
    if (!match) {
      safeSend(ws, { type: 'error', message: `Match "${matchId}" not found.` });
      ws.close(1008, 'Match not found');
      return;
    }

    const ctx = {
      ws,
      matchId,
      state: 'replaying',
      lastSentSeq: sinceSeq ?? match.lastSeq,
      buffer: [],
      alive: true,
    };

    const room = getRoom(matchId);
    room.add(ctx);

    // 1. Send connection handshake
    safeSend(ws, {
      type: 'connected',
      matchId,
      latestSeq: match.lastSeq,
      since: sinceSeq,
      viewerCount: room.size,
      pubsubMode: pubsub.getMode(),
    });

    // 2. Replay missed balls in strict ascending order BEFORE live ones
    let replayedCount = 0;
    if (sinceSeq !== null) {
      const missed = repo.getBallsSince(matchId, sinceSeq);
      for (const ball of missed) {
        if (ball.seq > ctx.lastSentSeq) {
          ctx.lastSentSeq = ball.seq;
          replayedCount += 1;
          safeSend(ws, { type: 'ball', ...ball, replayed: true });
        }
      }
    }

    // 3. Drain any live events buffered during replay, deduplicating by seq
    const buffered = ctx.buffer;
    ctx.buffer = [];
    ctx.state = 'live';
    for (const item of buffered) {
      if (item.event.type === 'ball') {
        if (item.event.seq <= ctx.lastSentSeq) continue;
        ctx.lastSentSeq = item.event.seq;
      }
      if (ws.readyState === 1) ws.send(item.serialized);
    }

    // Notify client replay finished if it requested one
    if (sinceSeq !== null) {
      safeSend(ws, { type: 'replay_complete', matchId, replayedCount, lastSeq: ctx.lastSentSeq });
    }

    // Heartbeat & client messages
    ws.on('pong', () => {
      ctx.alive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg?.type === 'ping') {
          safeSend(ws, { type: 'pong', ts: Date.now() });
        }
      } catch {
        // Ignore non-JSON client frames
      }
    });

    ws.on('close', () => {
      room.delete(ctx);
      if (room.size === 0) rooms.delete(matchId);
    });

    ws.on('error', () => {
      room.delete(ctx);
      if (room.size === 0) rooms.delete(matchId);
    });
  });

  // Periodic keep-alive ping
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const ctx of room) {
        if (!ctx.alive) {
          ctx.ws.terminate();
          room.delete(ctx);
          continue;
        }
        ctx.alive = false;
        ctx.ws.ping();
      }
    }
  }, 30000);
  heartbeat.unref?.();

  return {
    publish(matchId, event) {
      pubsub.publish(matchId, event);
    },
    getViewerCount(matchId) {
      return rooms.get(matchId)?.size || 0;
    },
    getTotalConnections() {
      let total = 0;
      for (const room of rooms.values()) total += room.size;
      return total;
    },
    close() {
      clearInterval(heartbeat);
      for (const room of rooms.values()) {
        for (const ctx of room) {
          ctx.ws.close(1001, 'Server shutting down');
        }
      }
      rooms.clear();
      wss.close();
    },
  };
}
