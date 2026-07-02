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

let activeFixture = null;
let activeButton = null;
let agentRefreshTimer = null;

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
    button.textContent = fixtureLabel(fixture);
    button.addEventListener("click", () => selectFixture(fixture, button));
    matchPicker.append(button);
  });

  if (fixtures[0]) {
    selectFixture(fixtures[0], matchPicker.querySelector(".match-option"));
  }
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

  const [oddsStream, scoresStream] = await Promise.all([
    apiGet(`/api/txline/stream-status?type=odds&fixtureId=${fixture.FixtureId}`).catch((error) => ({ reachable: false, reason: error.message })),
    apiGet(`/api/txline/stream-status?type=scores&fixtureId=${fixture.FixtureId}`).catch((error) => ({ reachable: false, reason: error.message })),
  ]);

  if (txlineLog) {
    const oddsState = oddsStream.reachable ? `odds stream ${oddsStream.status}` : `odds stream ${oddsStream.status || "blocked"}`;
    const scoresState = scoresStream.reachable ? `scores stream ${scoresStream.status}` : `scores stream ${scoresStream.status || "blocked"}`;
    txlineLog.textContent = `Backend receipt refreshed. ${oddsState}; ${scoresState}.`;
  }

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

    renderFixtures(fixtures);
    if (heroFixtureCount) heroFixtureCount.textContent = String(fixtures.length);
    if (proofFixtures) proofFixtures.textContent = String(fixtures.length);
    setTxlineStatus(
      "TxLINE fixtures connected",
      `${fixtures.length} fixtures loaded through the backend proxy.`,
      true
    );

    if (txlineProof) {
      txlineProof.textContent = `${fixtures.length} fixture records loaded from TxLINE. First fixture: ${fixtureLabel(fixtures[0])}, fixtureId ${fixtures[0].FixtureId}.`;
    }
  } catch (error) {
    setTxlineStatus("Backend not connected", error.message, false);
    renderFixtureError(error.message);
  }
}

loadReceiptHistory();
loadFixtures();
