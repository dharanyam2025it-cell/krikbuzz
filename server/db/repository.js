import crypto from 'node:crypto';

function toPlain(row) {
  return row ? { ...row } : null;
}

function toPlainList(rows) {
  return rows.map((r) => ({ ...r }));
}

export function createRepository(db) {
  const stmts = {
    // Users
    insertUser: db.prepare(`
      INSERT INTO users (id, email, name, password_hash, role)
      VALUES (?, ?, ?, ?, ?)
    `),
    getUserByEmail: db.prepare(`SELECT * FROM users WHERE email = ? COLLATE NOCASE`),
    getUserById: db.prepare(`SELECT id, email, name, role, created_at FROM users WHERE id = ?`),

    // Matches
    insertMatch: db.prepare(`
      INSERT OR IGNORE INTO matches (
        id, title, subtitle, format, venue, team_a_json, team_b_json,
        overs_per_innings, status, batting_first, current_innings, current_cycle, last_seq
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 0)
    `),
    getAllMatches: db.prepare(`SELECT * FROM matches ORDER BY CASE id WHEN 'demo' THEN 0 ELSE 1 END, created_at ASC`),
    getMatchById: db.prepare(`SELECT * FROM matches WHERE id = ?`),
    updateMatchState: db.prepare(`
      UPDATE matches
      SET status = ?, current_innings = ?, current_cycle = ?, target = ?, winner = ?, result_text = ?, updated_at = datetime('now')
      WHERE id = ?
    `),
    updateMatchSeq: db.prepare(`
      UPDATE matches SET last_seq = ?, updated_at = datetime('now') WHERE id = ?
    `),

    // Balls
    insertBall: db.prepare(`
      INSERT INTO balls (
        id, match_id, seq, cycle, innings, over_num, ball_in_over, is_legal,
        batting_team, bowling_team, batter, non_striker, bowler,
        runs_bat, extras, extras_type, total_runs,
        is_wicket, wicket_type, dismissed_batter,
        commentary, commentary_engine,
        score_runs, score_wickets, score_legal_balls, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
    getBallsSince: db.prepare(`
      SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC
    `),
    getBallsForCycle: db.prepare(`
      SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq ASC
    `),
    getBallsForOver: db.prepare(`
      SELECT * FROM balls
      WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ?
      ORDER BY seq ASC
    `),
    countBallsInOver: db.prepare(`
      SELECT COUNT(*) AS cnt FROM balls
      WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ?
    `),
    getLastBallForCycle: db.prepare(`
      SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq DESC LIMIT 1
    `),
    updateBallCommentary: db.prepare(`
      UPDATE balls SET commentary = ?, commentary_engine = ? WHERE id = ?
    `),

    // Predictions
    insertPrediction: db.prepare(`
      INSERT INTO predictions (id, match_id, user_id, cycle, innings, over_num, bucket)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `),
    getUserPredictions: db.prepare(`
      SELECT * FROM predictions
      WHERE match_id = ? AND user_id = ? AND cycle = ?
      ORDER BY innings DESC, over_num DESC
    `),
    getPendingPredictionsForOver: db.prepare(`
      SELECT * FROM predictions
      WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ? AND status = 'pending'
    `),
    scorePrediction: db.prepare(`
      UPDATE predictions
      SET actual_runs = ?, actual_bucket = ?, points = ?, status = 'scored', scored_at = datetime('now')
      WHERE id = ?
    `),
    getLeaderboard: db.prepare(`
      SELECT
        u.id AS userId,
        u.name AS name,
        COALESCE(SUM(CASE WHEN p.status = 'scored' THEN p.points ELSE 0 END), 0) AS totalPoints,
        COALESCE(SUM(CASE WHEN p.status = 'scored' AND p.points = 10 THEN 1 ELSE 0 END), 0) AS exactHits,
        COALESCE(SUM(CASE WHEN p.status = 'scored' AND p.points = 3 THEN 1 ELSE 0 END), 0) AS closeHits,
        COUNT(CASE WHEN p.status = 'scored' THEN 1 END) AS scoredCount,
        COUNT(p.id) AS predictionsCount
      FROM predictions p
      JOIN users u ON u.id = p.user_id
      WHERE p.match_id = ?
      GROUP BY u.id, u.name
      ORDER BY totalPoints DESC, exactHits DESC, closeHits DESC, predictionsCount DESC, u.name ASC
      LIMIT 100
    `),

    // Chat
    insertChatMessage: db.prepare(`
      INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `),
    getChatHistory: db.prepare(`
      SELECT id, match_id, user_id, user_name, user_role, text, created_at
      FROM chat_messages
      WHERE match_id = ?
      ORDER BY created_at DESC, rowid DESC
      LIMIT ?
    `),

    // Innings summaries (G2)
    upsertInningsSummary: db.prepare(`
      INSERT INTO innings_summaries (
        id, match_id, cycle, innings, batting_team, runs, wickets, overs, summary, highlights_json, engine
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(match_id, cycle, innings) DO UPDATE SET
        summary = excluded.summary,
        highlights_json = excluded.highlights_json,
        engine = excluded.engine
    `),
    getInningsSummaries: db.prepare(`
      SELECT * FROM innings_summaries
      WHERE match_id = ? AND cycle = ?
      ORDER BY innings ASC
    `),
  };

  function hydrateMatch(row) {
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      subtitle: row.subtitle,
      format: row.format,
      venue: row.venue,
      teamA: JSON.parse(row.team_a_json),
      teamB: JSON.parse(row.team_b_json),
      oversPerInnings: row.overs_per_innings,
      status: row.status,
      battingFirst: row.batting_first,
      currentInnings: row.current_innings,
      currentCycle: row.current_cycle,
      lastSeq: row.last_seq,
      target: row.target,
      winner: row.winner,
      resultText: row.result_text,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function hydrateBall(row) {
    if (!row) return null;
    const overDisplay = `${row.over_num - 1}.${row.ball_in_over}`;
    return {
      id: row.id,
      matchId: row.match_id,
      seq: row.seq,
      cycle: row.cycle,
      innings: row.innings,
      over: row.over_num,
      ballInOver: row.ball_in_over,
      overDisplay,
      isLegal: Boolean(row.is_legal),
      battingTeam: row.batting_team,
      bowlingTeam: row.bowling_team,
      batter: row.batter,
      nonStriker: row.non_striker,
      bowler: row.bowler,
      runsBat: row.runs_bat,
      extras: row.extras,
      extrasType: row.extras_type,
      totalRuns: row.total_runs,
      isWicket: Boolean(row.is_wicket),
      wicketType: row.wicket_type,
      dismissedBatter: row.dismissed_batter,
      commentary: row.commentary,
      commentaryEngine: row.commentary_engine,
      score: {
        runs: row.score_runs,
        wickets: row.score_wickets,
        legalBalls: row.score_legal_balls,
      },
      timestamp: row.created_at,
    };
  }

  function hydratePrediction(row) {
    if (!row) return null;
    return {
      id: row.id,
      matchId: row.match_id,
      userId: row.user_id,
      cycle: row.cycle,
      innings: row.innings,
      over: row.over_num,
      bucket: row.bucket,
      actualRuns: row.actual_runs,
      actualBucket: row.actual_bucket,
      points: row.points,
      status: row.status,
      createdAt: row.created_at,
      scoredAt: row.scored_at,
    };
  }

  function hydrateSummary(row) {
    if (!row) return null;
    return {
      id: row.id,
      matchId: row.match_id,
      cycle: row.cycle,
      innings: row.innings,
      battingTeam: row.batting_team,
      runs: row.runs,
      wickets: row.wickets,
      overs: row.overs,
      summary: row.summary,
      highlights: JSON.parse(row.highlights_json),
      engine: row.engine,
      createdAt: row.created_at,
    };
  }

  function withTransaction(fn) {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      db.exec('COMMIT;');
      return result;
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  return {
    db,
    withTransaction,

    // Users
    createUser({ email, name, passwordHash, role = 'fan' }) {
      const id = crypto.randomUUID();
      stmts.insertUser.run(id, email.toLowerCase().trim(), name.trim(), passwordHash, role);
      return toPlain(stmts.getUserById.get(id));
    },
    getUserByEmail(email) {
      return toPlain(stmts.getUserByEmail.get(String(email || '').toLowerCase().trim()));
    },
    getUserById(id) {
      return toPlain(stmts.getUserById.get(id));
    },

    // Matches
    seedMatch(m) {
      stmts.insertMatch.run(
        m.id,
        m.title,
        m.subtitle || '',
        m.format || 'T5',
        m.venue || '',
        JSON.stringify(m.teamA),
        JSON.stringify(m.teamB),
        m.oversPerInnings || 5,
        m.status || 'live',
        m.battingFirst || m.teamA.shortName
      );
      return this.getMatchById(m.id);
    },
    listMatches() {
      return toPlainList(stmts.getAllMatches.all()).map(hydrateMatch);
    },
    getMatchById(id) {
      return hydrateMatch(toPlain(stmts.getMatchById.get(id)));
    },
    updateMatchState(id, { status, currentInnings, currentCycle, target = null, winner = null, resultText = null }) {
      stmts.updateMatchState.run(status, currentInnings, currentCycle, target, winner, resultText, id);
      return this.getMatchById(id);
    },

    // Balls (atomic seq increment inside transaction)
    recordBall(matchId, ballData) {
      return withTransaction(() => {
        const matchRow = toPlain(stmts.getMatchById.get(matchId));
        if (!matchRow) throw new Error(`Match ${matchId} not found`);

        const nextSeq = matchRow.last_seq + 1;
        const id = crypto.randomUUID();
        const timestamp = ballData.timestamp || new Date().toISOString();

        stmts.insertBall.run(
          id,
          matchId,
          nextSeq,
          ballData.cycle,
          ballData.innings,
          ballData.over,
          ballData.ballInOver,
          ballData.isLegal ? 1 : 0,
          ballData.battingTeam,
          ballData.bowlingTeam,
          ballData.batter,
          ballData.nonStriker,
          ballData.bowler,
          ballData.runsBat || 0,
          ballData.extras || 0,
          ballData.extrasType || null,
          ballData.totalRuns || 0,
          ballData.isWicket ? 1 : 0,
          ballData.wicketType || null,
          ballData.dismissedBatter || null,
          ballData.commentary || '',
          ballData.commentaryEngine || 'instant',
          ballData.scoreRuns || 0,
          ballData.scoreWickets || 0,
          ballData.scoreLegalBalls || 0,
          timestamp
        );
        stmts.updateMatchSeq.run(nextSeq, matchId);

        return hydrateBall({
          id,
          match_id: matchId,
          seq: nextSeq,
          cycle: ballData.cycle,
          innings: ballData.innings,
          over_num: ballData.over,
          ball_in_over: ballData.ballInOver,
          is_legal: ballData.isLegal ? 1 : 0,
          batting_team: ballData.battingTeam,
          bowling_team: ballData.bowlingTeam,
          batter: ballData.batter,
          non_striker: ballData.nonStriker,
          bowler: ballData.bowler,
          runs_bat: ballData.runsBat || 0,
          extras: ballData.extras || 0,
          extras_type: ballData.extrasType || null,
          total_runs: ballData.totalRuns || 0,
          is_wicket: ballData.isWicket ? 1 : 0,
          wicket_type: ballData.wicketType || null,
          dismissed_batter: ballData.dismissedBatter || null,
          commentary: ballData.commentary || '',
          commentary_engine: ballData.commentaryEngine || 'instant',
          score_runs: ballData.scoreRuns || 0,
          score_wickets: ballData.scoreWickets || 0,
          score_legal_balls: ballData.scoreLegalBalls || 0,
          created_at: timestamp,
        });
      });
    },
    getBallsSince(matchId, sinceSeq = 0) {
      const seq = Number.isFinite(Number(sinceSeq)) ? Math.max(0, Math.floor(Number(sinceSeq))) : 0;
      return toPlainList(stmts.getBallsSince.all(matchId, seq)).map(hydrateBall);
    },
    getBallsForCycle(matchId, cycle) {
      return toPlainList(stmts.getBallsForCycle.all(matchId, cycle)).map(hydrateBall);
    },
    getBallsForOver(matchId, cycle, innings, overNum) {
      return toPlainList(stmts.getBallsForOver.all(matchId, cycle, innings, overNum)).map(hydrateBall);
    },
    hasOverStarted(matchId, cycle, innings, overNum) {
      const row = stmts.countBallsInOver.get(matchId, cycle, innings, overNum);
      return Number(row?.cnt || 0) > 0;
    },
    getLastBallForCycle(matchId, cycle) {
      return hydrateBall(toPlain(stmts.getLastBallForCycle.get(matchId, cycle)));
    },
    updateBallCommentary(ballId, commentary, engine) {
      stmts.updateBallCommentary.run(commentary, engine, ballId);
    },

    // Predictions
    createPrediction({ matchId, userId, cycle, innings, over, bucket }) {
      const id = crypto.randomUUID();
      stmts.insertPrediction.run(id, matchId, userId, cycle, innings, over, bucket);
      return {
        id,
        matchId,
        userId,
        cycle,
        innings,
        over,
        bucket,
        actualRuns: null,
        actualBucket: null,
        points: null,
        status: 'pending',
        createdAt: new Date().toISOString(),
        scoredAt: null,
      };
    },
    getUserPredictions(matchId, userId, cycle) {
      return toPlainList(stmts.getUserPredictions.all(matchId, userId, cycle)).map(hydratePrediction);
    },
    scorePendingPredictions(matchId, cycle, innings, overNum, actualRuns, actualBucket, computePoints) {
      const pending = toPlainList(stmts.getPendingPredictionsForOver.all(matchId, cycle, innings, overNum));
      const scored = [];
      for (const pred of pending) {
        const points = computePoints(pred.bucket, actualBucket);
        stmts.scorePrediction.run(actualRuns, actualBucket, points, pred.id);
        scored.push({
          ...hydratePrediction(pred),
          actualRuns,
          actualBucket,
          points,
          status: 'scored',
        });
      }
      return scored;
    },
    getLeaderboard(matchId) {
      const rows = toPlainList(stmts.getLeaderboard.all(matchId));
      return rows.map((row, idx) => ({
        rank: idx + 1,
        userId: row.userId,
        name: row.name,
        totalPoints: Number(row.totalPoints || 0),
        exactHits: Number(row.exactHits || 0),
        closeHits: Number(row.closeHits || 0),
        scoredCount: Number(row.scoredCount || 0),
        predictionsCount: Number(row.predictionsCount || 0),
        accuracy:
          row.scoredCount > 0
            ? Math.round((Number(row.exactHits) / Number(row.scoredCount)) * 100)
            : 0,
      }));
    },

    // Chat
    saveChatMessage({ matchId, userId, userName, userRole, text }) {
      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      stmts.insertChatMessage.run(id, matchId, userId, userName, userRole, text, createdAt);
      return {
        id,
        matchId,
        userId,
        userName,
        userRole,
        text,
        createdAt,
      };
    },
    getChatHistory(matchId, limit = 50) {
      const safeLimit = Math.min(200, Math.max(1, Number.parseInt(limit, 10) || 50));
      const rows = toPlainList(stmts.getChatHistory.all(matchId, safeLimit)).reverse();
      return rows.map((r) => ({
        id: r.id,
        matchId: r.match_id,
        userId: r.user_id,
        userName: r.user_name,
        userRole: r.user_role,
        text: r.text,
        createdAt: r.created_at,
      }));
    },

    // Innings summaries
    saveInningsSummary({ matchId, cycle, innings, battingTeam, runs, wickets, overs, summary, highlights, engine }) {
      const id = crypto.randomUUID();
      stmts.upsertInningsSummary.run(
        id,
        matchId,
        cycle,
        innings,
        battingTeam,
        runs,
        wickets,
        overs,
        summary,
        JSON.stringify(highlights),
        engine
      );
      return {
        id,
        matchId,
        cycle,
        innings,
        battingTeam,
        runs,
        wickets,
        overs,
        summary,
        highlights,
        engine,
        createdAt: new Date().toISOString(),
      };
    },
    getInningsSummaries(matchId, cycle) {
      return toPlainList(stmts.getInningsSummaries.all(matchId, cycle)).map(hydrateSummary);
    },
  };
}
