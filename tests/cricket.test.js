import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatOvers,
  calculateRunRate,
  calculateRequiredRunRate,
  computeInningsStats,
  computeMatchScorecard,
} from '../server/engine/cricket.js';
import { DEMO_TEAMS } from '../server/engine/rosters.js';

function makeBall(overrides) {
  return {
    id: crypto.randomUUID(),
    matchId: 'demo',
    seq: 1,
    cycle: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    isLegal: true,
    battingTeam: 'MUM',
    bowlingTeam: 'CHE',
    batter: 'R. Sharma',
    nonStriker: 'I. Kishan',
    bowler: 'D. Chahar',
    runsBat: 0,
    extras: 0,
    extrasType: null,
    totalRuns: 0,
    isWicket: false,
    wicketType: null,
    dismissedBatter: null,
    commentary: '',
    overDisplay: '0.1',
    score: { runs: 0, wickets: 0, legalBalls: 1 },
    ...overrides,
  };
}

test('formatOvers counts legal balls only', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(1), '0.1');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(11), '1.5');
  assert.equal(formatOvers(30), '5.0');
});

test('run rate and required run rate calculations are accurate', () => {
  assert.equal(calculateRunRate(0, 0), 0);
  assert.equal(calculateRunRate(12, 6), 12);
  assert.equal(calculateRunRate(10, 8), 7.5);
  assert.equal(calculateRequiredRunRate(50, 20, 18), 10);
  assert.equal(calculateRequiredRunRate(50, 50, 6), 0);
  assert.equal(calculateRequiredRunRate(50, 40, 0), null);
});

test('computeInningsStats handles wides, no-balls, byes, boundaries, and wickets', () => {
  const balls = [
    makeBall({ seq: 1, over: 1, ballInOver: 1, runsBat: 4, totalRuns: 4, overDisplay: '0.1' }),
    makeBall({ seq: 2, over: 1, ballInOver: 1, isLegal: false, extras: 1, extrasType: 'wide', totalRuns: 1, overDisplay: '0.1' }),
    makeBall({ seq: 3, over: 1, ballInOver: 2, runsBat: 6, totalRuns: 6, overDisplay: '0.2' }),
    makeBall({ seq: 4, over: 1, ballInOver: 2, isLegal: false, runsBat: 1, extras: 1, extrasType: 'noball', totalRuns: 2, overDisplay: '0.2' }),
    makeBall({ seq: 5, over: 1, ballInOver: 3, extras: 2, extrasType: 'legbye', totalRuns: 2, overDisplay: '0.3' }),
    makeBall({ seq: 6, over: 1, ballInOver: 4, isWicket: true, wicketType: 'bowled', dismissedBatter: 'R. Sharma', overDisplay: '0.4' }),
    makeBall({ seq: 7, over: 1, ballInOver: 5, batter: 'S. Yadav', isWicket: true, wicketType: 'run out', dismissedBatter: 'S. Yadav', overDisplay: '0.5' }),
  ];

  const stats = computeInningsStats(balls, 1, 'MUM', 'CHE', 5);
  assert.equal(stats.runs, 15);
  assert.equal(stats.wickets, 2);
  assert.equal(stats.legalBalls, 5); // wide and noball excluded
  assert.equal(stats.overs, '0.5');
  assert.equal(stats.runRate, 18); // (15 * 6) / 5
  assert.equal(stats.fours, 1);
  assert.equal(stats.sixes, 1);
  assert.equal(stats.extras.total, 4);
  assert.equal(stats.extras.wide, 1);
  assert.equal(stats.extras.noball, 1);
  assert.equal(stats.extras.legbye, 2);

  // R. Sharma should NOT be charged for the wide ball faced
  const rohit = stats.batters.find((b) => b.name === 'R. Sharma');
  assert.equal(rohit.runs, 11);
  assert.equal(rohit.balls, 5);
  assert.equal(rohit.isOut, true);

  // Bowler D. Chahar: 1 wicket (bowled), NOT credited for run out; legbyes NOT charged to bowler
  const chahar = stats.bowlers.find((bw) => bw.name === 'D. Chahar');
  assert.equal(chahar.wickets, 1);
  assert.equal(chahar.runs, 13); // 15 total - 2 legbye
  assert.equal(chahar.legalBalls, 5);
  assert.equal(chahar.wides, 1);
  assert.equal(chahar.noBalls, 1);
  assert.equal(stats.fallOfWickets.length, 2);
});

test('computeMatchScorecard identifies top scorer, top wicket taker, and target', () => {
  const match = {
    id: 'demo',
    teamA: DEMO_TEAMS.teamA,
    teamB: DEMO_TEAMS.teamB,
    battingFirst: 'MUM',
    currentInnings: 2,
    currentCycle: 1,
    oversPerInnings: 5,
    status: 'live',
    target: 11,
    lastSeq: 2,
  };
  const balls = [
    makeBall({ seq: 1, innings: 1, batter: 'R. Sharma', bowler: 'D. Chahar', runsBat: 6, totalRuns: 6 }),
    makeBall({ seq: 2, innings: 1, batter: 'I. Kishan', bowler: 'D. Chahar', runsBat: 4, totalRuns: 4, isWicket: false }),
    makeBall({ seq: 3, innings: 2, battingTeam: 'CHE', bowlingTeam: 'MUM', batter: 'R. Gaikwad', bowler: 'J. Bumrah', runsBat: 2, totalRuns: 2 }),
  ];

  const sc = computeMatchScorecard(match, balls);
  assert.equal(sc.topScorer.name, 'R. Sharma');
  assert.equal(sc.topScorer.runs, 6);
  assert.equal(sc.runsNeeded, 9);
  assert.equal(sc.target, 11);
});
