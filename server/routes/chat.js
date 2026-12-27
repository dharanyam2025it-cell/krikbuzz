import { Router } from 'express';
import { moderateMessage } from '../ai/moderation.js';
import { createSlidingWindowRateLimiter } from '../middleware/rateLimit.js';

export function createChatRouter({ config, repo, auth, hub }) {
  const router = Router();
  const limiter = createSlidingWindowRateLimiter({
    maxRequests: config.chatRateLimitCount,
    windowMs: config.chatRateLimitWindowMs,
  });

  router.get('/:id/chat', (req, res) => {
    const match = repo.getMatchById(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    const messages = repo.getChatHistory(match.id, req.query.limit || 50);
    res.json({ matchId: match.id, messages });
  });

  router.post('/:id/chat', auth.requireAuth, async (req, res, next) => {
    try {
      const match = repo.getMatchById(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found.' });

      const text = String(req.body?.text || '').trim();
      if (!text) {
        return res.status(400).json({ error: 'Message text cannot be empty.' });
      }
      if (text.length > 300) {
        return res.status(400).json({ error: 'Message must be 300 characters or fewer.' });
      }

      // Rate limit: 5 messages per 10 seconds per user
      const limitKey = `${req.user.id}:${match.id}`;
      const rate = limiter.check(limitKey);
      if (!rate.allowed) {
        res.set('Retry-After', String(rate.retryAfterSec));
        return res.status(429).json({
          error: `Slow down! Limit is ${config.chatRateLimitCount} messages per ${Math.round(
            config.chatRateLimitWindowMs / 1000
          )} seconds.`,
          retryAfterSec: rate.retryAfterSec,
        });
      }

      // AI Moderation — blocks abuse with HTTP 422
      const mod = await moderateMessage(config, text);
      if (!mod.allowed) {
        return res.status(422).json({
          error: mod.reason || 'Message blocked by AI moderation.',
          moderated: true,
          engine: mod.engine,
        });
      }

      const message = repo.saveChatMessage({
        matchId: match.id,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        text,
      });

      hub.publish(match.id, {
        type: 'chat',
        matchId: match.id,
        message,
      });

      return res.status(201).json({ message });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
