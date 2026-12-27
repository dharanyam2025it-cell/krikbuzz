import { buildInstantCommentary, generateAICommentary } from '../ai/commentary.js';
import { generateInningsSummary } from '../ai/inningsSummary.js';
import { computeInningsStats, computeMatchScorecard } from './cricket.js';
import { computePredictionPoints, runsToBucket } from './predictions.js';
import { getOtherTeam, getTeamByShortName } from './rosters.js';

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'caught behind', 'run out'];

function weightedPick(weights, rand = Math.random()) {
  const total = weights.reduce((s, w) => s + w.weight, 0);
  let r = rand * total;
  for (const item of weights) {
    r -= item.weight;
    if (r <= 0) return item.value;
  }
  return weights[weights.length - 1].value;
}

const DEFAULT_OUTCOMES = [
  { value: '0', weight: 26 },
  { value: '1', weight: 30 },
  { value: '2', weight: 10 },
  { value: '3', weight: 2 },
  { value: '4', weight: 13 },
  { value: '6', weight: 7 },
  { value: 'W', weight: 6 },
  { value: 'wide', weight: 3 },
  { value: 'noball', weight: 1.5 },
  { value: 'legbye', weight: 1.5 },
];

/**
 * Derive current crease state (striker, non-striker, bowler, over, ballInOver)
 * purely from the balls already bowled in the current innings of this cycle.
 */
