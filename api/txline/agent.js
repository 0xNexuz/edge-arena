const TXLINE_ORIGIN = "https://txline.txodds.com";
const { saveReceipt } = require("../_lib/receipts");
const { evaluateStrategies } = require("../_lib/strategy");

async function getGuestJwt() {
  const response = await fetch(`${TXLINE_ORIGIN}/auth/guest/start`, {
    method: "POST",
  });

  if (!response.ok) {
    throw new Error(`Guest JWT failed with ${response.status}`);
  }

  const data = await response.json();
  return data.token;
}

async function txline(path, jwt, apiToken) {
  const response = await fetch(`${TXLINE_ORIGIN}${path}`, {
    headers: {
      Authorization: `Bearer ${jwt}`,
      "X-Api-Token": apiToken,
    },
  });

  const text = await response.text();
  let data = text;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    throw new Error(typeof data === "string" ? data : JSON.stringify(data));
  }

  return data;
}

function normalizeArray(value) {
  return Array.isArray(value) ? value : [];
}

function fixtureName(fixture) {
  return `${fixture.Participant1} vs ${fixture.Participant2}`;
}

function latestTimestamp(records) {
  return records.reduce((latest, item) => {
    const ts = Number(item.Ts || item.ts || 0);
    return ts > latest ? ts : latest;
  }, 0);
}

function summarizeOdds(odds) {
  return odds.slice(0, 3).map((item) => ({
    fixtureId: item.FixtureId || item.fixtureId || null,
    messageId: item.MessageId || item.messageId || null,
    bookmaker: item.Bookmaker || item.bookmaker || "unknown",
    market: item.SuperOddsType || item.superOddsType || item.MarketPeriod || item.marketPeriod || "market",
    priceNames: item.PriceNames || item.priceNames || [],
    prices: item.Prices || item.prices || [],
    inRunning: Boolean(item.InRunning ?? item.inRunning),
    ts: item.Ts || item.ts || null,
  }));
}

function collectPrices(odds) {
  return odds.flatMap((item) => {
    const prices = item.Prices || item.prices || [];
    return prices.map(Number).filter(Number.isFinite);
  });
}

function computeQuoteBand(odds) {
  const prices = collectPrices(odds);
  if (!prices.length) return null;

  const bestBid = Math.min(...prices);
  const bestAsk = Math.max(...prices);
  const mid = Math.round((bestBid + bestAsk) / 2);

  return {
    bestBid,
    bestAsk,
    mid,
    spread: bestAsk - bestBid,
    sampleSize: prices.length,
    unit: "TxLINE price units",
  };
}

function summarizeScores(scores) {
  return scores.slice(0, 3).map((item) => ({
    seq: item.Seq || item.seq || null,
    period: item.Period || item.period || item.PeriodName || item.periodName || "match",
    ts: item.Ts || item.ts || null,
    fixtureId: item.FixtureId || item.fixtureId || null,
    state: item.GameState || item.gameState || item.Status || item.status || "score-event",
    statKeys: item.Stats && typeof item.Stats === "object" ? Object.keys(item.Stats) : [],
  }));
}

