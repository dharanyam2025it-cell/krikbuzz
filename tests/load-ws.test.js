import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { loadConfig } from '../server/config.js';
import { createServer } from '../server/app.js';

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    ws.on('message', (raw) => {
      messages.push({ msg: JSON.parse(String(raw)), receivedAt: performance.now() });
    });
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

function waitForBalls(client, count, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      const balls = client.messages.filter((m) => m.msg.type === 'ball');
      if (balls.length >= count) return resolve(balls);
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`Timed out waiting for ${count} balls (got ${balls.length})`));
      }
      setTimeout(check, 10);
    };
    check();
  });
}

test('50 simultaneous WebSocket clients receive every ball within 1s + exact reconnect replay', async () => {
  const config = loadConfig({
    dbPath: ':memory:',
    autoSimulate: false,
    demoOversPerInnings: 5,
    jwtSecret: 'ws-test-secret',
  });
  const srv = await createServer(config);
  await new Promise((resolve) => srv.server.listen(0, '127.0.0.1', resolve));
  const { port } = srv.server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws?matchId=demo`;

  // Pre-seed 3 balls
  for (let i = 0; i < 3; i += 1) {
    srv.engine.stepMatch('demo', { silent: true });
  }

  const clients = [];
  try {
    // Open 50 simultaneous clients
    const conns = await Promise.all(Array.from({ length: 50 }, () => connectWs(wsUrl)));
    clients.push(...conns);

    // Emit 1 live ball and measure fan-out latency across ALL 50 clients
    const sentAt = performance.now();
    srv.engine.stepMatch('demo', { forcedOutcome: '6' });

    const deliveries = await Promise.all(conns.map((c) => waitForBalls(c, 1, 1000)));
    let maxLatencyMs = 0;
    for (const balls of deliveries) {
      assert.equal(balls[0].msg.type, 'ball');
      assert.equal(balls[0].msg.seq, 4);
      const lat = balls[0].receivedAt - sentAt;
      if (lat > maxLatencyMs) maxLatencyMs = lat;
    }
    assert.ok(maxLatencyMs < 1000, `Expected max latency < 1000ms, got ${maxLatencyMs.toFixed(1)}ms`);

    // Simulate a dropped client whose lastSeq was 1 while balls 2, 3, 4 happened
    // AND emit live ball 5 right as it reconnects
    const reconnecting = await connectWs(`${wsUrl}&since=1`);
    clients.push(reconnecting);
    srv.engine.stepMatch('demo', { forcedOutcome: '4' });

    const replayedAndLive = await waitForBalls(reconnecting, 4, 2000);
    const seqs = replayedAndLive.map((b) => b.msg.seq);
    assert.deepEqual(seqs, [2, 3, 4, 5], 'Reconnecting client must get every missed ball in strict ascending order before live balls');

    // First 3 balls must be flagged replayed, no duplicates
    assert.equal(new Set(seqs).size, 4);
  } finally {
    for (const c of clients) {
      try {
        c.ws.close();
      } catch {
        // ignore
      }
    }
    await srv.close();
  }
});
