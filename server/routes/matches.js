import { Router } from 'express';
import { computeMatchScorecard } from '../engine/cricket.js';

const ALLOWED_OUTCOMES = new Set(['0', '1', '2', '3', '4', '6', 'W', 'dot', 'wicket', 'wide', 'noball', 'legbye', 'bye']);

export function createMatchesRouter({ repo, auth, engine, hub }) {
  const router = Router();

  router.get('/', (_req, res) => {
    const matches = repo.listMatches().map((match) => {
      const cycleBalls = repo.getBallsForCycle(match.id, match.currentCycle);
      const scorecard = computeMatchScorecard(match, cycleBalls);
      return {
        ...match,
        scorecard,
        viewerCount: hub?.getViewerCount?.(match.id) || 0,
      };
    });
    res.json({ matches });
  });

  router.get('/:id', (req, res) => {
    const match = repo.getMatchById(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    const cycleBalls = repo.getBallsForCycle(match.id, match.currentCycle);
    const scorecard = computeMatchScorecard(match, cycleBalls);
    const summaries = repo.getInningsSummaries(match.id, match.currentCycle);
    res.json({
      match: {
        ...match,
        scorecard,
        viewerCount: hub?.getViewerCount?.(match.id) || 0,
      },
      summaries,
    });
  });

  router.get('/:id/balls', (req, res) => {
    const match = repo.getMatchById(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    const rawSince = req.query.since;
    const since =
      rawSince !== undefined && rawSince !== ''
        ? Math.max(0, Number.parseInt(String(rawSince), 10) || 0)
        : 0;

    const balls = repo.getBallsSince(match.id, since);
    res.json({
      matchId: match.id,
      since,
      latestSeq: match.lastSeq,
      balls,
    });
  });

  router.get('/:id/summaries', (req, res) => {
    const match = repo.getMatchById(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    const summaries = repo.getInningsSummaries(match.id, match.currentCycle);
    res.json({ matchId: match.id, cycle: match.currentCycle, summaries });
  });

  // Admin-only manual ball simulator endpoint
  router.post('/:id/simulate', auth.requireAdmin, (req, res) => {
    const match = repo.getMatchById(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    const rawCount = req.body?.count;
    const count =
      rawCount === undefined ? 1 : Math.min(30, Math.max(1, Number.parseInt(rawCount, 10) || 1));

    const outcome = req.body?.outcome ? String(req.body.outcome) : null;
    if (outcome && !ALLOWED_OUTCOMES.has(outcome)) {
      return res.status(400).json({
        error: `Invalid outcome "${outcome}". Allowed: ${[...ALLOWED_OUTCOMES].join(', ')}`,
      });
    }

    const balls = [];
    let lastResult = null;
    for (let i = 0; i < count; i += 1) {
      lastResult = engine.stepMatch(match.id, { forcedOutcome: outcome });
      if (lastResult.ball) balls.push(lastResult.ball);
    }

    const latestMatch = repo.getMatchById(match.id);
    const cycleBalls = repo.getBallsForCycle(match.id, latestMatch.currentCycle);
    const scorecard = computeMatchScorecard(latestMatch, cycleBalls);

    res.json({
      matchId: match.id,
      simulatedCount: balls.length,
      balls,
      ball: balls[balls.length - 1] || null,
      match: latestMatch,
      scorecard,
    });
  });

  return router;
}