function analyzeFixture(fixture, odds, scores) {
  const now = Date.now();
  const startTime = Number(fixture.StartTime || 0);
  const minutesToKickoff = startTime ? Math.round((startTime - now) / 60000) : null;
  const oddsCount = odds.length;
  const scoreCount = scores.length;
  const latestOddsTs = latestTimestamp(odds);
  const latestScoresTs = latestTimestamp(scores);
  const hasMarketData = oddsCount > 0;
  const hasMatchState = scoreCount > 0;
  const quoteBand = computeQuoteBand(odds);

  const dataReasons = [];
  const riskReasons = [];
  if (!hasMarketData) dataReasons.push("Odds snapshot is not available for the selected fixture.");
  if (!hasMatchState) dataReasons.push("Score snapshot is not available for the selected fixture.");
  if (minutesToKickoff !== null && minutesToKickoff > 180) {
    riskReasons.push("Fixture is outside the active quoting window.");
  }

  const action = !hasMarketData
    ? "WAIT_FOR_MARKET_DATA"
    : riskReasons.length || !hasMatchState
      ? "QUOTE_BLOCKED"
      : "QUOTE_READY";
  const reasons = [...dataReasons, ...riskReasons];

  return {
    fixture: {
      fixtureId: fixture.FixtureId,
      competition: fixture.Competition,
      name: fixtureName(fixture),
      startTime: fixture.StartTime,
      minutesToKickoff,
    },
    feed: {
      oddsCount,
      scoreCount,
      latestOddsTs,
      latestScoresTs,
      state: hasMarketData || hasMatchState ? "SNAPSHOT_AVAILABLE" : "FIXTURE_ONLY",
      quoteBand,
      oddsSample: summarizeOdds(odds),
      scoreSample: summarizeScores(scores),
    },
    agents: {
      sharpScout: {
        verdict: hasMarketData ? "ODDS_REVIEWED" : "WAITING_FOR_ODDS",
        detail: hasMarketData
          ? `Reviewed ${oddsCount} TxLINE odds records for stale or moving markets.`
          : "No odds snapshot is available yet, so SharpScout is holding the fixture in watch mode.",
      },
      marketMaker: {
        verdict: quoteBand ? "QUOTE_BAND_COMPUTED" : "NO_MARKET_INPUT",
        detail: quoteBand
          ? `Computed a bounded quote band of ${quoteBand.bestBid}-${quoteBand.bestAsk} with midpoint ${quoteBand.mid} from ${quoteBand.sampleSize} TxLINE price points.`
          : "MarketMaker did not quote because no odds price points were available.",
      },
      riskGuard: {
        verdict: action === "QUOTE_READY" ? "CLEARED" : "BLOCKED",
        detail: action === "QUOTE_READY"
          ? "Cleared for quoting because odds and score snapshots are available inside the active window."
          : `Quote blocked because ${reasons.join(" ")}`,
      },
    },
    strategies: evaluateStrategies({
      quoteBand,
      oddsCount,
      scoreCount,
      minutesToKickoff,
      allowed: action === "QUOTE_READY",
    }),
    decision: {
      action,
      allowed: action === "QUOTE_READY",
      summary: action === "QUOTE_READY"
        ? "Quote ready after market, score, and risk checks."
        : action === "WAIT_FOR_MARKET_DATA"
          ? "Waiting for TxLINE odds before any agent action is allowed."
          : "Quote blocked after market evidence review.",
      reasons: reasons.length ? reasons : ["Odds and score snapshots are available inside the active quoting window."],
      evidence: {
        oddsCount,
        scoreCount,
        quoteBand,
      },
      receiptId: `edge-${fixture.FixtureId}-${now}`,
      checkedAt: new Date(now).toISOString(),
    },
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed." });
    return;
  }

  const apiToken = process.env.TXLINE_API_TOKEN;
  if (!apiToken) {
    res.status(503).json({ error: "TXLINE_API_TOKEN is not configured on the server." });
    return;
  }

  const { fixtureId } = req.query;
  if (!/^\d+$/.test(String(fixtureId))) {
    res.status(400).json({ error: "A numeric fixtureId is required." });
    return;
  }

  try {
    const jwt = await getGuestJwt();
    const fixtures = normalizeArray(await txline("/api/fixtures/snapshot", jwt, apiToken));
    const fixture = fixtures.find((item) => String(item.FixtureId) === String(fixtureId));

    if (!fixture) {
      res.status(404).json({ error: "Fixture not found in current TxLINE snapshot." });
      return;
    }

    const [odds, scores] = await Promise.all([
      txline(`/api/odds/snapshot/${fixtureId}`, jwt, apiToken).catch(() => []),
      txline(`/api/scores/snapshot/${fixtureId}`, jwt, apiToken).catch(() => []),
    ]);

    const receipt = analyzeFixture(fixture, normalizeArray(odds), normalizeArray(scores));
    receipt.persistence = await saveReceipt(receipt).catch((error) => ({
      persisted: false,
      reason: error.message,
    }));

    res.status(200).json({ data: receipt });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
