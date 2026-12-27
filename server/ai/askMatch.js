import { callLLM } from './llmClient.js';
import { computeMatchScorecard } from '../engine/cricket.js';

/**
 * Questions clearly outside the scope of stored ball-by-ball match data.
 */
const OUT_OF_SCOPE_PATTERNS = [
  /\b(weather|rain|temperature|humidity|forecast|wind)\b/i,
  /\b(ticket|tickets|price|parking|seat|stadium capacity|broadcast|tv channel|hotstar|jio|stream)\b/i,
  /\b(salary|net worth|contract|auction price|wife|girlfriend|married|age|birthday|height|weight|hometown)\b/i,
  /\b(odds|bet|betting|dream11|fantasy tip|who will win|predict|prediction for match|guarantee)\b/i,
  /\b(umpire|referee|drs|hawk.?eye|speed\s+of|kmph|mph|ball\s+speed|distance\s+of\s+six|meters|metres|pitch\s+report|toss\s+coin)\b/i,
  /\b(1983|2007|2011|2023|world\s+cup\s+history|career\s+runs|test\s+career|all.?time|yesterday|tomorrow|next\s+match|last\s+season|last\s+year)\b/i,
  /\b(injury|injured|fitness|medical|coach|owner|sponsor|anthem)\b/i,
  /\b(recipe|president|prime minister|capital of|stock|bitcoin|crypto|movie|song|poem|joke|code)\b/i,
];

function extractMatchFacts(match, balls, leaderboard) {
  const scorecard = computeMatchScorecard(match, balls);
  const activeInn =
    scorecard.innings.find((i) => i.innings === scorecard.currentInnings) || scorecard.innings[0];

  return {
    matchTitle: match.title,
    format: match.format,
    venue: match.venue,
    status: match.status,
    currentInnings: scorecard.currentInnings,
    oversPerInnings: scorecard.oversPerInnings,
    totalBallsRecorded: balls.length,
    score: `${scorecard.battingTeam} ${scorecard.runs}/${scorecard.wickets}`,
    runs: scorecard.runs,
    wickets: scorecard.wickets,
    overs: scorecard.overs,
    legalBalls: scorecard.legalBalls,
    runRate: scorecard.runRate,
    target: scorecard.target,
    runsNeeded: scorecard.runsNeeded,
    ballsRemaining: scorecard.ballsRemaining,
    requiredRunRate: scorecard.requiredRunRate,
    winner: scorecard.winner,
    resultText: scorecard.resultText,
    topScorer: scorecard.topScorer,
    topWicketTaker: scorecard.topWicketTaker,
    currentStriker: scorecard.currentStriker,
    currentNonStriker: scorecard.currentNonStriker,
    currentBowler: scorecard.currentBowler,
    activeInnings: activeInn,
    innings: scorecard.innings,
    lastBall: balls[balls.length - 1] || null,
    leaderboardTop: leaderboard.slice(0, 3),
  };
}

function collectAllowedNumbers(facts) {
  const text = JSON.stringify(facts);
  const matches = text.match(/\d+(?:\.\d+)?/g) || [];
  const allowed = new Set(matches);
  // Also allow integers derived from exact formatted strings (e.g. "0", "1", "2", "3", "4", "6", "10")
  ['0', '1', '2', '3', '4', '6', '10', '11'].forEach((n) => allowed.add(n));
  return allowed;
}

function hasInventedNumbers(answer, facts) {
  const allowed = collectAllowedNumbers(facts);
  const nums = String(answer).match(/\d+(?:\.\d+)?/g) || [];
  return nums.some((n) => {
    if (allowed.has(n)) return false;
    // Allow trailing decimal trimming like "12.0" when "12" is allowed
    const numVal = Number(n);
    if (Number.isInteger(numVal) && allowed.has(String(numVal))) return false;
    return true;
  });
}

function findPlayerMention(question, facts) {
  const q = question.toLowerCase();
  const allBatters = facts.innings.flatMap((i) => i.batters);
  const allBowlers = facts.innings.flatMap((i) => i.bowlers);

  const matchName = (name) => {
    const lower = name.toLowerCase();
    if (q.includes(lower)) return true;
    const parts = lower.split(/[\s.]+/).filter((p) => p.length >= 3);
    return parts.some((p) => new RegExp(`\\b${p}\\b`, 'i').test(q));
  };

  return {
    batter: allBatters.find((b) => matchName(b.name)) || null,
    bowler: allBowlers.find((b) => matchName(b.name)) || null,
  };
}

