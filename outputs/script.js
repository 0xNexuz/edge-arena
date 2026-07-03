const txlineMode = document.querySelector("#txline-mode");
const txlineStatus = document.querySelector("#txline-status");
const txlineLog = document.querySelector("#txline-log");
const txlineProof = document.querySelector("#txline-proof");
const matchPicker = document.querySelector(".match-picker");
const activeMatch = document.querySelector("#active-match");
const feedTitle = document.querySelector("#feed-title");
const feedCopy = document.querySelector("#feed-copy");
const agentTitle = document.querySelector("#agent-title");
const agentCopy = document.querySelector("#agent-copy");
const riskTitle = document.querySelector("#risk-title");
const riskCopy = document.querySelector("#risk-copy");
const simpleAgentTitle = document.querySelector("#simple-agent-title");
const simpleAgentCopy = document.querySelector("#simple-agent-copy");
const simpleData = document.querySelector("#simple-data");
const simplePrice = document.querySelector("#simple-price");
const simpleProof = document.querySelector("#simple-proof");
const strategyStatus = document.querySelector("#strategy-status");
const strategyList = document.querySelector("#strategy-list");
const heroFixtureLabel = document.querySelector("#hero-fixture-label");
const heroAgentState = document.querySelector("#hero-agent-state");
const heroReceipt = document.querySelector("#hero-receipt");
const heroReason = document.querySelector("#hero-reason");
const heroFixtureCount = document.querySelector("#hero-fixture-count");
const heroRisk = document.querySelector("#hero-risk");
const heroAction = document.querySelector("#hero-action");
const proofFixtures = document.querySelector("#proof-fixtures");
const proofAction = document.querySelector("#proof-action");
const proofReceipt = document.querySelector("#proof-receipt");
const receiptIdEl = document.querySelector("#receipt-id");
const receiptEvidence = document.querySelector("#receipt-evidence");
const receiptAgents = document.querySelector("#receipt-agents");
const receiptDecision = document.querySelector("#receipt-decision");
const receiptHistoryStatus = document.querySelector("#receipt-history-status");
const receiptHistoryList = document.querySelector("#receipt-history-list");
const streamStatus = document.querySelector("#stream-status");
const oddsStreamCount = document.querySelector("#odds-stream-count");
const oddsStreamCopy = document.querySelector("#odds-stream-copy");
const scoresStreamCount = document.querySelector("#scores-stream-count");
const scoresStreamCopy = document.querySelector("#scores-stream-copy");
const validationStatus = document.querySelector("#validation-status");
const fixtureProofTitle = document.querySelector("#fixture-proof-title");
const fixtureProofCopy = document.querySelector("#fixture-proof-copy");
const oddsProofTitle = document.querySelector("#odds-proof-title");
const oddsProofCopy = document.querySelector("#odds-proof-copy");
const scoreProofTitle = document.querySelector("#score-proof-title");
const scoreProofCopy = document.querySelector("#score-proof-copy");

let activeFixture = null;
let activeButton = null;
let agentRefreshTimer = null;
let streamSources = { odds: null, scores: null };
let streamCounts = { odds: 0, scores: 0 };

function setTxlineStatus(status, log, isLive = false) {
  if (txlineStatus) txlineStatus.textContent = status;
  if (txlineLog) txlineLog.textContent = log;
  if (txlineMode) {
    txlineMode.textContent = isLive ? "TxLINE live" : "Connecting";
    txlineMode.classList.toggle("live", isLive);
  }
}

