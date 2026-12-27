import { Router } from 'express';

export function createHealthRouter({ hub, pubsub }) {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptimeSec: Math.round(process.uptime()),
      wsConnections: hub?.getTotalConnections?.() || 0,
      pubsubMode: pubsub?.getMode?.() || 'memory',
    });
  });

  return router;
}
