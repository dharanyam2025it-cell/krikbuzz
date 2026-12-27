import { Router } from 'express';
import { checkPredictionLock, isValidBucket } from '../engine/predictions.js';

export function createPredictionsRouter({ repo, auth }) {
  const router = Router();

  router.post('/:id/predictions', auth.requireAuth, (req, res) => {
    const match = repo.getMatchById(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    const innings = Number.parseInt(req.body?.innings, 10);
    const over = Number.parseInt(req.body?.over, 10);
    const bucket = String(req.body?.bucket || '').trim();

    if (!isValidBucket(bucket)) {
      return res.status(400).json({
        error: 'bucket must be one of "0-5", "6-10", or "11+".',
      });
    }

    const overHasStarted = repo.hasOverStarted(match.id, match.currentCycle, innings, over);
    const lockCheck = checkPredictionLock({ match, overHasStarted, innings, over });
    if (!lockCheck.allowed) {
      return res.status(lockCheck.status).json({ error: lockCheck.reason });
    }

    try {
      const prediction = repo.createPrediction({
        matchId: match.id,
        userId: req.user.id,
        cycle: match.currentCycle,
        innings,
        over,
        bucket,
      });
      return res.status(201).json({ prediction });
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint')) {
        return res.status(409).json({
          error: `You already submitted a prediction for Innings ${innings}, Over ${over}.`,
        });
      }
      throw err;
    }
  });

  router.get('/:id/predictions/me', auth.requireAuth, (req, res) => {
    const match = repo.getMatchById(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    const predictions = repo.getUserPredictions(match.id, req.user.id, match.currentCycle);
    res.json({ matchId: match.id, cycle: match.currentCycle, predictions });
  });

  router.get('/:id/leaderboard', (req, res) => {
    const match = repo.getMatchById(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    const leaderboard = repo.getLeaderboard(match.id);
    res.json({ matchId: match.id, leaderboard });
  });

  return router;
}