function refusalResponse(question) {
  return `I can only answer using the live stored data for this match (scores, overs, run rate, batting/bowling stats, wickets, extras, and overs breakdown). I don't have reliable data to answer "${question.slice(0, 120)}".`;
}

export function deterministicAsk(question, match, balls, leaderboard = []) {
  const q = String(question || '').trim();
  const ql = q.toLowerCase();
  const facts = extractMatchFacts(match, balls, leaderboard);

  if (OUT_OF_SCOPE_PATTERNS.some((pat) => pat.test(q))) {
    return refusalResponse(q);
  }

  if (balls.length === 0) {
    return `No deliveries have been recorded yet for ${match.title}. Once the first ball is bowled, I can answer stats questions from the live data.`;
  }

  // Top scorer
  if (/top\s*scorer|highest\s*(run|scorer)|most\s*runs|leading\s*run|best\s*batter|best\s*batsman/.test(ql)) {
    const ts = facts.topScorer;
    if (!ts) return 'No batting data is recorded yet.';
    const status = ts.isOut ? `out (${ts.dismissal})` : 'not out';
    return `${ts.name} is the top scorer with ${ts.runs} runs off ${ts.balls} balls (${ts.fours} fours, ${ts.sixes} sixes, SR ${ts.strikeRate}, ${status}).`;
  }

  // Top wicket taker / best bowler
  if (/top\s*wicket|most\s*wickets|leading\s*wicket|best\s*bowler|highest\s*wicket|purple\s*cap/.test(ql)) {
    const tw = facts.topWicketTaker;
    if (!tw || tw.wickets === 0) {
      return `No bowler has taken a wicket yet in this match (${facts.innings.map((i) => `${i.battingTeam} ${i.runs}/${i.wickets}`).join(', ')}).`;
    }
    return `${tw.name} is the leading wicket-taker with ${tw.wickets} wicket${tw.wickets === 1 ? '' : 's'} for ${tw.runs} runs in ${tw.overs} overs (economy ${tw.economy}).`;
  }

  // Target / chase / required run rate / needed
  if (/target|need|chase|required\s*(run\s*)?rate|\brrr\b|to\s*win/.test(ql)) {
    if (facts.currentInnings === 1 && facts.target == null) {
      return `We are still in the 1st innings (${facts.score} after ${facts.overs} overs). No chase target has been set yet.`;
    }
    if (facts.resultText) {
      return `Match result: ${facts.resultText}`;
    }
    const rrrText = facts.requiredRunRate != null ? `${facts.requiredRunRate}` : 'N/A';
    return `${facts.activeInnings.battingTeam} need ${facts.runsNeeded} runs from ${facts.ballsRemaining} balls to reach the target of ${facts.target} (RRR ${rrrText}).`;
  }

  // Current score / scoreboard / run rate / overs
  if (/current\s*score|what.{0,10}score|scorecard|run\s*rate|\bcrr\b|how\s*many\s*overs|overs\s*bowled|status|who.{0,8}winning/.test(ql)) {
    const parts = facts.innings.map(
      (i) => `${i.battingTeam} ${i.runs}/${i.wickets} (${i.overs} ov, RR ${i.runRate})`
    );
    let extra = '';
    if (facts.resultText) extra = ` Result: ${facts.resultText}`;
    else if (facts.currentInnings === 2 && facts.target != null) {
      extra = ` Need ${facts.runsNeeded} from ${facts.ballsRemaining} balls (target ${facts.target}).`;
    }
    return `${parts.join(' | ')}.${extra}`;
  }

  // Specific player lookup (before generic extras/boundaries so "how many sixes did Sharma hit" works)
  const mentioned = findPlayerMention(q, facts);
  if (mentioned.batter || mentioned.bowler) {
    const bits = [];
    if (mentioned.batter) {
      const b = mentioned.batter;
      bits.push(
        `${b.name} (batting): ${b.runs} runs off ${b.balls} balls (${b.fours}x4, ${b.sixes}x6, SR ${b.strikeRate}, ${b.isOut ? b.dismissal : 'not out'})`
      );
    }
    if (mentioned.bowler && mentioned.bowler.legalBalls + mentioned.bowler.wides + mentioned.bowler.noBalls > 0) {
      const bw = mentioned.bowler;
      bits.push(
        `${bw.name} (bowling): ${bw.wickets}/${bw.runs} in ${bw.overs} overs (econ ${bw.economy}, ${bw.wides} wides, ${bw.noBalls} no-balls)`
      );
    }
    if (bits.length) return bits.join(' | ') + '.';
  }

  // Boundaries: fours / sixes
  if (/six|sixes|four|fours|boundar/.test(ql)) {
    const totalFours = facts.innings.reduce((s, i) => s + i.fours, 0);
    const totalSixes = facts.innings.reduce((s, i) => s + i.sixes, 0);
    const perInn = facts.innings
      .map((i) => `${i.battingTeam}: ${i.fours} fours and ${i.sixes} sixes`)
      .join('; ');
    return `Total boundaries so far: ${totalFours} fours and ${totalSixes} sixes (${perInn}).`;
  }

  // Extras
  if (/extra|wide|no.?ball|leg\s*bye|\bbye\b/.test(ql)) {
    const a = facts.activeInnings.extras;
    return `Extras in the current innings (${facts.activeInnings.battingTeam}): ${a.total} total (${a.wide} wide, ${a.noball} no-ball, ${a.bye} bye, ${a.legbye} leg-bye).`;
  }

  // Last ball / recent ball
  if (/last\s*ball|latest\s*ball|previous\s*ball|recent\s*ball|what\s*just\s*happened/.test(ql)) {
    const lb = facts.lastBall;
    return `Last ball (#${lb.seq}, ${lb.overDisplay}): ${lb.bowler} to ${lb.batter} — ${lb.commentary}`;
  }

  // Wickets / fall of wickets
  if (/fall\s*of\s*wicket|wicket|who\s*(got|is)\s*out|dismiss/.test(ql)) {
    const fow = facts.activeInnings.fallOfWickets;
    if (fow.length === 0) {
      return `No wickets have fallen yet in the current innings (${facts.score} after ${facts.overs} overs).`;
    }
    const list = fow
      .map((w) => `${w.wicketNum}. ${w.batter} at ${w.runsAtFall} (${w.overDisplay}, ${w.wicketType} b ${w.bowler})`)
      .join('; ');
    return `Fall of wickets (${facts.activeInnings.battingTeam}): ${list}.`;
  }

  // Who is batting / bowling right now
  if (/who.{0,12}(batting|crease|strike|bowling)|on\s*strike|current\s*(batter|bowler)/.test(ql)) {
    const s = facts.currentStriker;
    const ns = facts.currentNonStriker;
    const bw = facts.currentBowler;
    const parts = [];
    if (s) parts.push(`${s.name} (${s.runs}* off ${s.balls})`);
    if (ns) parts.push(`${ns.name} (${ns.runs}* off ${ns.balls})`);
    const batTxt = parts.length ? `Batters: ${parts.join(' & ')}` : 'Batters: none recorded';
    const bowlTxt = bw ? `Bowler: ${bw.name} (${bw.wickets}/${bw.runs} in ${bw.overs} ov)` : '';
    return [batTxt, bowlTxt].filter(Boolean).join('. ') + '.';
  }

  // Highest / lowest over
  if (/over|maiden|highest\s*over|best\s*over|worst\s*over|expensive/.test(ql)) {
    const overs = facts.activeInnings.overSummaries;
    if (!overs.length) return 'No overs have started yet in this innings.';
    if (/highest|most\s*runs|expensive|worst/.test(ql)) {
      const top = overs.reduce((a, b) => (b.runs > a.runs ? b : a));
      return `Most expensive over in the current innings is Over ${top.over} by ${top.bowler}: ${top.runs} runs, ${top.wickets} wicket${top.wickets === 1 ? '' : 's'}.`;
    }
    if (/maiden/.test(ql)) {
      const maidens = overs.filter((o) => o.isMaiden);
      return maidens.length
        ? `Maiden overs in this innings: ${maidens.map((m) => `Over ${m.over} (${m.bowler})`).join(', ')}.`
        : 'There are 0 maiden overs in this innings so far.';
    }
    const summary = overs.map((o) => `Ov ${o.over}: ${o.runs}/${o.wickets}`).join(', ');
    return `Over-by-over for ${facts.activeInnings.battingTeam}: ${summary}.`;
  }

  // Leaderboard / predictions
  if (/leaderboard|prediction|top\s*fan|winning\s*fan|points/.test(ql)) {
    if (!facts.leaderboardTop.length) {
      return 'No fan predictions have been submitted yet for this match.';
    }
    const topStr = facts.leaderboardTop
      .map((r) => `#${r.rank} ${r.name} (${r.totalPoints} pts)`)
      .join(', ');
    return `Current prediction leaderboard: ${topStr}.`;
  }

  // Fallback: refuse anything we cannot directly answer from stored match data
  return refusalResponse(q);
}

