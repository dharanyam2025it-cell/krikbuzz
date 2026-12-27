/**
 * Pure cricket calculation engine.
 * Every stat (runs, wickets, legal balls, overs, CRR, RRR, batting/bowling cards,
 * fall of wickets, over summaries) is computed directly from the immutable ball ledger.
 */

export function formatOvers(legalBalls) {
  const safe = Math.max(0, Math.floor(Number(legalBalls) || 0));
  const overs = Math.floor(safe / 6);
  const balls = safe % 6;
  return `${overs}.${balls}`;
}

export function calculateRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calculateRequiredRunRate(target, currentRuns, remainingLegalBalls) {
  if (target == null) return null;
  const needed = Math.max(0, target - currentRuns);
  if (needed === 0) return 0;
  if (remainingLegalBalls <= 0) return null;
  return Number(((needed * 6) / remainingLegalBalls).toFixed(2));
}

function emptyInningsState(battingTeam, bowlingTeam, inningsNum, oversPerInnings) {
  return {
    innings: inningsNum,
    battingTeam,
    bowlingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    maxLegalBalls: oversPerInnings * 6,
    extras: { total: 0, wide: 0, noball: 0, bye: 0, legbye: 0 },
    fours: 0,
    sixes: 0,
    dots: 0,
    batters: new Map(),
    bowlers: new Map(),
    fallOfWickets: [],
    overMap: new Map(),
    recentBalls: [],
    isComplete: false,
  };
}

function getOrCreateBatter(map, name) {
  if (!map.has(name)) {
    map.set(name, {
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissal: 'not out',
      order: map.size,
    });
  }
  return map.get(name);
}

function getOrCreateBowler(map, name) {
  if (!map.has(name)) {
    map.set(name, {
      name,
      legalBalls: 0,
      runs: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
      dots: 0,
      order: map.size,
    });
  }
  return map.get(name);
}

