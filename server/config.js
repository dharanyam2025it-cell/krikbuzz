import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function parseBool(val, defaultVal = false) {
  if (val === undefined || val === null || val === '') return defaultVal;
  return ['1', 'true', 'yes', 'on'].includes(String(val).toLowerCase());
}

function parseIntOr(val, defaultVal) {
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) && n >= 0 ? n : defaultVal;
}

export function loadConfig(overrides = {}) {
  const rawDbPath = overrides.dbPath ?? process.env.DB_PATH ?? './data/krikbuzz.db';
  const dbPath =
    rawDbPath === ':memory:'
      ? ':memory:'
      : path.isAbsolute(rawDbPath)
        ? rawDbPath
        : path.resolve(ROOT_DIR, rawDbPath);

  return {
    rootDir: ROOT_DIR,
    port: parseIntOr(overrides.port ?? process.env.PORT, 3000),
    host: overrides.host ?? process.env.HOST ?? '0.0.0.0',
    nodeEnv: overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development',
    dbPath,

    jwtSecret:
      overrides.jwtSecret ??
      process.env.JWT_SECRET ??
      'krikbuzz-live-dev-secret-change-in-production',
    jwtExpiresHours: parseIntOr(overrides.jwtExpiresHours ?? process.env.JWT_EXPIRES_HOURS, 72),

    adminEmail: (overrides.adminEmail ?? process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live').toLowerCase(),
    adminPassword: overrides.adminPassword ?? process.env.ADMIN_PASSWORD ?? 'Admin@12345',
    adminName: overrides.adminName ?? process.env.ADMIN_NAME ?? 'Match Admin',

    simIntervalMs: parseIntOr(overrides.simIntervalMs ?? process.env.SIM_INTERVAL_MS, 2500),
    demoOversPerInnings: parseIntOr(
      overrides.demoOversPerInnings ?? process.env.DEMO_OVERS_PER_INNINGS,
      5
    ),
    demoSeedBalls: parseIntOr(overrides.demoSeedBalls ?? process.env.DEMO_SEED_BALLS, 6),
    autoSimulate:
      overrides.autoSimulate !== undefined
        ? Boolean(overrides.autoSimulate)
        : parseBool(process.env.AUTO_SIMULATE, true),

    redisUrl: overrides.redisUrl ?? process.env.REDIS_URL ?? '',

    llmProvider: (overrides.llmProvider ?? process.env.LLM_PROVIDER ?? 'auto').toLowerCase(),
    llmTimeoutMs: parseIntOr(overrides.llmTimeoutMs ?? process.env.LLM_TIMEOUT_MS, 4000),
    geminiApiKey: overrides.geminiApiKey ?? process.env.GEMINI_API_KEY ?? '',
    geminiModel: overrides.geminiModel ?? process.env.GEMINI_MODEL ?? 'gemini-2.0-flash',
    groqApiKey: overrides.groqApiKey ?? process.env.GROQ_API_KEY ?? '',
    groqModel: overrides.groqModel ?? process.env.GROQ_MODEL ?? 'llama-3.1-8b-instant',
    openrouterApiKey: overrides.openrouterApiKey ?? process.env.OPENROUTER_API_KEY ?? '',
    openrouterModel:
      overrides.openrouterModel ??
      process.env.OPENROUTER_MODEL ??
      'meta-llama/llama-3.1-8b-instruct:free',

    chatRateLimitCount: parseIntOr(overrides.chatRateLimitCount, 5),
    chatRateLimitWindowMs: parseIntOr(overrides.chatRateLimitWindowMs, 10000),
    inningsBreakMs: parseIntOr(overrides.inningsBreakMs ?? process.env.INNINGS_BREAK_MS, 6000),
    matchResetMs: parseIntOr(overrides.matchResetMs ?? process.env.MATCH_RESET_MS, 8000),
  };
}