function formatDate(ms) {
  if (!ms) return "Start time unavailable";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

function fixtureLabel(fixture) {
  return `${fixture.Participant1} vs ${fixture.Participant2}`;
}

function agentDetail(value) {
  if (!value) return "Unavailable";
  if (typeof value === "string") return value;
  return `${verdictLabel(value.verdict)} - ${value.detail}`;
}

function verdictLabel(verdict) {
  const labels = {
    ODDS_REVIEWED: "Odds reviewed",
    WAITING_FOR_ODDS: "Waiting for odds",
    QUOTE_BAND_COMPUTED: "Quote band computed",
    NO_MARKET_INPUT: "Market input missing",
    CLEARED: "Cleared",
    BLOCKED: "Blocked",
    ALLOWED: "Cleared",
  };
  return labels[verdict] || String(verdict || "Unavailable").replaceAll("_", " ").toLowerCase();
}

function actionLabel(action) {
  const labels = {
    QUOTE_READY: "Quote ready",
    QUOTE_BLOCKED: "Quote blocked",
    WAIT_FOR_MARKET_DATA: "Waiting for market data",
  };
  return labels[action] || String(action || "Unknown").replaceAll("_", " ").toLowerCase();
}

function quoteBandText(quoteBand) {
  if (!quoteBand) return "No quote band was computed because TxLINE did not return odds price points.";
  return `Quote band ${quoteBand.bestBid}-${quoteBand.bestAsk}, midpoint ${quoteBand.mid}, spread ${quoteBand.spread}, from ${quoteBand.sampleSize} TxLINE price points.`;
}

function simpleDecision(receipt) {
  const oddsCount = receipt.feed?.oddsCount || 0;
  const scoreCount = receipt.feed?.scoreCount || 0;
  const quoteBand = receipt.feed?.quoteBand || receipt.decision?.evidence?.quoteBand;
  const action = receipt.decision?.action;

  if (action === "QUOTE_READY") {
    return {
      title: "The agent can act",
      copy: "Real market data and match-state data are available, so EdgeArena has enough evidence to let the agent quote.",
      data: "Ready",
      price: quoteBand ? `${quoteBand.bestBid}-${quoteBand.bestAsk}` : "Ready",
    };
  }

  if (!oddsCount) {
    return {
      title: "The agent should wait",
      copy: "TxLINE covers this match, but no market prices are available yet. EdgeArena blocks the agent instead of letting it guess.",
      data: scoreCount ? "Partial" : "Missing",
      price: "No price yet",
    };
  }

  return {
    title: "The agent found prices, but cannot act yet",
    copy: "The agent can estimate a price range, but RiskGuard is still blocking action because a required condition is missing.",
    data: scoreCount ? "Ready" : "Partial",
    price: quoteBand ? `${quoteBand.bestBid}-${quoteBand.bestAsk}` : "No range",
  };
}

function updateSimpleSummary(receipt) {
  const summary = simpleDecision(receipt);
  if (simpleAgentTitle) simpleAgentTitle.textContent = summary.title;
  if (simpleAgentCopy) simpleAgentCopy.textContent = summary.copy;
  if (simpleData) simpleData.textContent = summary.data;
  if (simplePrice) simplePrice.textContent = summary.price;
}

function setSimpleProof(status) {
  if (simpleProof) simpleProof.textContent = status;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function marketEvidence(receipt) {
  const oddsSample = receipt.feed?.oddsSample || [];
  const scoreSample = receipt.feed?.scoreSample || [];
  const odds = oddsSample[0]
    ? `Sample odds: ${oddsSample[0].bookmaker}, ${oddsSample[0].market}, prices ${JSON.stringify(oddsSample[0].prices)}.`
    : "No odds sample returned.";
  const scores = scoreSample[0]
    ? `Sample score event: ${scoreSample[0].state}, period ${scoreSample[0].period}.`
    : "No score sample returned.";
  const quoteBand = quoteBandText(receipt.feed?.quoteBand || receipt.decision?.evidence?.quoteBand);

  return `Odds records: ${receipt.feed.oddsCount}. Score records: ${receipt.feed.scoreCount}. ${quoteBand} ${odds} ${scores}`;
}

function proofLine(result) {
  if (!result?.available) return result?.reason || "Proof is not available for the current evidence.";
  const summary = result.summary || {};
  const checked = result.validation?.merklePathShapeValid ? "Local proof structure checked. " : "";
  const chain = result.validation?.onChainRootComparison === "not_performed" ? "Solana root comparison not run in-browser. " : "";
  const root = summary.root ? `Root ${summary.root}. ` : "";
  const subTree = Number.isFinite(summary.subTreeProofNodes) ? `${summary.subTreeProofNodes} subtree nodes. ` : "";
  const mainTree = Number.isFinite(summary.mainTreeProofNodes) ? `${summary.mainTreeProofNodes} main-tree nodes. ` : "";
  const stat = Number.isFinite(summary.statProofNodes) ? `${summary.statProofNodes} stat nodes. ` : "";
  return `${checked}${chain}${root}${subTree}${mainTree}${stat}`.trim() || "Proof returned by TxLINE.";
}

function renderStrategies(strategies) {
  if (!strategyStatus || !strategyList) return;
  const list = Array.isArray(strategies) ? strategies : [];

  if (!list.length) {
    strategyStatus.textContent = "No strategy scores returned for this match.";
    return;
  }

  strategyStatus.textContent = "Strategies are ranked by data quality, price range, timing, and RiskGuard status.";
  strategyList.innerHTML = list.map((strategy) => `
    <li>
      <strong>${escapeHtml(strategy.name)}</strong>
      <span>${escapeHtml(strategy.score)}/100 - ${escapeHtml(strategy.action)}</span>
      <small>${escapeHtml(strategy.risk)} risk. ${escapeHtml(strategy.style)}</small>
    </li>
  `).join("");
}

function closeStreams() {
  Object.values(streamSources).forEach((source) => source?.close());
  streamSources = { odds: null, scores: null };
  streamCounts = { odds: 0, scores: 0 };
}

function updateStreamCard(type, title, copy) {
  if (type === "odds") {
    if (oddsStreamCount) oddsStreamCount.textContent = title;
    if (oddsStreamCopy) oddsStreamCopy.textContent = copy;
  }
  if (type === "scores") {
    if (scoresStreamCount) scoresStreamCount.textContent = title;
    if (scoresStreamCopy) scoresStreamCopy.textContent = copy;
  }
}

function startStream(type, fixtureId) {
  if (!window.EventSource) {
    updateStreamCard(type, "Unavailable", "This browser does not support EventSource.");
    return;
  }

  streamSources[type]?.close();
  streamCounts[type] = 0;
  updateStreamCard(type, "Connecting", "Opening authenticated backend SSE proxy.");

  const source = new EventSource(`/api/txline/stream?type=${type}&fixtureId=${fixtureId}`);
  streamSources[type] = source;

  source.addEventListener("open", () => {
    updateStreamCard(type, "Connected", `Backend proxy is listening for ${type} updates on this fixture.`);
    if (streamStatus) streamStatus.textContent = "Live streams connected through backend proxy";
  });

  source.addEventListener("message", (event) => {
    streamCounts[type] += 1;
    let payload = event.data;
    try {
      payload = JSON.parse(event.data);
    } catch {
      payload = { payload: event.data };
    }
    const sample = payload?.payload?.MessageId || payload?.payload?.Seq || payload?.upstreamEvent || "stream update";
    updateStreamCard(type, `${streamCounts[type]} event${streamCounts[type] === 1 ? "" : "s"}`, `Latest ${type} event: ${sample}.`);
  });

  source.addEventListener("close", () => {
    updateStreamCard(type, `${streamCounts[type]} event${streamCounts[type] === 1 ? "" : "s"}`, "Stream window ended; browser will reconnect if the tab stays open.");
  });

  source.onerror = () => {
    updateStreamCard(type, `${streamCounts[type]} event${streamCounts[type] === 1 ? "" : "s"}`, "SSE proxy is reconnecting or waiting for TxLINE updates.");
  };
}

function startStreams(fixtureId) {
  closeStreams();
  if (streamStatus) streamStatus.textContent = `Opening streams for fixture ${fixtureId}`;
  startStream("odds", fixtureId);
  startStream("scores", fixtureId);
}

function proofCard(kind, title, copy) {
  const titleEl = kind === "fixture" ? fixtureProofTitle : kind === "odds" ? oddsProofTitle : scoreProofTitle;
  const copyEl = kind === "fixture" ? fixtureProofCopy : kind === "odds" ? oddsProofCopy : scoreProofCopy;
  if (titleEl) titleEl.textContent = title;
  if (copyEl) copyEl.textContent = copy;
}

async function runProofChecks(receipt) {
  if (validationStatus) validationStatus.textContent = "Requesting TxLINE Merkle proofs through the backend.";
  setSimpleProof("Checking");
  proofCard("fixture", "Checking", "Fetching fixture batch proof.");
  proofCard("odds", "Checking", "Looking for an odds message ID in the receipt evidence.");
  proofCard("score", "Checking", "Looking for score stat evidence.");

  const fixtureId = receipt.fixture?.fixtureId;
  const fixtureProof = await apiGet(`/api/txline/proof?type=fixture&fixtureId=${fixtureId}`).catch((error) => ({
    available: false,
    reason: error.message,
  }));
  proofCard("fixture", fixtureProof.available ? "Proof returned" : "Unavailable", proofLine(fixtureProof));
  setSimpleProof(fixtureProof.available ? "Verified" : "Unavailable");

  const oddsSample = (receipt.feed?.oddsSample || []).find((item) => item.messageId && item.ts);
  if (oddsSample) {
    const params = new URLSearchParams({
      type: "odds",
      messageId: oddsSample.messageId,
      ts: String(oddsSample.ts),
    });
    const oddsProof = await apiGet(`/api/txline/proof?${params}`).catch((error) => ({
      available: false,
      reason: error.message,
    }));
    proofCard("odds", oddsProof.available ? "Proof returned" : "Unavailable", proofLine(oddsProof));
  } else {
    proofCard("odds", "No odds message", "TxLINE did not return an odds message ID for this selected fixture yet.");
  }

  const scoreSample = (receipt.feed?.scoreSample || []).find((item) => item.seq && item.statKeys?.length);
  if (scoreSample) {
    const params = new URLSearchParams({
      type: "score",
      fixtureId: String(scoreSample.fixtureId || fixtureId),
      seq: String(scoreSample.seq),
      statKey: String(scoreSample.statKeys[0]),
    });
    const scoreProof = await apiGet(`/api/txline/proof?${params}`).catch((error) => ({
      available: false,
      reason: error.message,
    }));
    proofCard("score", scoreProof.available ? "Proof returned" : "Unavailable", proofLine(scoreProof));
  } else {
    proofCard("score", "No score stat", "The current score snapshot has no stat key to validate yet.");
  }

  if (validationStatus) validationStatus.textContent = "Merkle proof checks completed for the selected fixture evidence.";
}

function renderReceiptHistory(payload) {
  if (!receiptHistoryStatus || !receiptHistoryList) return;

  if (!payload?.configured) {
    receiptHistoryStatus.textContent = "Receipt database is not configured yet.";
    receiptHistoryList.innerHTML = "";
    return;
  }

  const receipts = Array.isArray(payload.receipts) ? payload.receipts : [];
  if (!receipts.length) {
    receiptHistoryStatus.textContent = "Database connected. No receipts have been persisted yet.";
    receiptHistoryList.innerHTML = "";
    return;
  }

  receiptHistoryStatus.textContent = `${receipts.length} latest backend receipts persisted.`;
  receiptHistoryList.innerHTML = receipts.map((item) => {
    const quoteBand = item.quote_band
      ? `${item.quote_band.bestBid}-${item.quote_band.bestAsk}`
      : "No quote band";
    const checkedAt = item.checked_at ? formatDate(Date.parse(item.checked_at)) : "Time unavailable";

    return `
      <li>
        <strong>${escapeHtml(item.fixture_name)}</strong>
        <span>${escapeHtml(actionLabel(item.action))}</span>
        <small>Odds ${escapeHtml(item.odds_count)} | Scores ${escapeHtml(item.score_count)} | ${escapeHtml(quoteBand)} | ${escapeHtml(checkedAt)}</small>
      </li>
    `;
  }).join("");
}

async function loadReceiptHistory() {
  try {
    const payload = await apiGet("/api/receipts?limit=6");
    renderReceiptHistory(payload);
  } catch (error) {
    if (receiptHistoryStatus) receiptHistoryStatus.textContent = `Receipt history unavailable: ${error.message}`;
    if (receiptHistoryList) receiptHistoryList.innerHTML = "";
  }
}

async function apiGet(path) {
  const response = await fetch(path);
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || `${path} failed with ${response.status}`);
  }

  return payload.data;
}