export function computeInningsStats(balls, inningsNum, fallbackBattingTeam, fallbackBowlingTeam, oversPerInnings = 5) {
  const innBalls = balls.filter((b) => b.innings === inningsNum);
  const firstBall = innBalls[0];
  const battingTeam = firstBall?.battingTeam || fallbackBattingTeam;
  const bowlingTeam = firstBall?.bowlingTeam || fallbackBowlingTeam;

  const state = emptyInningsState(battingTeam, bowlingTeam, inningsNum, oversPerInnings);

  for (const b of innBalls) {
    state.runs += b.totalRuns;
    if (b.isLegal) state.legalBalls += 1;

    if (b.extras > 0) {
      state.extras.total += b.extras;
      if (b.extrasType === 'wide') state.extras.wide += b.extras;
      else if (b.extrasType === 'noball') state.extras.noball += b.extras;
      else if (b.extrasType === 'bye') state.extras.bye += b.extras;
      else if (b.extrasType === 'legbye') state.extras.legbye += b.extras;
    }

    const batter = getOrCreateBatter(state.batters, b.batter);
    getOrCreateBatter(state.batters, b.nonStriker);
    const bowler = getOrCreateBowler(state.bowlers, b.bowler);

    // Batter runs & balls faced: wide does NOT count as ball faced
    if (b.extrasType !== 'wide') {
      batter.balls += 1;
    }
    batter.runs += b.runsBat;
    if (b.runsBat === 4) {
      batter.fours += 1;
      state.fours += 1;
    }
    if (b.runsBat === 6) {
      batter.sixes += 1;
      state.sixes += 1;
    }
    if (b.isLegal && b.totalRuns === 0 && !b.isWicket) {
      state.dots += 1;
      bowler.dots += 1;
    }

    // Bowler stats: byes/legbyes are NOT charged to bowler
    if (b.isLegal) bowler.legalBalls += 1;
    if (b.extrasType === 'wide') {
      bowler.wides += 1;
      bowler.runs += b.extras;
    } else if (b.extrasType === 'noball') {
      bowler.noBalls += 1;
      bowler.runs += b.runsBat + b.extras;
    } else if (b.extrasType === 'bye' || b.extrasType === 'legbye') {
      // team extras, not charged to bowler
    } else {
      bowler.runs += b.runsBat;
    }

    if (b.isWicket) {
      state.wickets += 1;
      const outName = b.dismissedBatter || b.batter;
      const outBatter = getOrCreateBatter(state.batters, outName);
      outBatter.isOut = true;
      outBatter.dismissal = b.wicketType
        ? `${b.wicketType} b ${b.bowler}`
        : `out b ${b.bowler}`;

      // Run-outs are not credited to bowler
      if (b.wicketType !== 'run out') {
        bowler.wickets += 1;
      }

      state.fallOfWickets.push({
        wicketNum: state.wickets,
        batter: outName,
        runsAtFall: state.runs,
        overDisplay: formatOvers(state.legalBalls),
        bowler: b.bowler,
        wicketType: b.wicketType || 'caught',
      });
    }

    // Over-by-over summary
    if (!state.overMap.has(b.over)) {
      state.overMap.set(b.over, {
        over: b.over,
        bowler: b.bowler,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        balls: [],
      });
    }
    const overRec = state.overMap.get(b.over);
    overRec.runs += b.totalRuns;
    if (b.isWicket) overRec.wickets += 1;
    if (b.isLegal) overRec.legalBalls += 1;
    overRec.balls.push({
      seq: b.seq,
      overDisplay: b.overDisplay,
      label: getBallChipLabel(b),
      totalRuns: b.totalRuns,
      runsBat: b.runsBat,
      extrasType: b.extrasType,
      isWicket: b.isWicket,
      isLegal: b.isLegal,
    });
  }

  state.overs = formatOvers(state.legalBalls);
  state.runRate = calculateRunRate(state.runs, state.legalBalls);
  state.isComplete =
    state.wickets >= 10 || state.legalBalls >= state.maxLegalBalls;

  const battersList = [...state.batters.values()]
    .sort((a, b) => a.order - b.order)
    .map((bt) => ({
      ...bt,
      strikeRate: bt.balls > 0 ? Number(((bt.runs * 100) / bt.balls).toFixed(1)) : 0,
    }));

  const bowlersList = [...state.bowlers.values()]
    .sort((a, b) => a.order - b.order)
    .map((bw) => ({
      ...bw,
      overs: formatOvers(bw.legalBalls),
      economy: calculateRunRate(bw.runs, bw.legalBalls),
    }));

  const overSummaries = [...state.overMap.values()]
    .sort((a, b) => a.over - b.over)
    .map((ov) => ({
      ...ov,
      isComplete: ov.legalBalls >= 6,
      isMaiden: ov.legalBalls >= 6 && ov.runs === 0,
    }));

  const lastBall = innBalls[innBalls.length - 1] || null;

  return {
    innings: inningsNum,
    battingTeam: state.battingTeam,
    bowlingTeam: state.bowlingTeam,
    runs: state.runs,
    wickets: state.wickets,
    legalBalls: state.legalBalls,
    overs: state.overs,
    maxOvers: oversPerInnings,
    remainingBalls: Math.max(0, state.maxLegalBalls - state.legalBalls),
    runRate: state.runRate,
    extras: state.extras,
    fours: state.fours,
    sixes: state.sixes,
    dots: state.dots,
    batters: battersList,
    bowlers: bowlersList,
    fallOfWickets: state.fallOfWickets,
    overSummaries,
    recentBalls: innBalls.slice(-12).reverse(),
    lastBall,
    isComplete: state.isComplete,
    ballCount: innBalls.length,
  };
}

export function getBallChipLabel(ball) {
  if (ball.isWicket) return ball.runsBat > 0 ? `W+${ball.runsBat}` : 'W';
  if (ball.extrasType === 'wide') return ball.extras > 1 ? `${ball.extras}Wd` : 'Wd';
  if (ball.extrasType === 'noball') return ball.runsBat > 0 ? `${ball.runsBat}+Nb` : 'Nb';
  if (ball.extrasType === 'bye') return `${ball.extras}B`;
  if (ball.extrasType === 'legbye') return `${ball.extras}Lb`;
  return String(ball.runsBat);
}

