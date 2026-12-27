import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { openDatabase } from './db/database.js';
import { createRepository } from './db/repository.js';
import { hashPassword } from './auth/crypto.js';
import { createAuthMiddleware } from './auth/middleware.js';
import { DEMO_TEAMS, SECONDARY_TEAMS } from './engine/rosters.js';
import { createMatchEngine } from './engine/simulator.js';
import { createPubSub } from './realtime/pubsub.js';
import { createWebSocketHub } from './realtime/hub.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createChatRouter } from './routes/chat.js';
import { createAskRouter } from './routes/ask.js';

export function seedInitialData(config, repo, engine) {
  // Seed admin user if missing
  if (!repo.getUserByEmail(config.adminEmail)) {
    repo.createUser({
      email: config.adminEmail,
      name: config.adminName,
      passwordHash: hashPassword(config.adminPassword),
      role: 'admin',
    });
  }

  // Always-live demo match (id = 'demo')
  repo.seedMatch({
    id: 'demo',
    title: 'Mumbai Mavericks vs Chennai Chargers',
    subtitle: 'El Clasico Demo · Always Live T5',
    format: 'T5',
    venue: 'Wankhede Stadium, Mumbai',
    teamA: DEMO_TEAMS.teamA,
    teamB: DEMO_TEAMS.teamB,
    oversPerInnings: config.demoOversPerInnings,
    status: 'live',
    battingFirst: DEMO_TEAMS.teamA.shortName,
  });

  // Secondary match (admin-controlled or manual simulation)
  const secondary = repo.seedMatch({
    id: 'ind-blr-t5',
    title: 'India Blues vs Bengaluru Blazers',
    subtitle: 'Exhibition Clash · T5',
    format: 'T5',
    venue: 'M. Chinnaswamy Stadium, Bengaluru',
    teamA: SECONDARY_TEAMS.teamA,
    teamB: SECONDARY_TEAMS.teamB,
    oversPerInnings: 5,
    status: 'live',
    battingFirst: SECONDARY_TEAMS.teamA.shortName,
  });

  // Pre-seed a few balls in the exhibition match so opening it isn't blank
  if (secondary && secondary.lastSeq === 0) {
    for (let i = 0; i < 4; i += 1) {
      engine.stepMatch('ind-blr-t5', { silent: true });
    }
  }
}

export async function createServer(config) {
  const db = openDatabase(config.dbPath);
  const repo = createRepository(db);
  const pubsub = createPubSub({ redisUrl: config.redisUrl });
  await pubsub.init();

  const app = express();
  const server = http.createServer(app);
  const hub = createWebSocketHub({ server, repo, pubsub });
  const engine = createMatchEngine({ config, repo, hub });
  const auth = createAuthMiddleware(config, repo);

  seedInitialData(config, repo, engine);

  // Basic security headers & middleware
  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '256kb' }));

  // API routes
  app.use('/api', createHealthRouter({ hub, pubsub }));
  app.use('/api/auth', createAuthRouter({ config, repo, auth }));
  app.use('/api/matches', createMatchesRouter({ repo, auth, engine, hub }));
  app.use('/api/matches', createPredictionsRouter({ repo, auth }));
  app.use('/api/matches', createChatRouter({ config, repo, auth, hub }));
  app.use('/api/matches', createAskRouter({ config, repo }));

  // Unknown API routes -> 404 JSON
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve built Vite SPA if dist/ exists
  const distDir = path.join(config.rootDir, 'dist');
  if (fs.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Error handler
  app.use((err, _req, res, _next) => {
    console.error('[server-error]', err);
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    return res.status(500).json({ error: 'Internal server error.' });
  });

  async function close() {
    engine.stopAll();
    hub.close();
    await pubsub.close();
    await new Promise((resolve) => {
      if (server.listening) server.close(() => resolve());
      else resolve();
    });
    db.close();
  }

  return { app, server, db, repo, hub, pubsub, engine, close };
}
