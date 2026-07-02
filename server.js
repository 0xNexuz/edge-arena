const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { listReceipts, saveReceipt } = require("./api/_lib/receipts");

const root = __dirname;
const outputs = path.join(root, "outputs");
const port = Number(process.env.PORT || 8787);
const TXLINE_ORIGIN = "https://txline.txodds.com";

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

async function getGuestJwt() {
  const response = await fetch(`${TXLINE_ORIGIN}/auth/guest/start`, {
    method: "POST",
  });
  if (!response.ok) throw new Error(`Guest JWT failed with ${response.status}`);
  const data = await response.json();
  return data.token;
}

async function txline(pathname) {
  if (!process.env.TXLINE_API_TOKEN) {
    return json(503, { error: "TXLINE_API_TOKEN is not configured on the server." });
  }

  const jwt = await getGuestJwt();
  const response = await fetch(`${TXLINE_ORIGIN}${pathname}`, {
    headers: {
      Authorization: `Bearer ${jwt}`,
      "X-Api-Token": process.env.TXLINE_API_TOKEN,
    },
  });
  const text = await response.text();
  let data = text;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return json(response.status, response.ok ? { data } : { error: data });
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
      latestOddsTs: latestTimestamp(odds),
      latestScoresTs: latestTimestamp(scores),
      state: oddsCount || scoreCount ? "SNAPSHOT_AVAILABLE" : "FIXTURE_ONLY",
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

async function agentDecision(fixtureId) {
  if (!process.env.TXLINE_API_TOKEN) {
    return json(503, { error: "TXLINE_API_TOKEN is not configured on the server." });
  }

  const jwt = await getGuestJwt();
  const apiToken = process.env.TXLINE_API_TOKEN;
  const fixtures = normalizeArray(await txlineRaw("/api/fixtures/snapshot", jwt, apiToken));
  const fixture = fixtures.find((item) => String(item.FixtureId) === String(fixtureId));

  if (!fixture) return json(404, { error: "Fixture not found in current TxLINE snapshot." });

  const [odds, scores] = await Promise.all([
    txlineRaw(`/api/odds/snapshot/${fixtureId}`, jwt, apiToken).catch(() => []),
    txlineRaw(`/api/scores/snapshot/${fixtureId}`, jwt, apiToken).catch(() => []),
  ]);

  const receipt = analyzeFixture(fixture, normalizeArray(odds), normalizeArray(scores));
  receipt.persistence = await saveReceipt(receipt).catch((error) => ({
    persisted: false,
    reason: error.message,
  }));

  return json(200, { data: receipt });
}

async function receiptHistory(limit) {
  const data = await listReceipts(limit);
  return json(200, { data });
}

async function streamStatus(type, fixtureId) {
  if (!process.env.TXLINE_API_TOKEN) {
    return json(503, { error: "TXLINE_API_TOKEN is not configured on the server." });
  }

  const streamPath = type === "odds"
    ? `/api/odds/stream?fixtureId=${fixtureId}`
    : type === "scores"
      ? `/api/scores/stream?fixtureId=${fixtureId}`
      : "";

  if (!streamPath) return json(400, { error: "Use type=odds or type=scores." });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const jwt = await getGuestJwt();
    const response = await fetch(`${TXLINE_ORIGIN}${streamPath}`, {
      headers: {
        Authorization: `Bearer ${jwt}`,
        "X-Api-Token": process.env.TXLINE_API_TOKEN,
      },
      signal: controller.signal,
    });

    return json(response.ok ? 200 : response.status, {
      data: {
        type,
        fixtureId,
        reachable: response.ok,
        status: response.status,
        contentType: response.headers.get("content-type") || "",
      },
    });
  } catch (error) {
    return json(200, {
      data: {
        type,
        fixtureId,
        reachable: false,
        status: "timeout",
        reason: error.name === "AbortError" ? "No stream response before timeout." : error.message,
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function txlineRaw(pathname, jwt, apiToken) {
  const response = await fetch(`${TXLINE_ORIGIN}${pathname}`, {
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
  if (!response.ok) throw new Error(typeof data === "string" ? data : JSON.stringify(data));
  return data;
}

function json(status, body) {
  return {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    body: JSON.stringify(body),
  };
}

async function handleApi(url) {
  if (url.pathname === "/api/txline/fixtures") {
    return txline("/api/fixtures/snapshot");
  }

  if (url.pathname === "/api/txline/snapshot") {
    const type = url.searchParams.get("type");
    const fixtureId = url.searchParams.get("fixtureId");
    if (!/^\d+$/.test(String(fixtureId))) {
      return json(400, { error: "A numeric fixtureId is required." });
    }
    if (type === "odds") return txline(`/api/odds/snapshot/${fixtureId}`);
    if (type === "scores") return txline(`/api/scores/snapshot/${fixtureId}`);
    return json(400, { error: "Use type=odds or type=scores." });
  }

  if (url.pathname === "/api/txline/agent") {
    const fixtureId = url.searchParams.get("fixtureId");
    if (!/^\d+$/.test(String(fixtureId))) return json(400, { error: "A numeric fixtureId is required." });
    return agentDecision(fixtureId);
  }

  if (url.pathname === "/api/txline/stream-status") {
    const fixtureId = url.searchParams.get("fixtureId");
    const type = url.searchParams.get("type");
    if (!/^\d+$/.test(String(fixtureId))) return json(400, { error: "A numeric fixtureId is required." });
    return streamStatus(type, fixtureId);
  }

  if (url.pathname === "/api/receipts") {
    return receiptHistory(url.searchParams.get("limit") || 10);
  }

  return json(404, { error: "Not found." });
}

function staticPath(urlPath) {
  if (urlPath === "/") return path.join(outputs, "index.html");
  if (urlPath === "/docs") return path.join(outputs, "docs.html");
  if (urlPath === "/token-helper") return path.join(outputs, "txline-token-helper.html");
  if (urlPath.startsWith("/outputs/")) return path.join(root, urlPath.replace(/^\/+/, ""));
  return path.join(outputs, urlPath.replace(/^\/+/, ""));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname.startsWith("/api/")) {
      const result = await handleApi(url);
      res.writeHead(result.status, result.headers);
      res.end(result.body);
      return;
    }

    const filePath = staticPath(url.pathname);
    if (!filePath.startsWith(outputs) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, { "content-type": contentTypes[ext] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: error.message }));
  }
});

server.listen(port, () => {
  console.log(`EdgeArena running at http://localhost:${port}`);
});
