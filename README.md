# Krikbuzz Live

A real-time, mobile-first cricket match centre with sub-second WebSocket updates, race-free reconnect replay, over predictions & live leaderboard, AI-moderated fan chat, grounded "Ask the match" Q&A, non-blocking AI commentary, and multi-instance Redis pub/sub scaling.

## Quick Start

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3000`. The always-live `demo` match starts immediately (1 ball every 2.5 seconds, looping forever with monotonically increasing `seq`).

For hot-reload development:
```bash
# Terminal 1 (API + WebSocket hub + simulator)
npm run dev:server

# Terminal 2 (Vite React dev server with proxy to :3000)
npm run dev
```

Default seeded admin account (override with `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env`):
- **Email:** `admin@krikbuzz.live`
- **Password:** `Admin@12345`

## Optional Environment Variables

Copy `.env.example` to `.env`:
- **LLM Provider (`GEMINI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY`)**: When provided, Krikbuzz Live automatically enriches ball commentary, innings summaries, moderation, and "Ask the match" answers. Without any key, a deterministic, strictly grounded engine runs seamlessly with zero external calls.
- **Redis Scaling (`REDIS_URL`)**: When set, the WebSocket hub switches from in-memory fan-out to Redis pub/sub across instances (`docker compose up --build`).

## Required API & WebSocket Contract

| Method / Path | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | `{ "status": "ok", ... }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` (always creates role `fan`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET /api/matches` | Public | List of matches with live scorecards (`demo` always live) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` strictly after `seq`, ordered ascending |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Streams `{ type: "ball", seq, ... }`, replays missed balls first |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` where bucket is `0-5`, `6-10`, or `11+` |
| `GET /api/matches/:id/leaderboard` | Public | Live ranked prediction leaderboard (10 exact / 3 adjacent / 0) |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` — rate limited (5 / 10s → 429), AI moderated (abuse → 422) |
| `POST /api/matches/:id/ask` | Public | `{ question }` → `{ answer, grounded, refused, engine }` |
| `POST /api/matches/:id/simulate` | Admin | Manually bowls ball(s) (optional `{ count, outcome }`) |

## Bonus & Good-to-Have Features

- **G1 Redis Pub/Sub Scaling**: `server/realtime/pubsub.js` + `docker-compose.yml` + `nginx.conf` (2 app instances + Redis + Nginx WebSocket LB).
- **G2 AI Innings Summaries**: Automatically generates an innings summary with exactly 3 grounded highlights when each innings finishes.
- **Bonus — PWA & Offline Scorecard**: `public/manifest.webmanifest` + `public/sw.js` + cached scorecard snapshot in `localStorage` with offline status banner.
- **Bonus — Wicket Push Notifications**: Notification API + Service Worker alerts with a toggle in the header.
- **Bonus — Voice "Ask the match"**: Web Speech API microphone input + optional text-to-speech reply readout.

## Running Tests

```bash
npm test              # Runs unit, API contract, and 50-client WS load + replay tests
npm run test:unit     # Cricket rules, predictions, AI guardrails
npm run test:contract # End-to-end API contract, RBAC, 409/422/429
npm run test:load     # 50 simultaneous WS clients (<1s fan-out) + reconnect replay
```

## Architecture & Walkthrough Notes

### 1. How a reconnecting fan gets missed balls without missing or duplicating one
1. Every ball is inserted inside an SQLite `BEGIN IMMEDIATE` transaction that atomically increments `matches.last_seq`.
2. The client tracks `lastSeq` locally and reconnects to `/ws?matchId=demo&since=<lastSeq>`.
3. On connect, the hub puts the client socket into `state = 'replaying'`. Any live deliveries that arrive during replay are pushed into a per-client `buffer` rather than emitted early.
4. The hub queries `SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC` and sends every missed ball in strict ascending order, advancing `ctx.lastSentSeq`.
5. The hub drains `ctx.buffer`, skipping any event with `seq <= ctx.lastSentSeq`, then flips `state = 'live'`.
6. **Infinite demo loop:** When the demo match ends and resets to a new match, `current_cycle` increments while `last_seq` **keeps increasing monotonically**, so replay invariants never break.

### 2. How we stop the AI from inventing stats
1. **Ball-only commentary (M6a):** Live ball delivery is emitted immediately and never waits on an LLM call. Async commentary receives only the single ball's JSON facts, and any numeric output not present in that JSON is rejected back to the deterministic grounded line.
2. **Grounded Q&A (M6b):** `server/ai/askMatch.js` computes exact facts directly from the SQLite ball ledger, blocks out-of-scope questions (weather, salaries, future predictions, historical trivia) with an explicit refusal policy, and validates **every number** in an LLM response against the JSON facts snapshot before returning it.

### 3. What breaks first at 100,000 fans (and how to scale it)
1. **Single-process SQLite writes & event-loop fan-out:** Sending 100k `ws.send()` frames serially on one Node thread causes head-of-line latency and GC spikes. **Fix:** Run stateless WS gateway nodes behind a Layer-4/7 load balancer using Redis Pub/Sub (already wired in `server/realtime/pubsub.js`) or Kafka/NATS, shard rooms across gateways (each holding ~5k–10k sockets), and move primary storage to PostgreSQL (with read replicas for `since=` replay queries) + Redis cache for hot scorecards/recent balls.
2. **Reconnect storm ("thundering herd"):** After a brief network blip, 100k fans reconnecting at once hammer `/balls?since=` and DB. **Fix:** Jittered exponential backoff on client (implemented in `src/lib/ws.js`), Redis circular buffer of the last ~200 balls for zero-DB replay, and CDN caching for static match metadata.
3. **In-memory chat rate limiter:** Per-instance memory resets across nodes. **Fix:** Move the sliding-window counter (`server/middleware/rateLimit.js`) to Redis Lua/sorted-set commands.
4. **LLM rate limits / latency:** Never invoke LLMs per fan! Generate commentary & innings summaries **once per ball/innings**, cache them, and fan out the single result.