function deriveCreaseState(match, battingTeamObj, bowlingTeamObj, innBalls) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  let strikerIdx = 0;
  let nonStrikerIdx = 1;
  let nextBatterIdx = 2;

  for (const b of innBalls) {
    runs += b.totalRuns;
    if (b.isLegal) legalBalls += 1;

    if (b.isWicket) {
      wickets += 1;
      if (nextBatterIdx < battingTeamObj.batters.length) {
        strikerIdx = nextBatterIdx;
        nextBatterIdx += 1;
      }
    }

    // Rotate strike on odd runs (from bat or bye/legbye)
    const rotatingRuns =
      b.extrasType === 'wide' ? Math.max(0, b.extras - 1) : b.runsBat + (b.extrasType === 'bye' || b.extrasType === 'legbye' ? b.extras : 0);
    if (rotatingRuns % 2 === 1) {
      [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
    }

    // Rotate strike at end of a completed over
    if (b.isLegal && legalBalls % 6 === 0) {
      [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
    }
  }

  const overNum = Math.floor(legalBalls / 6) + 1;
  const ballInOverBefore = legalBalls % 6;
  const bowlerIdx = (overNum - 1) % bowlingTeamObj.bowlers.length;

  return {
    runs,
    wickets,
    legalBalls,
    overNum,
    ballInOverBefore,
    striker: battingTeamObj.batters[strikerIdx % battingTeamObj.batters.length],
    nonStriker: battingTeamObj.batters[nonStrikerIdx % battingTeamObj.batters.length],
    bowler: bowlingTeamObj.bowlers[bowlerIdx],
  };
}

function outcomeToDelivery(outcome) {
  switch (outcome) {
    case '0':
    case 'dot':
      return { runsBat: 0, extras: 0, extrasType: null, isLegal: true, isWicket: false, wicketType: null };
    case '1':
      return { runsBat: 1, extras: 0, extrasType: null, isLegal: true, isWicket: false, wicketType: null };
    case '2':
      return { runsBat: 2, extras: 0, extrasType: null, isLegal: true, isWicket: false, wicketType: null };
    case '3':
      return { runsBat: 3, extras: 0, extrasType: null, isLegal: true, isWicket: false, wicketType: null };
    case '4':
      return { runsBat: 4, extras: 0, extrasType: null, isLegal: true, isWicket: false, wicketType: null };
    case '6':
      return { runsBat: 6, extras: 0, extrasType: null, isLegal: true, isWicket: false, wicketType: null };
    case 'W':
    case 'wicket': {
      const wicketType = WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
      return { runsBat: 0, extras: 0, extrasType: null, isLegal: true, isWicket: true, wicketType };
    }
    case 'wide':
      return { runsBat: 0, extras: 1, extrasType: 'wide', isLegal: false, isWicket: false, wicketType: null };
    case 'noball':
      return {
        runsBat: Math.random() < 0.35 ? 1 : 0,
        extras: 1,
        extrasType: 'noball',
        isLegal: false,
        isWicket: false,
        wicketType: null,
      };
    case 'legbye':
      return { runsBat: 0, extras: 1, extrasType: 'legbye', isLegal: true, isWicket: false, wicketType: null };
    case 'bye':
      return { runsBat: 0, extras: 1, extrasType: 'bye', isLegal: true, isWicket: false, wicketType: null };
    default:
      return outcomeToDelivery(weightedPick(DEFAULT_OUTCOMES));
  }
}

export function createMatchEngine({ config, repo, hub }) {
  const timers = new Map();

  function clearTimer(matchId) {
    const t = timers.get(matchId);
    if (t) {
      clearTimeout(t);
      timers.delete(matchId);
    }
  }

  function scheduleNext(matchId, delayMs) {
    if (!config.autoSimulate) return;
    clearTimer(matchId);
    const t = setTimeout(() => {
      try {
        stepMatch(matchId);
      } catch (err) {
        console.error(`[simulator] Error stepping match ${matchId}:`, err.message);
      } finally {
        if (matchId === 'demo' && config.autoSimulate) {
          const m = repo.getMatchById('demo');
          let nextDelay = config.simIntervalMs;
          if (m?.status === 'innings_break') nextDelay = config.inningsBreakMs;
          else if (m?.status === 'completed') nextDelay = config.matchResetMs;
          scheduleNext('demo', nextDelay);
        }
      }
    }, delayMs);
    t.unref?.();
    timers.set(matchId, t);
  }

  function scoreCompletedOver(match, overNum) {
    const overBalls = repo.getBallsForOver(match.id, match.currentCycle, match.currentInnings, overNum);
    const actualRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
    const actualBucket = runsToBucket(actualRuns);
    const scored = repo.scorePendingPredictions(
      match.id,
      match.currentCycle,
      match.currentInnings,
      overNum,
      actualRuns,
      actualBucket,
      computePredictionPoints
    );

    const leaderboard = repo.getLeaderboard(match.id);
    hub.publish(match.id, {
      type: 'prediction_result',
      matchId: match.id,
      innings: match.currentInnings,
      over: overNum,
      actualRuns,
      actualBucket,
      scoredCount: scored.length,
    });
    hub.publish(match.id, {
      type: 'leaderboard',
      matchId: match.id,
      leaderboard,
    });
  }

  function handleInningsSummaryAsync(match, innStats, target) {
    // Save deterministic immediately so API has it right away
    const instant = buildAndSave(null);
    hub.publish(match.id, {
      type: 'innings_summary',
      matchId: match.id,
      summary: instant,
    });

    // If LLM key is configured, enrich off the critical path
    if (config.geminiApiKey || config.groqApiKey || config.openrouterApiKey) {
      generateInningsSummary(config, innStats, target)
        .then((gen) => {
          if (gen.engine !== 'deterministic-grounded') {
            const saved = repo.saveInningsSummary({
              matchId: match.id,
              cycle: match.currentCycle,
              innings: innStats.innings,
              battingTeam: innStats.battingTeam,
              runs: innStats.runs,
              wickets: innStats.wickets,
              overs: innStats.overs,
              summary: gen.summary,
              highlights: gen.highlights,
              engine: gen.engine,
            });
            hub.publish(match.id, {
              type: 'innings_summary',
              matchId: match.id,
              summary: saved,
            });
          }
        })
        .catch(() => {});
    }

    function buildAndSave() {
      const topBat = innStats.batters.length
        ? [...innStats.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
        : null;
      const topBowl = innStats.bowlers.length
        ? [...innStats.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
        : null;
      const bigOver = innStats.overSummaries.length
        ? [...innStats.overSummaries].sort((a, b) => b.runs - a.runs)[0]
        : null;

      const targetText = innStats.innings === 1 && target ? ` Target set: ${target}.` : '';
      const summaryText = `${innStats.battingTeam} posted ${innStats.runs}/${innStats.wickets} in ${innStats.overs} overs (RR ${innStats.runRate}).${targetText}`;
      const highlights = [
        topBat
          ? `Top knock: ${topBat.name} hit ${topBat.runs} off ${topBat.balls} balls (${topBat.fours}x4, ${topBat.sixes}x6, SR ${topBat.strikeRate}).`
          : `Total: ${innStats.runs}/${innStats.wickets} from ${innStats.overs} overs.`,
        topBowl && topBowl.wickets > 0
          ? `Best bowling: ${topBowl.name} returned ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs (econ ${topBowl.economy}).`
          : `Boundaries: ${innStats.fours} fours and ${innStats.sixes} sixes in the innings.`,
        bigOver
          ? `Biggest over: Over ${bigOver.over} (${bigOver.bowler}) yielded ${bigOver.runs} runs and ${bigOver.wickets} wicket${bigOver.wickets === 1 ? '' : 's'}.`
          : `Extras: ${innStats.extras.total} (${innStats.extras.wide} wides, ${innStats.extras.noball} no-balls).`,
      ];

      return repo.saveInningsSummary({
        matchId: match.id,
        cycle: match.currentCycle,
        innings: innStats.innings,
        battingTeam: innStats.battingTeam,
        runs: innStats.runs,
        wickets: innStats.wickets,
        overs: innStats.overs,
        summary: summaryText,
        highlights,
        engine: 'deterministic-grounded',
      });
    }
  }

  /**
   * Advances a match by one step:
   * - If status === 'innings_break', starts 2nd innings and bowls ball 0.1
   * - If status === 'completed', loops demo match to a fresh cycle while keeping seq monotonically increasing!
   * - Otherwise bowls one delivery, records atomically, broadcasts immediately, fires async AI commentary.
   */
  function stepMatch(matchId, { forcedOutcome = null, silent = false } = {}) {
    let match = repo.getMatchById(matchId);
    if (!match) throw new Error(`Match ${matchId} not found`);

    if (match.status === 'completed') {
      const nextCycle = match.currentCycle + 1;
      match = repo.updateMatchState(matchId, {
        status: 'live',
        currentInnings: 1,
        currentCycle: nextCycle,
        target: null,
        winner: null,
        resultText: null,
      });
      if (!silent) {
        hub.publish(matchId, {
          type: 'match_reset',
          matchId,
          cycle: nextCycle,
          lastSeq: match.lastSeq,
          message: `New match started! Cycle #${nextCycle}.`,
        });
      }
      return { reset: true, ball: null, match };
    }

    if (match.status === 'innings_break') {
      match = repo.updateMatchState(matchId, {
        status: 'live',
        currentInnings: 2,
        currentCycle: match.currentCycle,
        target: match.target,
        winner: null,
        resultText: null,
      });
    }

    const cycleBalls = repo.getBallsForCycle(matchId, match.currentCycle);
    const innBalls = cycleBalls.filter((b) => b.innings === match.currentInnings);

    const battingTeamObj =
      match.currentInnings === 1
        ? getTeamByShortName(match, match.battingFirst)
        : getOtherTeam(match, match.battingFirst);
    const bowlingTeamObj =
      battingTeamObj.shortName === match.teamA.shortName ? match.teamB : match.teamA;

    const crease = deriveCreaseState(match, battingTeamObj, bowlingTeamObj, innBalls);
    const delivery = outcomeToDelivery(forcedOutcome);
    const totalRuns = delivery.runsBat + delivery.extras;
    const newRuns = crease.runs + totalRuns;
    const newWickets = crease.wickets + (delivery.isWicket ? 1 : 0);
    const newLegalBalls = crease.legalBalls + (delivery.isLegal ? 1 : 0);
    const ballInOver = delivery.isLegal ? crease.ballInOverBefore + 1 : crease.ballInOverBefore;

    const tempBall = {
      seq: match.lastSeq + 1,
      over: crease.overNum,
      ballInOver,
      overDisplay: `${crease.overNum - 1}.${ballInOver}`,
      battingTeam: battingTeamObj.shortName,
      bowlingTeam: bowlingTeamObj.shortName,
      batter: crease.striker,
      bowler: crease.bowler,
      runsBat: delivery.runsBat,
      extras: delivery.extras,
      extrasType: delivery.extrasType,
      totalRuns,
      isWicket: delivery.isWicket,
      wicketType: delivery.wicketType,
      score: { runs: newRuns, wickets: newWickets, legalBalls: newLegalBalls },
    };

    const instantCommentary = buildInstantCommentary(tempBall);

    const recorded = repo.recordBall(matchId, {
      cycle: match.currentCycle,
      innings: match.currentInnings,
      over: crease.overNum,
      ballInOver,
      isLegal: delivery.isLegal,
      battingTeam: battingTeamObj.shortName,
      bowlingTeam: bowlingTeamObj.shortName,
      batter: crease.striker,
      nonStriker: crease.nonStriker,
      bowler: crease.bowler,
      runsBat: delivery.runsBat,
      extras: delivery.extras,
      extrasType: delivery.extrasType,
      totalRuns,
      isWicket: delivery.isWicket,
      wicketType: delivery.wicketType,
      dismissedBatter: delivery.isWicket ? crease.striker : null,
      commentary: instantCommentary,
      commentaryEngine: 'instant-grounded',
      scoreRuns: newRuns,
      scoreWickets: newWickets,
      scoreLegalBalls: newLegalBalls,
    });

    // Update lifecycle checks
    const updatedCycleBalls = [...cycleBalls, recorded];
    const maxLegalBalls = match.oversPerInnings * 6;
    const isOverComplete = delivery.isLegal && newLegalBalls % 6 === 0;
    const isAllOut = newWickets >= 10;
    const isOversDone = newLegalBalls >= maxLegalBalls;
    const isTargetChased = match.currentInnings === 2 && match.target != null && newRuns >= match.target;

    let updatedMatch = repo.getMatchById(matchId);

    if (isOverComplete || isAllOut || isTargetChased) {
      scoreCompletedOver(updatedMatch, crease.overNum);
    }

    if (match.currentInnings === 1 && (isAllOut || isOversDone)) {
      const target = newRuns + 1;
      updatedMatch = repo.updateMatchState(matchId, {
        status: 'innings_break',
        currentInnings: 1,
        currentCycle: match.currentCycle,
        target,
        winner: null,
        resultText: `${battingTeamObj.shortName} set ${bowlingTeamObj.shortName} a target of ${target}.`,
      });
      const inn1Stats = computeInningsStats(
        updatedCycleBalls,
        1,
        battingTeamObj.shortName,
        bowlingTeamObj.shortName,
        match.oversPerInnings
      );
      if (!silent) {
        handleInningsSummaryAsync(updatedMatch, inn1Stats, target);
      }
    } else if (match.currentInnings === 2 && (isTargetChased || isAllOut || isOversDone)) {
      let winner = 'TIE';
      let resultText = 'Match tied!';
      if (isTargetChased) {
        const wktsLeft = 10 - newWickets;
        winner = battingTeamObj.shortName;
        resultText = `${battingTeamObj.name} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}!`;
      } else if (newRuns < (match.target || 0) - 1) {
        const margin = match.target - 1 - newRuns;
        winner = bowlingTeamObj.shortName;
        resultText = `${bowlingTeamObj.name} won by ${margin} run${margin === 1 ? '' : 's'}!`;
      }
      updatedMatch = repo.updateMatchState(matchId, {
        status: 'completed',
        currentInnings: 2,
        currentCycle: match.currentCycle,
        target: match.target,
        winner,
        resultText,
      });
      const inn2Stats = computeInningsStats(
        updatedCycleBalls,
        2,
        battingTeamObj.shortName,
        bowlingTeamObj.shortName,
        match.oversPerInnings
      );
      if (!silent) {
        handleInningsSummaryAsync(updatedMatch, inn2Stats, match.target);
      }
    }

    const scorecard = computeMatchScorecard(updatedMatch, updatedCycleBalls);

    // Emit live ball IMMEDIATELY (AI commentary NEVER blocks live feed!)
    if (!silent) {
      hub.publish(matchId, {
        type: 'ball',
        ...recorded,
        scorecard,
      });

      // Async AI commentary enhancement (only hits external API if key configured)
      if (config.geminiApiKey || config.groqApiKey || config.openrouterApiKey) {
        generateAICommentary(config, recorded)
          .then(({ commentary, engine }) => {
            if (commentary && commentary !== recorded.commentary) {
              repo.updateBallCommentary(recorded.id, commentary, engine);
              hub.publish(matchId, {
                type: 'commentary',
                matchId,
                seq: recorded.seq,
                ballId: recorded.id,
                commentary,
                engine,
              });
            }
          })
          .catch(() => {});
      }
    }

    return { reset: false, ball: recorded, match: updatedMatch, scorecard };
  }

  function startDemoLoop() {
    if (!config.autoSimulate) return;
    const demo = repo.getMatchById('demo');
    if (demo && demo.lastSeq === 0 && config.demoSeedBalls > 0) {
      for (let i = 0; i < config.demoSeedBalls; i += 1) {
        stepMatch('demo', { silent: true });
      }
    }
    scheduleNext('demo', config.simIntervalMs);
  }

  function stopAll() {
    for (const id of timers.keys()) {
      clearTimer(id);
    }
  }

  return {
    stepMatch,
    startDemoLoop,
    stopAll,
  };
}
