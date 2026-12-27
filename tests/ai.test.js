import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInstantCommentary } from '../server/ai/commentary.js';
import { localModerate } from '../server/ai/moderation.js';
import { answerMatchQuestion } from '../server/ai/askMatch.js';
import { DEMO_TEAMS } from '../server/engine/rosters.js';

const mockMatch = {
  id: 'demo',
  title: 'Mumbai Mavericks vs Chennai Chargers',
  format: 'T5',
  venue: 'Wankhede Stadium',
  teamA: DEMO_TEAMS.teamA,
  teamB: DEMO_TEAMS.teamB,
  battingFirst: 'MUM',
  currentInnings: 1,
  currentCycle: 1,
  oversPerInnings: 5,
  status: 'live',
  target: null,
  lastSeq: 3,
};

const mockBalls = [
  {
    id: 'b1',
    seq: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    overDisplay: '0.1',
    isLegal: true,
    battingTeam: 'MUM',
    bowlingTeam: 'CHE',
    batter: 'R. Sharma',
    nonStriker: 'I. Kishan',
    bowler: 'D. Chahar',
    runsBat: 6,
    extras: 0,
    extrasType: null,
    totalRuns: 6,
    isWicket: false,
    wicketType: null,
    commentary: 'SIX! R. Sharma launches D. Chahar straight over the rope!',
    score: { runs: 6, wickets: 0, legalBalls: 1 },
  },
  {
    id: 'b2',
    seq: 2,
    innings: 1,
    over: 1,
    ballInOver: 2,
    overDisplay: '0.2',
    isLegal: true,
    battingTeam: 'MUM',
    bowlingTeam: 'CHE',
    batter: 'R. Sharma',
    nonStriker: 'I. Kishan',
    bowler: 'D. Chahar',
    runsBat: 4,
    extras: 0,
    extrasType: null,
    totalRuns: 4,
    isWicket: false,
    wicketType: null,
    commentary: 'FOUR! R. Sharma finds the gap.',
    score: { runs: 10, wickets: 0, legalBalls: 2 },
  },
  {
    id: 'b3',
    seq: 3,
    innings: 1,
    over: 1,
    ballInOver: 3,
    overDisplay: '0.3',
    isLegal: true,
    battingTeam: 'MUM',
    bowlingTeam: 'CHE',
    batter: 'I. Kishan',
    nonStriker: 'R. Sharma',
    bowler: 'D. Chahar',
    runsBat: 0,
    extras: 0,
    extrasType: null,
    totalRuns: 0,
    isWicket: true,
    wicketType: 'bowled',
    dismissedBatter: 'I. Kishan',
    commentary: 'WICKET! D. Chahar bowls I. Kishan.',
    score: { runs: 10, wickets: 1, legalBalls: 3 },
  },
];

test('instant commentary is grounded in ball data only', () => {
  const lineSix = buildInstantCommentary(mockBalls[0]);
  assert.match(lineSix, /R\. Sharma/);
  assert.match(lineSix, /D\. Chahar/);
  assert.match(lineSix, /6|SIX/i);

  const lineWkt = buildInstantCommentary(mockBalls[2]);
  assert.match(lineWkt, /I\. Kishan/);
  assert.match(lineWkt, /bowled/i);
  assert.match(lineWkt, /10\/1/);
});

test('moderation allows cricket banter and blocks abuse/obfuscation', () => {
  assert.equal(localModerate('What an insane six from Rohit!').allowed, true);
  assert.equal(localModerate('Bowler got smashed that over, wow').allowed, true);
  assert.equal(localModerate('You are a fucking idiot').allowed, false);
  assert.equal(localModerate('f*ck this umpire').allowed, false);
  assert.equal(localModerate('go die loser kys').allowed, false);
  assert.equal(localModerate('free crypto double your money https://bet.example').allowed, false);
});

test('Ask the match answers accurately from ledger and refuses out-of-scope questions', async () => {
  const cfg = { llmProvider: 'auto', geminiApiKey: '', groqApiKey: '', openrouterApiKey: '' };

  const topScorer = await answerMatchQuestion({
    config: cfg,
    question: 'Who is the top scorer?',
    match: mockMatch,
    balls: mockBalls,
  });
  assert.equal(topScorer.refused, false);
  assert.match(topScorer.answer, /R\. Sharma/);
  assert.match(topScorer.answer, /10 runs/);

  const topWkt = await answerMatchQuestion({
    config: cfg,
    question: 'Who took the most wickets?',
    match: mockMatch,
    balls: mockBalls,
  });
  assert.equal(topWkt.refused, false);
  assert.match(topWkt.answer, /D\. Chahar/);
  assert.match(topWkt.answer, /1 wicket/);

  // Out-of-scope questions MUST be refused without inventing numbers
  const weather = await answerMatchQuestion({
    config: cfg,
    question: 'What is the weather and temperature at the stadium right now?',
    match: mockMatch,
    balls: mockBalls,
  });
  assert.equal(weather.refused, true);
  assert.match(weather.answer, /don't have reliable data/i);

  const salary = await answerMatchQuestion({
    config: cfg,
    question: 'What is R. Sharma auction price and salary?',
    match: mockMatch,
    balls: mockBalls,
  });
  assert.equal(salary.refused, true);
});
