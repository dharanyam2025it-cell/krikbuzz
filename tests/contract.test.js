import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../server/config.js';
import { createServer } from '../server/app.js';

async function startTestServer() {
  const config = loadConfig({
    dbPath: ':memory:',
    autoSimulate: false,
    demoOversPerInnings: 5,
    adminEmail: 'admin@krikbuzz.live',
    adminPassword: 'TestAdminPassword!',
    jwtSecret: 'test-secret-key-123456',
  });
  const srv = await createServer(config);
  await new Promise((resolve) => srv.server.listen(0, '127.0.0.1', resolve));
  const { port } = srv.server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return { srv, baseUrl, config };
}

async function req(baseUrl, path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, headers: res.headers };
}

test('full required API contract works end-to-end', async () => {
  const { srv, baseUrl, config } = await startTestServer();
  try {
    // 1. Health
    const health = await req(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    // 2. Auth signup (client tries to escalate role to admin — must be forced to fan!)
    const signup = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan1@test.com', password: 'Password123', name: 'Fan One', role: 'admin' },
    });
    assert.equal(signup.status, 201);
    assert.ok(signup.data.token);
    assert.equal(signup.data.user.role, 'fan');
    const fanToken = signup.data.token;

    // Duplicate signup blocked
    const dupSignup = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan1@test.com', password: 'Password123', name: 'Fan One' },
    });
    assert.equal(dupSignup.status, 409);

    // Login works
    const fanLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'fan1@test.com', password: 'Password123' },
    });
    assert.equal(fanLogin.status, 200);
    assert.ok(fanLogin.data.token);

    // Admin login
    const adminLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: config.adminEmail, password: config.adminPassword },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    const adminToken = adminLogin.data.token;

    // 3. Matches list includes demo
    const matches = await req(baseUrl, '/api/matches');
    assert.equal(matches.status, 200);
    assert.ok(matches.data.matches.some((m) => m.id === 'demo'));

    // 4. Simulate is ADMIN ONLY (401 unauth, 403 fan, 200 admin)
    assert.equal((await req(baseUrl, '/api/matches/demo/simulate', { method: 'POST' })).status, 401);
    assert.equal(
      (await req(baseUrl, '/api/matches/demo/simulate', { method: 'POST', token: fanToken })).status,
      403
    );

    // 5. Predictions: fan predicts Innings 1, Over 1 = "6-10" BEFORE it starts
    const pred1 = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '6-10' },
    });
    assert.equal(pred1.status, 201);

    // Duplicate prediction rejected (409)
    const predDup = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '0-5' },
    });
    assert.equal(predDup.status, 409);

    // Invalid bucket rejected (400)
    const predBad = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: 1, over: 2, bucket: '99+' },
    });
    assert.equal(predBad.status, 400);

    // Admin bowls 1 ball of Over 1 -> Over 1 now locked for new fans!
    const sim1 = await req(baseUrl, '/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { count: 1, outcome: '4' },
    });
    assert.equal(sim1.status, 200);
    assert.equal(sim1.data.ball.seq, 1);

    const signup2 = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan2@test.com', password: 'Password123', name: 'Fan Two' },
    });
    const fan2Token = signup2.data.token;

    const predLocked = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fan2Token,
      body: { innings: 1, over: 1, bucket: '0-5' },
    });
    assert.equal(predLocked.status, 409);

    // Admin completes Over 1 with 5 more singles (total = 4 + 5 = 9 runs -> bucket '6-10' -> +10 pts!)
    for (let i = 0; i < 5; i += 1) {
      await req(baseUrl, '/api/matches/demo/simulate', {
        method: 'POST',
        token: adminToken,
        body: { count: 1, outcome: '1' },
      });
    }

    // Check leaderboard
    const lb = await req(baseUrl, '/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    assert.equal(lb.data.leaderboard[0].name, 'Fan One');
    assert.equal(lb.data.leaderboard[0].totalPoints, 10);

    // Check balls?since=2 replay
    const ballsSince = await req(baseUrl, '/api/matches/demo/balls?since=2');
    assert.equal(ballsSince.status, 200);
    assert.deepEqual(
      ballsSince.data.balls.map((b) => b.seq),
      [3, 4, 5, 6]
    );

    // 6. Ask the match (grounded + refusal)
    const askGood = await req(baseUrl, '/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'Who is the top scorer?' },
    });
    assert.equal(askGood.status, 200);
    assert.ok(askGood.data.answer.includes('runs'));

    const askOut = await req(baseUrl, '/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'What is the weather tomorrow?' },
    });
    assert.equal(askOut.status, 200);
    assert.equal(askOut.data.refused, true);

    // 7. Fan chat: AI moderation returns 422 on abuse
    const badChat = await req(baseUrl, '/api/matches/demo/chat', {
      method: 'POST',
      token: fanToken,
      body: { text: 'you are a fucking idiot' },
    });
    assert.equal(badChat.status, 422);

    // Fan chat: Rate limit 5 messages / 10s -> 6th returns 429 (use fan2Token for a fresh window;
    // keeping rate-limiting before moderation protects the AI moderator from abuse floods)
    for (let i = 1; i <= 5; i += 1) {
      const okChat = await req(baseUrl, '/api/matches/demo/chat', {
        method: 'POST',
        token: fan2Token,
        body: { text: `Go Mumbai! Cheer #${i}` },
      });
      assert.equal(okChat.status, 201);
    }
    const throttled = await req(baseUrl, '/api/matches/demo/chat', {
      method: 'POST',
      token: fan2Token,
      body: { text: 'Message 6 should be rate limited' },
    });
    assert.equal(throttled.status, 429);
  } finally {
    await srv.close();
  }
});
