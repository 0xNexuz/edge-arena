const TXLINE_ORIGIN = "https://txline.txodds.com";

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
    bookmaker: item.Bookmaker || item.bookmaker || "unknown",
    market: item.SuperOddsType || item.superOddsType || item.MarketPeriod || item.marketPeriod || "market",
    priceNames: item.PriceNames || item.priceNames || [],
    prices: item.Prices || item.prices || [],
    inRunning: Boolean(item.InRunning ?? item.inRunning),
    ts: item.Ts || item.ts || null,
  }));
}

function summarizeScores(scores) {
  return scores.slice(0, 3).map((item) => ({
    period: item.Period || item.period || item.PeriodName || item.periodName || "match",
    ts: item.Ts || item.ts || null,
    fixtureId: item.FixtureId || item.fixtureId || null,
    state: item.GameState || item.gameState || item.Status || item.status || "score-event",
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

  const riskReasons = [];
  if (!hasMarketData) riskReasons.push("No odds snapshot available for selected fixture.");
  if (!hasMatchState) riskReasons.push("No score snapshot available for selected fixture.");
  if (minutesToKickoff !== null && minutesToKickoff > 180) {
    riskReasons.push("Fixture is more than three hours from kickoff.");
  }

  const action = riskReasons.length ? "WAIT_FOR_DATA" : "QUOTE_READY";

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
      oddsSample: summarizeOdds(odds),
      scoreSample: summarizeScores(scores),
    },
    agents: {
      sharpScout: {
        verdict: hasMarketData ? "SCANNED_ODDS" : "WAITING_FOR_ODDS",
        detail: hasMarketData
          ? `Scanned ${oddsCount} odds records for stale or moving markets.`
          : "No odds records to scan yet; watching fixture coverage.",
      },
      marketMaker: {
        verdict: hasMarketData ? "QUOTE_MODEL_READY" : "NO_QUOTE",
        detail: hasMarketData
          ? "MarketMaker can compute bounded quote bands from available odds."
          : "MarketMaker refuses to quote without odds snapshots.",
      },
      riskGuard: {
        verdict: riskReasons.length ? "BLOCKED" : "ALLOWED",
        detail: riskReasons.length
          ? `Blocked: ${riskReasons.join(" ")}`
          : "Allowed: market and score snapshots are available.",
      },
    },
    decision: {
      action,
      allowed: action === "QUOTE_READY",
      reasons: riskReasons.length ? riskReasons : ["Required snapshots are available."],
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

    res.status(200).json({
      data: analyzeFixture(fixture, normalizeArray(odds), normalizeArray(scores)),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
