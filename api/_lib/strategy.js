function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function evaluateStrategies({ quoteBand, oddsCount = 0, scoreCount = 0, minutesToKickoff = null, allowed = false }) {
  const hasOdds = oddsCount > 0;
  const hasScores = scoreCount > 0;
  const spread = quoteBand ? quoteBand.spread : null;
  const mid = quoteBand ? quoteBand.mid : null;
  const spreadRatio = quoteBand && mid ? spread / mid : 1;
  const timePenalty = minutesToKickoff !== null && minutesToKickoff > 180 ? 24 : 0;
  const evidenceScore = (hasOdds ? 38 : 0) + (hasScores ? 24 : 0);

  const strategies = [
    {
      name: "Cautious Maker",
      style: "Waits for complete evidence before quoting.",
      risk: "Low",
      score: evidenceScore + (allowed ? 28 : 0) - timePenalty - clamp(spreadRatio * 12, 0, 18),
      action: allowed ? "Quote small" : "Wait",
    },
    {
      name: "Balanced Maker",
      style: "Quotes when odds exist, but respects RiskGuard.",
      risk: "Medium",
      score: evidenceScore + (hasOdds ? 18 : 0) + (allowed ? 14 : 0) - timePenalty - clamp(spreadRatio * 8, 0, 12),
      action: allowed ? "Quote normal" : hasOdds ? "Prepare quote" : "Wait",
    },
    {
      name: "Aggressive Maker",
      style: "Moves fastest when market prices appear.",
      risk: "High",
      score: (hasOdds ? 56 : 0) + (quoteBand ? 18 : 0) + (allowed ? 6 : 0) - clamp(spreadRatio * 5, 0, 10),
      action: hasOdds ? "Prepare quote" : "Wait",
    },
  ];

  return strategies
    .map((strategy) => ({
      ...strategy,
      score: Math.round(clamp(strategy.score, 0, 100)),
      blocked: !allowed,
    }))
    .sort((a, b) => b.score - a.score);
}

module.exports = {
  evaluateStrategies,
};
