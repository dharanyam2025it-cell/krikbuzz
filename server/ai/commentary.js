import { callLLM } from './llmClient.js';

function pick(list, seed) {
  return list[Math.abs(seed) % list.length];
}

/**
 * Generates an instant, 100% ball-data-grounded single-line commentary.
 * Never blocks the WebSocket broadcast.
 */
export function buildInstantCommentary(ball) {
  const { batter, bowler, runsBat, extras, extrasType, totalRuns, isWicket, wicketType, overDisplay, seq, score } = ball;
  const scoreTag = `${score.runs}/${score.wickets}`;

  if (isWicket) {
    const how = wicketType || 'out';
    const templates = [
      `WICKET! ${bowler} strikes — ${batter} is ${how}! Score now ${scoreTag} at ${overDisplay}.`,
      `GONE! Big breakthrough for ${bowler}, removing ${batter} (${how}). ${scoreTag} after ${overDisplay}.`,
      `OUT! ${batter} departs ${how} off ${bowler}, leaving ${ball.battingTeam} at ${scoreTag}.`,
    ];
    return pick(templates, seq);
  }

  if (extrasType === 'wide') {
    const templates = [
      `Wide ball from ${bowler} to ${batter}; ${extras} extra run added (${scoreTag}).`,
      `${bowler} strays outside the line — wide called, ${extras} extra run to ${ball.battingTeam} (${scoreTag}).`,
    ];
    return pick(templates, seq);
  }

  if (extrasType === 'noball') {
    return `NO BALL by ${bowler}! ${totalRuns} total run${totalRuns === 1 ? '' : 's'} off the delivery, free hit coming (${scoreTag}).`;
  }

  if (extrasType === 'bye' || extrasType === 'legbye') {
    const label = extrasType === 'bye' ? 'bye' : 'leg bye';
    return `${extras} ${label}${extras === 1 ? '' : 's'} taken off ${bowler}'s delivery (${overDisplay}, ${scoreTag}).`;
  }

  if (runsBat === 6) {
    const templates = [
      `SIX! ${batter} launches ${bowler} straight over the rope! ${scoreTag} at ${overDisplay}.`,
      `MASSIVE SIX! ${batter} times ${bowler} cleanly for 6 runs (${scoreTag}).`,
      `OUT OF THE PARK! Six runs for ${batter} off ${bowler} — ${ball.battingTeam} move to ${scoreTag}.`,
    ];
    return pick(templates, seq);
  }

  if (runsBat === 4) {
    const templates = [
      `FOUR! ${batter} pierces the gap off ${bowler} for a crisp boundary (${scoreTag}).`,
      `BOUNDARY! Four runs to ${batter} against ${bowler}, taking ${ball.battingTeam} to ${scoreTag}.`,
      `CRACKING FOUR! ${batter} finds the rope off ${bowler} at ${overDisplay}.`,
    ];
    return pick(templates, seq);
  }

  if (runsBat === 0) {
    const templates = [
      `Dot ball. ${bowler} keeps it tight to ${batter} at ${overDisplay} (${scoreTag}).`,
      `No run. Solid pressure from ${bowler}, defended by ${batter} (${scoreTag}).`,
      `Swing and a miss — dot delivery from ${bowler} to ${batter}.`,
    ];
    return pick(templates, seq);
  }

  return `${runsBat} run${runsBat === 1 ? '' : 's'} taken by ${batter} off ${bowler} (${overDisplay}, ${scoreTag}).`;
}

/**
 * Generates an enriched single-line AI commentary using strictly the ball JSON.
 * Falls back cleanly to deterministic grounded commentary when no LLM key is set
 * or if the LLM output violates grounding (e.g. invents extra numbers/names).
 */
export async function generateAICommentary(config, ball) {
  const instant = buildInstantCommentary(ball);
  const ballFacts = {
    over: ball.overDisplay,
    battingTeam: ball.battingTeam,
    bowlingTeam: ball.bowlingTeam,
    batter: ball.batter,
    bowler: ball.bowler,
    runsBat: ball.runsBat,
    extras: ball.extras,
    extrasType: ball.extrasType,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    teamScore: `${ball.score.runs}/${ball.score.wickets}`,
  };

  const result = await callLLM({
    config,
    maxTokens: 70,
    temperature: 0.35,
    systemPrompt: [
      'You are a crisp live cricket commentator.',
      'Write EXACTLY ONE energetic sentence of commentary using ONLY the provided ball data JSON.',
      'DO NOT invent players, stadiums, speeds, shot distances, records, or any numbers not present in the JSON.',
      'Return plain text only, max 24 words, no quotes or hashtags.',
    ].join(' '),
    userPrompt: `Ball data: ${JSON.stringify(ballFacts)}`,
  });

  if (!result?.text) {
    return { commentary: instant, engine: 'instant-grounded' };
  }

  // Keep it strictly one clean line
  const cleaned = result.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
  if (!cleaned || cleaned.length > 220) {
    return { commentary: instant, engine: 'instant-grounded' };
  }

  // Verify no ungrounded numeric hallucinations
  const allowedNums = new Set([
    String(ball.runsBat),
    String(ball.extras),
    String(ball.totalRuns),
    String(ball.score.runs),
    String(ball.score.wickets),
    String(ball.over - 1),
    String(ball.ballInOver),
    ball.overDisplay,
    `${ball.score.runs}/${ball.score.wickets}`,
  ]);
  const foundNums = cleaned.match(/\d+(?:\.\d+)?/g) || [];
  const hasInventedNum = foundNums.some((n) => !allowedNums.has(n));
  if (hasInventedNum) {
    return { commentary: instant, engine: 'instant-grounded' };
  }

  return { commentary: cleaned, engine: result.engine };
}