export function computeMatchScorecard(match, balls) {
  const firstTeam = match.battingFirst;
  const secondTeam =
    match.teamA.shortName === firstTeam ? match.teamB.shortName : match.teamA.shortName;

  const inn1 = computeInningsStats(balls, 1, firstTeam, secondTeam, match.oversPerInnings);
  const inn2 = computeInningsStats(balls, 2, secondTeam, firstTeam, match.oversPerInnings);

  const hasInn2 = inn2.ballCount > 0 || match.currentInnings === 2;
  const target = inn1.isComplete || match.currentInnings === 2 ? inn1.runs + 1 : match.target;
  const active = match.currentInnings === 2 ? inn2 : inn1;

  const requiredRunRate =
    match.currentInnings === 2 && target != null
      ? calculateRequiredRunRate(target, inn2.runs, inn2.remainingBalls)
      : null;

  const runsNeeded =
    match.currentInnings === 2 && target != null ? Math.max(0, target - inn2.runs) : null;

  const currentOverCompleted = Math.floor(active.legalBalls / 6);
  const nextPredictableOver =
    active.legalBalls % 6 === 0 && !activeHasStartedOver(balls, match.currentInnings, currentOverCompleted + 1)
      ? currentOverCompleted + 1
      : currentOverCompleted + 2;

  // Determine top scorer & top wicket taker across the whole match
  const allBatters = [...inn1.batters, ...inn2.batters];
  const allBowlers = [...inn1.bowlers, ...inn2.bowlers];

  const topScorer = allBatters.length
    ? allBatters.reduce((best, cur) =>
        cur.runs > best.runs || (cur.runs === best.runs && cur.balls < best.balls) ? cur : best
      )
    : null;

  const topWicketTaker = allBowlers.length
    ? allBowlers.reduce((best, cur) =>
        cur.wickets > best.wickets || (cur.wickets === best.wickets && cur.runs < best.runs)
          ? cur
          : best
      )
    : null;

  // Active crease players (best estimate from last ball or non-out batters)
  const lastBall = active.lastBall;
  const notOutBatters = active.batters.filter((b) => !b.isOut);
  const currentStriker = lastBall
    ? active.batters.find((b) => b.name === lastBall.batter && !b.isOut) || notOutBatters[0] || null
    : null;
  const currentNonStriker = lastBall
    ? active.batters.find((b) => b.name === lastBall.nonStriker && !b.isOut) ||
      notOutBatters.find((b) => b.name !== currentStriker?.name) ||
      null
    : null;
  const currentBowler = lastBall
    ? active.bowlers.find((b) => b.name === lastBall.bowler) || null
    : null;

  return {
    matchId: match.id,
    cycle: match.currentCycle,
    status: match.status,
    currentInnings: match.currentInnings,
    oversPerInnings: match.oversPerInnings,
    runs: active.runs,
    wickets: active.wickets,
    legalBalls: active.legalBalls,
    overs: active.overs,
    runRate: active.runRate,
    battingTeam: active.battingTeam,
    bowlingTeam: active.bowlingTeam,
    target,
    runsNeeded,
    ballsRemaining: active.remainingBalls,
    requiredRunRate,
    winner: match.winner,
    resultText: match.resultText,
    lastSeq: match.lastSeq,
    currentOverCompleted,
    nextPredictableOver: nextPredictableOver <= match.oversPerInnings ? nextPredictableOver : null,
    currentStriker,
    currentNonStriker,
    currentBowler,
    topScorer,
    topWicketTaker,
    recentBalls: active.recentBalls.slice(0, 6).reverse().map((b) => ({
      seq: b.seq,
      overDisplay: b.overDisplay,
      label: getBallChipLabel(b),
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
      runsBat: b.runsBat,
      extrasType: b.extrasType,
    })),
    innings: hasInn2 ? [inn1, inn2] : [inn1],
  };
}

function activeHasStartedOver(balls, innings, overNum) {
  return balls.some((b) => b.innings === innings && b.over === overNum);
}
