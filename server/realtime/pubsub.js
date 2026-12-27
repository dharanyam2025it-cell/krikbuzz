import crypto from 'node:crypto';
import Redis from 'ioredis';

/**
 * Pub/Sub adapter for WebSocket horizontal scaling (G1).
 * - Default: pure in-memory local fan-out (zero external dependencies)
 * - When REDIS_URL is configured: publishes & subscribes over Redis pub/sub
 *   so 2+ server instances fan out every ball, chat, commentary, and leaderboard update.
 */
export function createPubSub({ redisUrl = '' } = {}) {
  const instanceId = crypto.randomUUID();
  const listeners = new Set();
  let mode = 'memory';
  let pub = null;
  let sub = null;
  const CHANNEL_PREFIX = 'krikbuzz:match:';

  function dispatchLocal(matchId, event) {
    for (const fn of listeners) {
      try {
        fn(matchId, event);
      } catch (err) {
        console.error('[pubsub] listener error:', err.message);
      }
    }
  }

  async function init() {
    if (!redisUrl) return { mode: 'memory', instanceId };

    try {
      pub = new Redis(redisUrl, { maxRetriesPerRequest: 3, lazyConnect: true });
      sub = new Redis(redisUrl, { maxRetriesPerRequest: 3, lazyConnect: true });

      pub.on('error', (err) => console.error('[redis-pub]', err.message));
      sub.on('error', (err) => console.error('[redis-sub]', err.message));

      await Promise.all([pub.connect(), sub.connect()]);
      await sub.psubscribe(`${CHANNEL_PREFIX}*`);

      sub.on('pmessage', (_pattern, channel, raw) => {
        try {
          const envelope = JSON.parse(raw);
          // Skip own messages (already delivered locally with zero extra hop)
          if (envelope.instanceId === instanceId) return;
          const matchId = channel.slice(CHANNEL_PREFIX.length);
          dispatchLocal(matchId, envelope.event);
        } catch (err) {
          console.error('[redis-sub] parse error:', err.message);
        }
      });

      mode = 'redis';
      console.log(`[pubsub] Redis pub/sub enabled (instance=${instanceId.slice(0, 8)})`);
    } catch (err) {
      console.warn(`[pubsub] Redis unavailable (${err.message}); falling back to in-memory fan-out.`);
      mode = 'memory';
      if (pub) pub.disconnect();
      if (sub) sub.disconnect();
      pub = null;
      sub = null;
    }

    return { mode, instanceId };
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function publish(matchId, event) {
    // 1. Immediate local fan-out (<1ms)
    dispatchLocal(matchId, event);

    // 2. Cross-instance fan-out over Redis when connected
    if (mode === 'redis' && pub) {
      const payload = JSON.stringify({ instanceId, event });
      pub.publish(`${CHANNEL_PREFIX}${matchId}`, payload).catch((err) => {
        console.error('[redis-pub] publish error:', err.message);
      });
    }
  }

  async function close() {
    listeners.clear();
    if (pub) {
      await pub.quit().catch(() => pub.disconnect());
      pub = null;
    }
    if (sub) {
      await sub.quit().catch(() => sub.disconnect());
      sub = null;
    }
  }

  return {
    init,
    subscribe,
    publish,
    close,
    getMode: () => mode,
    getInstanceId: () => instanceId,
  };
}
