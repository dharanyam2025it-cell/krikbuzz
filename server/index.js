import { loadConfig } from './config.js';
import { createServer } from './app.js';

const config = loadConfig();
const instance = await createServer(config);

instance.server.listen(config.port, config.host, () => {
  console.log(`\n  Krikbuzz Live server listening on http://localhost:${config.port}`);
  console.log(`  WebSocket hub ready at ws://localhost:${config.port}/ws?matchId=demo`);
  console.log(`  Pub/Sub mode: ${instance.pubsub.getMode()} | DB: ${config.dbPath}`);
  console.log(`  Admin account: ${config.adminEmail} (seeded)\n`);

  // Start always-live demo match simulator
  instance.engine.startDemoLoop();
});

async function shutdown(signal) {
  console.log(`\n[${signal}] Shutting down Krikbuzz Live...`);
  await instance.close();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