/**
 * Grounded Q&A endpoint backing POST /api/matches/:id/ask.
 * - Uses LLM only if configured AND question is in-scope
 * - Verifies EVERY number in the LLM output against the exact stored match facts
 * - Refuses unanswerable questions without fabricating stats
 */
export async function answerMatchQuestion({ config, question, match, balls, leaderboard = [] }) {
  const q = String(question || '').trim();
  const facts = extractMatchFacts(match, balls, leaderboard);

  if (OUT_OF_SCOPE_PATTERNS.some((pat) => pat.test(q))) {
    return {
      answer: refusalResponse(q),
      grounded: true,
      refused: true,
      engine: 'grounding-guard',
      sources: ['scope-policy'],
    };
  }

  // Always compute deterministic grounded answer as fallback & verifier baseline
  const detAnswer = deterministicAsk(q, match, balls, leaderboard);
  const detRefused = detAnswer.startsWith('I can only answer using the live stored data');

  if (detRefused) {
    // Let's also avoid asking LLM to guess something we already refused
    return {
      answer: detAnswer,
      grounded: true,
      refused: true,
      engine: 'grounding-guard',
      sources: ['scope-policy'],
    };
  }

  const compactFacts = {
    matchTitle: facts.matchTitle,
    status: facts.status,
    score: facts.score,
    overs: facts.overs,
    runRate: facts.runRate,
    target: facts.target,
    runsNeeded: facts.runsNeeded,
    ballsRemaining: facts.ballsRemaining,
    requiredRunRate: facts.requiredRunRate,
    resultText: facts.resultText,
    topScorer: facts.topScorer,
    topWicketTaker: facts.topWicketTaker,
    currentStriker: facts.currentStriker,
    currentNonStriker: facts.currentNonStriker,
    currentBowler: facts.currentBowler,
    innings: facts.innings.map((i) => ({
      innings: i.innings,
      battingTeam: i.battingTeam,
      runs: i.runs,
      wickets: i.wickets,
      overs: i.overs,
      runRate: i.runRate,
      fours: i.fours,
      sixes: i.sixes,
      extras: i.extras,
      batters: i.batters,
      bowlers: i.bowlers,
      fallOfWickets: i.fallOfWickets,
      overSummaries: i.overSummaries.map((o) => ({
        over: o.over,
        bowler: o.bowler,
        runs: o.runs,
        wickets: o.wickets,
        isMaiden: o.isMaiden,
      })),
    })),
    leaderboardTop: facts.leaderboardTop,
    lastBall: facts.lastBall
      ? {
          seq: facts.lastBall.seq,
          overDisplay: facts.lastBall.overDisplay,
          batter: facts.lastBall.batter,
          bowler: facts.lastBall.bowler,
          commentary: facts.lastBall.commentary,
        }
      : null,
  };

  const llm = await callLLM({
    config,
    maxTokens: 160,
    temperature: 0,
    systemPrompt: [
      'You are Krikbuzz Live Match Analyst.',
      'Answer the user question ONLY using the exact JSON match facts provided.',
      'NEVER invent, estimate, or round any number that is not present verbatim in the JSON.',
      'If the JSON does not contain enough information to answer, reply with: "I cannot answer that from the stored match data."',
      'Be concise (1-3 sentences), accurate, plain text.',
    ].join(' '),
    userPrompt: `Match facts: ${JSON.stringify(compactFacts)}\n\nQuestion: ${q}`,
  });

  if (llm?.text) {
    const cleaned = llm.text.replace(/\s+/g, ' ').trim();
    const ungrounded = hasInventedNumbers(cleaned, compactFacts);
    if (!ungrounded && cleaned.length > 0 && cleaned.length <= 500) {
      return {
        answer: cleaned,
        grounded: true,
        refused: /cannot answer that from the stored match data/i.test(cleaned),
        engine: llm.engine,
        sources: ['balls-ledger', 'scorecard'],
      };
    }
  }

  return {
    answer: detAnswer,
    grounded: true,
    refused: false,
    engine: 'deterministic-grounded',
    sources: ['balls-ledger', 'scorecard'],
  };
}
