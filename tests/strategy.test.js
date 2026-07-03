const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluateStrategies } = require("../api/_lib/strategy");

test("strategies wait when odds are missing", () => {
  const strategies = evaluateStrategies({
    oddsCount: 0,
    scoreCount: 0,
    quoteBand: null,
    minutesToKickoff: 60,
    allowed: false,
  });

  assert.equal(strategies.length, 3);
  assert.ok(strategies.every((strategy) => strategy.blocked));
  assert.ok(strategies.every((strategy) => strategy.action === "Wait"));
});

test("aggressive and balanced strategies prepare when odds exist but RiskGuard blocks", () => {
  const strategies = evaluateStrategies({
    oddsCount: 8,
    scoreCount: 2,
    quoteBand: { bestBid: 1200, bestAsk: 1600, mid: 1400, spread: 400 },
    minutesToKickoff: 240,
    allowed: false,
  });

  assert.equal(strategies[0].name, "Aggressive Maker");
  assert.equal(strategies[0].action, "Prepare quote");
  assert.ok(strategies[0].score > 50);
});

test("quote-ready strategies all move out of wait mode", () => {
  const strategies = evaluateStrategies({
    oddsCount: 10,
    scoreCount: 4,
    quoteBand: { bestBid: 1450, bestAsk: 1520, mid: 1485, spread: 70 },
    minutesToKickoff: 20,
    allowed: true,
  });

  assert.ok(strategies.every((strategy) => !strategy.blocked));
  assert.ok(strategies.some((strategy) => strategy.action === "Quote small"));
  assert.ok(strategies[0].score >= 80);
});
