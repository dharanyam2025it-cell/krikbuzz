import { callLLM } from './llmClient.js';

/**
 * G2: Generates an AI innings summary with exactly 3 grounded highlights when an innings ends.
 */
export function buildDeterministicSummary(innStats, target = null) {
  const { battingTeam, runs, wickets, overs, runRate, fours, sixes, batters, bowlers, overSummaries, innings } =
    innStats;

  const topBatter = batters.length
    ? [...batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
    : null;
  const topBowler = bowlers.length
    ? [...bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
    : null;
  const bigOver = overSummaries.length
    ? [...overSummaries].sort((a, b) => b.runs - a.runs)[0]
    : null;

  const targetClause = innings === 1 && target ? ` Setting a target of ${target}.` : '';
  const summary = `${battingTeam} finished on ${runs}/${wickets} in ${overs} overs (RR ${runRate}), hitting ${fours} fours and ${sixes} sixes.${targetClause}`;

  const highlights = [
    topBatter
      ? `Top knock: ${topBatter.name} scored ${topBatter.runs} off ${topBatter.balls} balls (${topBatter.fours}x4, ${topBatter.sixes}x6, SR ${topBatter.strikeRate}).`
      : `Team total: ${battingTeam} put ${runs} runs on the board across ${overs} overs.`,
    topBowler && topBowler.wickets > 0
      ? `Pick of the bowlers: ${topBowler.name} took ${topBowler.wickets}/${topBowler.runs} in ${topBowler.overs} overs (econ ${topBowler.economy}).`
      : `Boundaries count: ${fours} fours and ${sixes} sixes kept the run rate at ${runRate}.`,
    bigOver
      ? `Biggest over: Over ${bigOver.over} (${bigOver.bowler}) produced ${bigOver.runs} runs and ${bigOver.wickets} wicket${bigOver.wickets === 1 ? '' : 's'}.`
      : `Extras conceded: ${innStats.extras.total} (${innStats.extras.wide} wides, ${innStats.extras.noball} no-balls).`,
  ];

  return { summary, highlights, engine: 'deterministic-grounded' };
}

export async function generateInningsSummary(config, innStats, target = null) {
  const fallback = buildDeterministicSummary(innStats, target);
  const facts = {
    innings: innStats.innings,
    battingTeam: innStats.battingTeam,
    bowlingTeam: innStats.bowlingTeam,
    runs: innStats.runs,
    wickets: innStats.wickets,
    overs: innStats.overs,
    runRate: innStats.runRate,
    fours: innStats.fours,
    sixes: innStats.sixes,
    target,
    batters: innStats.batters.slice(0, 6),
    bowlers: innStats.bowlers.slice(0, 5),
    overSummaries: innStats.overSummaries.map((o) => ({
      over: o.over,
      bowler: o.bowler,
      runs: o.runs,
      wickets: o.wickets,
    })),
  };

  const res = await callLLM({
    config,
    maxTokens: 200,
    temperature: 0.2,
    systemPrompt: [
      'Write an innings summary strictly from the provided JSON stats.',
      'Return ONLY JSON: {"summary":"1 short sentence","highlights":["h1","h2","h3"]}',
      'Include EXACTLY 3 concise highlights. Do NOT invent any numbers or players.',
    ].join(' '),
    userPrompt: JSON.stringify(facts),
  });

  if (res?.text) {
    try {
      const m = res.text.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        if (
          typeof parsed.summary === 'string' &&
          Array.isArray(parsed.highlights) &&
          parsed.highlights.length === 3
        ) {
          return {
            summary: parsed.summary.trim(),
            highlights: parsed.highlights.map((h) => String(h).trim()),
            engine: res.engine,
          };
        }
      }
    } catch {
      // Fallback below
    }
  }

  return fallback;
}