function renderFixtureError(message) {
  if (matchPicker) {
    matchPicker.innerHTML = `<span class="match-loading">${message}</span>`;
  }
  if (activeMatch) activeMatch.textContent = "TxLINE fixtures unavailable";
  if (feedTitle) feedTitle.textContent = "Backend configuration needed";
  if (feedCopy) feedCopy.textContent = message;
  if (agentTitle) agentTitle.textContent = "Agents paused";
  if (agentCopy) agentCopy.textContent = "No fixture data was returned to the arena.";
  if (riskTitle) riskTitle.textContent = "RiskGuard blocked";
  if (riskCopy) riskCopy.textContent = "Agent action cannot run without verified feed data.";
  if (heroAgentState) heroAgentState.textContent = "Blocked";
  if (heroReason) heroReason.textContent = message;
}

function renderFixtures(fixtures) {
  if (!matchPicker) return;

  matchPicker.innerHTML = "";
  fixtures.slice(0, 10).forEach((fixture, index) => {
    const button = document.createElement("button");
    button.className = `match-option${index === 0 ? " active" : ""}`;
    button.type = "button";
    button.dataset.fixtureId = fixture.FixtureId;
    const odds = fixture._edge?.oddsCount || 0;
    const scores = fixture._edge?.scoreCount || 0;
    button.textContent = odds || scores ? `${fixtureLabel(fixture)} · odds ${odds} · scores ${scores}` : fixtureLabel(fixture);
    button.addEventListener("click", () => selectFixture(fixture, button));
    matchPicker.append(button);
  });

  if (fixtures[0]) {
    selectFixture(fixtures[0], matchPicker.querySelector(".match-option"));
  }
}

