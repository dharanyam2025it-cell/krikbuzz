# Krikbuzz Live — Architecture

This document explains the end-to-end architecture, real-time guarantees, data model, AI grounding guardrails, and horizontal scaling strategy for **Krikbuzz Live**.

---

## 1. System Overview

```mermaid
flowchart LR
  subgraph Client["Mobile-First React PWA (src/)"]
    UI["Scoreboard / Ball Feed / Predictions / Chat / Ask AI"]
    WSClient["Reconnecting WS Client (tracks lastSeq + jittered backoff)"]
    SW["Service Worker (sw.js) + Offline Scorecard Snapshot"]
  end

  subgraph Edge["Edge / Load Balancer (Docker Compose)"]
    Nginx["Nginx LB (least_conn + WS Upgrade)"]
  end

  subgraph App["Node.js Backend (server/)"]
    API["Express REST API (auth, matches, predictions, chat, ask, simulate)"]
    Hub["WebSocket Hub (/ws?matchId=<id>&since=<seq>)"]
    Sim["Always-Live Demo Simulator (2.5s tick, infinite cycle)"]
    RL["Sliding-Window Rate Limiter (5 msgs / 10s)"]
    AI["AI Layer (commentary, moderation, askMatch, inningsSummary)"]
    PubSub["Pub/Sub Adapter (in-memory or Redis)"]
  end

  subgraph Data["Persistence & Scaling"]
    DB["SQLite WAL Ledger (node:sqlite)"]
    Redis["Redis Pub/Sub (optional, G1)"]
    LLM["External LLM API (Gemini / Groq / OpenRouter, optional)"]
  end

  UI -->|HTTPS + Bearer JWT| Nginx
  WSClient -->|WSS /ws| Nginx
  Nginx --> API
  Nginx --> Hub
  API --> DB
  API --> RL
  API --> AI
  Sim --> DB
  Sim --> PubSub
  Sim -.async non-blocking.-> AI
  AI -.optional with timeout.-> LLM
  PubSub <--> Redis
  PubSub --> Hub
  Hub --> WSClient
  UI --> SW
```

### Key Design Decisions
- **Single source of truth:** Every cricket stat (runs, wickets, legal-ball overs, CRR, RRR, batting/bowling cards, Fall of Wickets, over summaries) is computed purely from the immutable `balls` ledger in [cricket.js](server/engine/cricket.js).
- **Non-blocking live path:** When a ball is bowled, it is persisted in SQLite and published to WebSocket clients immediately with a grounded instant line. Any external LLM commentary enrichment runs asynchronously afterward and emits `{ type: "commentary", seq, ballId, commentary }`.
- **Zero-dependency out-of-the-box operation:** Works with Node 22.13+/24 built-in `node:sqlite`, in-memory pub/sub, and deterministic grounded AI fallbacks. Enabling `REDIS_URL` or any LLM API key upgrades those subsystems without code changes.

---

## 2. Data Model (`server/db/database.js`)

| Table | Purpose | Key Constraints / Indexes |
| --- | --- | --- |
| `users` | Auth accounts & roles | `email UNIQUE COLLATE NOCASE`, `role CHECK IN ('fan','admin')` |
| `matches` | Match metadata, live state, monotonic counter | `last_seq` incremented atomically per ball; `current_cycle` increments on demo loop reset |
| `balls` | Immutable ball-by-ball ledger | `UNIQUE(match_id, seq)`, index `(match_id, seq)` for fast `since=` replay, index `(match_id, cycle, innings, over_num)` |
| `predictions` | Per-fan over bucket predictions | `UNIQUE(match_id, user_id, cycle, innings, over_num)` prevents double predictions; `bucket CHECK IN ('0-5','6-10','11+')` |
| `chat_messages` | Persisted fan chat history | index `(match_id, created_at DESC)` |
| `innings_summaries` | G2 AI summary + 3 highlights per innings | `UNIQUE(match_id, cycle, innings)` |

---

## 3. Realtime Delivery & Race-Free Reconnect Replay

```mermaid
sequenceDiagram
  participant Client as Reconnecting Fan
  participant Hub as WebSocket Hub
  participant DB as SQLite Ledger
  participant Sim as Ball Simulator

  Note over Client: Network drops after seq = 10
  Sim->>DB: Insert ball #11, #12 (atomic seq)
  Client->>Hub: Connect /ws?matchId=demo&since=10
  Note over Hub: Mark client state = 'replaying'
  Hub-->>Client: { type: "connected", latestSeq: 12, since: 10 }
  Sim->>Hub: Live ball #13 arrives during replay
  Note over Hub: Buffer #13 in ctx.buffer (do NOT send early)
  Hub->>DB: SELECT * FROM balls WHERE match_id='demo' AND seq > 10 ORDER BY seq ASC
  DB-->>Hub: [#11, #12]
  Hub-->>Client: { type: "ball", seq: 11, replayed: true }
  Hub-->>Client: { type: "ball", seq: 12, replayed: true }
  Note over Hub: Drain ctx.buffer, skip seq <= lastSentSeq
  Hub-->>Client: { type: "ball", seq: 13 }
  Note over Hub: Switch client state = 'live'
  Hub-->>Client: { type: "replay_complete", replayedCount: 2, lastSeq: 13 }
```

