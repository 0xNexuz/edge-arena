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
  if (riskCopy) riskCopy.textContent = "Trading simulation cannot run without verified feed data.";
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
  document.querySelectorAll(".match-option").forEach((item) => item.classList.remove("active"));
  button?.classList.add("active");

  const label = fixtureLabel(fixture);
  if (activeMatch) activeMatch.textContent = `${label} | fixture ${fixture.FixtureId}`;
  if (feedTitle) feedTitle.textContent = "TxLINE fixture selected";
  if (feedCopy) {
    feedCopy.textContent = `${fixture.Competition} | ${formatDate(fixture.StartTime)} | fixtureId ${fixture.FixtureId}`;
  }
  if (agentTitle) agentTitle.textContent = "Checking market state";
  if (agentCopy) agentCopy.textContent = "Fetching odds and score snapshots through the backend proxy.";
  if (riskTitle) riskTitle.textContent = "RiskGuard pending";
  if (riskCopy) riskCopy.textContent = "Waiting for snapshot availability.";

  const [odds, scores] = await Promise.all([
    apiGet(`/api/txline/snapshot?type=odds&fixtureId=${fixture.FixtureId}`).catch(() => []),
    apiGet(`/api/txline/snapshot?type=scores&fixtureId=${fixture.FixtureId}`).catch(() => []),
  ]);

  const oddsCount = Array.isArray(odds) ? odds.length : 0;
  const scoreCount = Array.isArray(scores) ? scores.length : 0;

  if (agentTitle) agentTitle.textContent = oddsCount ? "Odds snapshot received" : "No odds snapshot yet";
  if (agentCopy) {
    agentCopy.textContent = oddsCount
      ? `${oddsCount} odds records available for agent analysis.`
      : "TxLINE returned this fixture, but no odds snapshot is available yet.";
  }
  if (riskTitle) riskTitle.textContent = scoreCount ? "Scores snapshot received" : "No scores snapshot yet";
  if (riskCopy) {
    riskCopy.textContent = scoreCount
      ? `${scoreCount} score records available for match-state checks.`
      : "RiskGuard blocks action until odds or score data is present.";
  }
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

loadFixtures();