async function rankFixtures(fixtures) {
  const candidates = fixtures.slice(0, 16);
  const ranked = await Promise.all(candidates.map(async (fixture) => {
    const [odds, scores] = await Promise.all([
      apiGet(`/api/txline/snapshot?type=odds&fixtureId=${fixture.FixtureId}`).catch(() => []),
      apiGet(`/api/txline/snapshot?type=scores&fixtureId=${fixture.FixtureId}`).catch(() => []),
    ]);
    return {
      ...fixture,
      _edge: {
        oddsCount: Array.isArray(odds) ? odds.length : 0,
        scoreCount: Array.isArray(scores) ? scores.length : 0,
        proofReady: Array.isArray(odds) && odds.some((item) => item.MessageId && item.Ts),
      },
    };
  }));

  ranked.sort((a, b) => {
    const aScore = (a._edge.proofReady ? 100 : 0) + (a._edge.oddsCount * 4) + (a._edge.scoreCount * 2);
    const bScore = (b._edge.proofReady ? 100 : 0) + (b._edge.oddsCount * 4) + (b._edge.scoreCount * 2);
    return bScore - aScore;
  });

  const rankedIds = new Set(ranked.map((fixture) => fixture.FixtureId));
  return [...ranked, ...fixtures.slice(16).filter((fixture) => !rankedIds.has(fixture.FixtureId))];
}