### Invariants Guaranteed
1. **Strictly increasing `seq`:** `matches.last_seq` increments inside `BEGIN IMMEDIATE` SQLite transactions. Even when the `demo` match finishes and loops to a new match (`current_cycle + 1`), `last_seq` **never resets**.
2. **Zero missed balls & zero duplicates:** Per-client buffering during replay + `seq <= ctx.lastSentSeq` deduplication ensures strict ascending order with no gaps or duplicates.
3. **Sub-second fan-out:** Verified in `tests/load-ws.test.js` with 50 simultaneous WebSocket clients receiving live deliveries + replay within `< 1s` (typically `< 300ms` total including server boot).

---

## 4. Predictions Lifecycle (`server/engine/predictions.js`)

1. **Open window:** Allowed for any upcoming unstarted over (`1..oversPerInnings`) in the current or future innings.
2. **Locking:** Rejected with **HTTP 409** as soon as the first delivery of `(innings, over)` is recorded, or if the innings/match has moved past it.
3. **One per fan per over:** Enforced at the database layer via `UNIQUE(match_id, user_id, cycle, innings, over_num)` (duplicate returns **HTTP 409**).
4. **Scoring:** Triggered automatically when an over completes (6 legal balls, all out, or target chased):
   - Buckets: `0-5`, `6-10`, `11+`
   - **10 pts** exact match, **3 pts** adjacent bucket (`|predictedIdx - actualIdx| === 1`), **0 pts** otherwise.
5. **Broadcast:** Emits `prediction_result` and updated `leaderboard` events over WebSocket.

---

## 5. Grounded AI & Anti-Hallucination Guardrails (`server/ai/`)

| Feature | Grounding Mechanism |
| --- | --- |
| **Ball Commentary** ([commentary.js](server/ai/commentary.js)) | Receives only the single ball's JSON facts. Any number in an LLM reply not present in that JSON is rejected and replaced with the deterministic grounded line. Runs async so it never blocks ball delivery. |
| **Ask the Match** ([askMatch.js](server/ai/askMatch.js)) | Computes exact match facts directly from SQLite. Out-of-scope questions (weather, salaries, odds, historical trivia, future predictions) are refused upfront. Every number in an LLM response is verified verbatim against the facts JSON before returning. |
| **Chat Moderation** ([moderation.js](server/ai/moderation.js)) | Two-layer pipeline: instant local profanity/slur/threat/leetspeak/spam filter + optional LLM classifier. Abusive messages are rejected with **HTTP 422**. Rate limiting (`5 / 10s` → **429**) runs first to protect the moderator from spam floods. |
| **Innings Summary** ([inningsSummary.js](server/ai/inningsSummary.js)) | Generates a concise summary with **exactly 3 highlights** grounded in the completed innings stats (G2). |

---

## 6. Auth & Security (`server/auth/`)

- Passwords hashed with `crypto.scryptSync` + per-user random 16-byte salt, verified with `crypto.timingSafeEqual`.
- Stateless HS256 JWT tokens with expiration; verified on every protected request via `Bearer <token>`.
- Signup strictly assigns `role = 'fan'` and ignores any client-supplied role.
- `POST /api/matches/:id/simulate` enforces `requireAdmin` (`401` unauthenticated, `403` fan, `200` admin).

---

## 7. Scaling to 100,000 Concurrent Fans

### Multi-Instance Redis Mode (Already Wired — G1)
`docker-compose.yml` runs `app1` (simulator on), `app2` (simulator off), `redis`, and `nginx` (`least_conn` with WebSocket upgrade). [pubsub.js](server/realtime/pubsub.js) tags every message with `instanceId` to avoid self-echo while fanning out across all gateway instances.

### What Breaks First at 100,000 Fans & How to Fix It
1. **Single-process WS fan-out & GC pauses:** One Node event loop sending 100k frames serially creates tail latency.
   - *Fix:* Horizontally scale stateless WS gateways (~5k–10k sockets/node) behind L4/L7 LB using Redis Pub/Sub (or NATS/Kafka) and pre-serialized JSON payloads (already done once per broadcast in `hub.js`).
2. **SQLite write lock & replay query load:** SQLite is great for single-node demos, but multi-node shared writes require a networked DB.
   - *Fix:* Migrate to PostgreSQL (primary for writes + read replicas for `balls?since=` queries) and keep the latest ~200 balls in a Redis ring buffer for zero-DB replays.
3. **Reconnect storm ("thundering herd"):** Brief carrier blips cause 100k clients to reconnect simultaneously.
   - *Fix:* Exponential backoff with random jitter on the client (already implemented in [ws.js](src/lib/ws.js)) + edge rate limiting.
4. **In-memory rate limiter state:** Per-instance counters split across nodes.
   - *Fix:* Move the sliding-window counter ([rateLimit.js](server/middleware/rateLimit.js)) to Redis sorted sets / Lua scripts.
5. **LLM cost & rate limits:** Never call an LLM per fan — generate commentary and innings summaries **once per ball/innings**, persist, and fan out the single result.

---

## 8. Bonus PWA & Client Features

- **Offline Scorecard:** [sw.js](public/sw.js) caches app shell and `/api/matches` responses (network-first), while `App.jsx` stores the latest scorecard snapshot in `localStorage` and shows an offline banner when disconnected.
- **Wicket Push Alerts:** Header bell toggle requests Notification API permission and dispatches notifications via Service Worker on every wicket.
- **Voice "Ask the Match":** Uses Web Speech API (`SpeechRecognition`) for voice input and optional `speechSynthesis` for spoken answers.
