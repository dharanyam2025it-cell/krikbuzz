import { Router } from 'express';
import { answerMatchQuestion } from '../ai/askMatch.js';

export function createAskRouter({ config, repo }) {
  const router = Router();

  router.post('/:id/ask', async (req, res, next) => {
    try {
      const match = repo.getMatchById(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found.' });

      const question = String(req.body?.question || '').trim();
      if (!question) {
        return res.status(400).json({ error: 'Please enter a question about the match.' });
      }
      if (question.length > 300) {
        return res.status(400).json({ error: 'Question must be 300 characters or fewer.' });
      }

      const balls = repo.getBallsForCycle(match.id, match.currentCycle);
      const leaderboard = repo.getLeaderboard(match.id);
      const result = await answerMatchQuestion({
        config,
        question,
        match,
        balls,
        leaderboard,
      });

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