async function selectFixture(fixture, button) {
  activeFixture = fixture;
  activeButton = button;
  document.querySelectorAll(".match-option").forEach((item) => item.classList.remove("active"));
  button?.classList.add("active");

  const label = fixtureLabel(fixture);
  if (activeMatch) activeMatch.textContent = `${label} | fixture ${fixture.FixtureId}`;
  if (feedTitle) feedTitle.textContent = "TxLINE fixture selected";
  if (feedCopy) {
    feedCopy.textContent = `${fixture.Competition} | ${formatDate(fixture.StartTime)} | fixtureId ${fixture.FixtureId}`;
  }
  if (agentTitle) agentTitle.textContent = "Checking market state";
  if (agentCopy) agentCopy.textContent = "Running SharpScout, MarketMaker, and RiskGuard on the backend.";
  if (riskTitle) riskTitle.textContent = "RiskGuard pending";
  if (riskCopy) riskCopy.textContent = "Waiting for the decision receipt.";
  if (strategyStatus) strategyStatus.textContent = "Ranking strategies for this match.";
  if (simpleAgentTitle) simpleAgentTitle.textContent = "Checking this match";
  if (simpleAgentCopy) simpleAgentCopy.textContent = "EdgeArena is checking whether the agent has enough real data to make a safe decision.";
  if (simpleData) simpleData.textContent = "Checking";
  if (simplePrice) simplePrice.textContent = "Checking";
  setSimpleProof("Checking");
  startStreams(fixture.FixtureId);

  await runAgent(fixture);

  clearInterval(agentRefreshTimer);
  agentRefreshTimer = setInterval(() => {
    if (activeFixture) runAgent(activeFixture, { silent: true });
  }, 30000);
}

async function runAgent(fixture, options = {}) {
  if (!options.silent) {
    if (agentTitle) agentTitle.textContent = "Checking market state";
    if (agentCopy) agentCopy.textContent = "Running SharpScout, MarketMaker, and RiskGuard on the backend.";
    if (riskTitle) riskTitle.textContent = "RiskGuard pending";
    if (riskCopy) riskCopy.textContent = "Waiting for the decision receipt.";
    if (heroAgentState) heroAgentState.textContent = "Running agents";
    if (heroReceipt) heroReceipt.textContent = "Requesting receipt";
    if (heroReason) heroReason.textContent = "Backend agent endpoint is evaluating the selected fixture.";
  }

  let receipt;
  try {
    receipt = await apiGet(`/api/txline/agent?fixtureId=${fixture.FixtureId}`);
  } catch (error) {
    if (agentTitle) agentTitle.textContent = "Agent run failed";
    if (agentCopy) agentCopy.textContent = error.message;
    if (riskTitle) riskTitle.textContent = "RiskGuard blocked";
    if (riskCopy) riskCopy.textContent = "No agent action is allowed without a backend decision receipt.";
    if (heroAgentState) heroAgentState.textContent = "Blocked";
    if (heroReceipt) heroReceipt.textContent = "No receipt";
    if (heroReason) heroReason.textContent = error.message;
    return;
  }
  const oddsCount = receipt.feed?.oddsCount || 0;
  const scoreCount = receipt.feed?.scoreCount || 0;
  const action = receipt.decision?.action || "UNKNOWN";
  const actionText = actionLabel(action);

  if (feedTitle) feedTitle.textContent = `${receipt.feed?.state || "FIXTURE"} feed`;
  if (feedCopy) {
    feedCopy.textContent = `${receipt.fixture.competition} | odds ${oddsCount} | scores ${scoreCount} | receipt ${receipt.decision.receiptId}`;
  }
  if (agentTitle) agentTitle.textContent = action === "QUOTE_READY" ? "Quote-ready agents" : actionText;
  if (agentCopy) {
    agentCopy.textContent = `${agentDetail(receipt.agents.sharpScout)} ${agentDetail(receipt.agents.marketMaker)}`;
  }
  if (riskTitle) riskTitle.textContent = receipt.decision.allowed ? "RiskGuard allowed" : "RiskGuard blocked";
  if (riskCopy) {
    riskCopy.textContent = `${agentDetail(receipt.agents.riskGuard)} Decision: ${actionText}.`;
  }

  if (receiptIdEl) receiptIdEl.textContent = receipt.decision.receiptId;
  if (receiptEvidence) receiptEvidence.textContent = marketEvidence(receipt);
  if (receiptAgents) {
    receiptAgents.textContent = [
      `SharpScout: ${agentDetail(receipt.agents.sharpScout)}`,
      `MarketMaker: ${agentDetail(receipt.agents.marketMaker)}`,
      `RiskGuard: ${agentDetail(receipt.agents.riskGuard)}`,
    ].join(" ");
  }
  if (receiptDecision) {
    receiptDecision.textContent = `${actionText}. Allowed: ${receipt.decision.allowed ? "yes" : "no"}. Reasons: ${receipt.decision.reasons.join(" ")}`;
  }

  if (heroFixtureLabel) heroFixtureLabel.textContent = receipt.fixture.name;
  if (heroAgentState) heroAgentState.textContent = actionText;
  if (heroReceipt) heroReceipt.textContent = receipt.decision.receiptId;
  if (heroReason) heroReason.textContent = receipt.decision.reasons.join(" ");
  if (heroRisk) heroRisk.textContent = receipt.decision.allowed ? "Allowed" : "Blocked";
  if (heroAction) heroAction.textContent = actionText;
  if (proofAction) proofAction.textContent = actionText;
  if (proofReceipt) proofReceipt.textContent = "yes";
  updateSimpleSummary(receipt);
  renderStrategies(receipt.strategies);

  const [oddsStream, scoresStream] = await Promise.all([
    apiGet(`/api/txline/stream-status?type=odds&fixtureId=${fixture.FixtureId}`).catch((error) => ({ reachable: false, reason: error.message })),
    apiGet(`/api/txline/stream-status?type=scores&fixtureId=${fixture.FixtureId}`).catch((error) => ({ reachable: false, reason: error.message })),
  ]);

  if (txlineLog) {
    const oddsState = oddsStream.reachable ? `odds stream ${oddsStream.status}` : `odds stream ${oddsStream.status || "blocked"}`;
    const scoresState = scoresStream.reachable ? `scores stream ${scoresStream.status}` : `scores stream ${scoresStream.status || "blocked"}`;
    txlineLog.textContent = `Backend receipt refreshed. ${oddsState}; ${scoresState}.`;
  }

  runProofChecks(receipt);
  loadReceiptHistory();
}

async function loadFixtures() {
  setTxlineStatus("Loading TxLINE fixtures", "Requesting covered fixtures from the EdgeArena backend.", false);

  try {
    const fixtures = await apiGet("/api/txline/fixtures");

    if (!Array.isArray(fixtures) || !fixtures.length) {
      setTxlineStatus("No fixtures returned", "TxLINE responded successfully, but no covered fixtures were returned.", true);
      renderFixtureError("No TxLINE fixtures are currently available.");
      return;
    }

    setTxlineStatus("Ranking strongest demo matches", "Checking the first covered fixtures for odds and score evidence.", true);
    const rankedFixtures = await rankFixtures(fixtures);
    renderFixtures(rankedFixtures);
    if (heroFixtureCount) heroFixtureCount.textContent = String(fixtures.length);
    if (proofFixtures) proofFixtures.textContent = String(fixtures.length);
    setTxlineStatus(
      "TxLINE fixtures connected",
      `${fixtures.length} fixtures loaded. Best demo candidates are shown first.`,
      true
    );

    if (txlineProof) {
      txlineProof.textContent = `${fixtures.length} fixture records loaded from TxLINE. First ranked fixture: ${fixtureLabel(rankedFixtures[0])}, fixtureId ${rankedFixtures[0].FixtureId}.`;
    }
  } catch (error) {
    setTxlineStatus("Backend not connected", error.message, false);
    renderFixtureError(error.message);
  }
}

loadReceiptHistory();
loadFixtures();
