const TXLINE_ORIGIN = "https://txline.txodds.com";
const { validateProofPayload } = require("../_lib/proof-validation");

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

async function txline(path, apiToken) {
  const jwt = await getGuestJwt();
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

function proofPath(query) {
  const type = String(query.type || "");

  if (type === "fixture") {
    if (!/^\d+$/.test(String(query.fixtureId))) return "";
    const params = new URLSearchParams({ fixtureId: String(query.fixtureId) });
    if (/^\d+$/.test(String(query.timestamp))) params.set("timestamp", String(query.timestamp));
    return `/api/fixtures/validation?${params}`;
  }

  if (type === "odds") {
    if (!query.messageId || !/^\d+$/.test(String(query.ts))) return "";
    const params = new URLSearchParams({
      messageId: String(query.messageId),
      ts: String(query.ts),
    });
    return `/api/odds/validation?${params}`;
  }

  if (type === "score") {
    if (
      !/^\d+$/.test(String(query.fixtureId)) ||
      !/^\d+$/.test(String(query.seq)) ||
      !/^\d+$/.test(String(query.statKey))
    ) {
      return "";
    }
    const params = new URLSearchParams({
      fixtureId: String(query.fixtureId),
      seq: String(query.seq),
      statKey: String(query.statKey),
    });
    if (/^\d+$/.test(String(query.statKey2))) params.set("statKey2", String(query.statKey2));
    return `/api/scores/stat-validation?${params}`;
  }

  return "";
}

function proofSummary(type, proof) {
  if (!proof || typeof proof !== "object") return {};

  return {
    type,
    fixtureId: proof.summary?.fixtureId || proof.snapshot?.FixtureId || proof.odds?.FixtureId || null,
    root:
      proof.summary?.updateSubTreeRoot ||
      proof.summary?.oddsSubTreeRoot ||
      proof.summary?.eventStatsSubTreeRoot ||
      proof.eventStatRoot ||
      null,
    subTreeProofNodes: Array.isArray(proof.subTreeProof) ? proof.subTreeProof.length : null,
    mainTreeProofNodes: Array.isArray(proof.mainTreeProof) ? proof.mainTreeProof.length : null,
    statProofNodes: Array.isArray(proof.statProof) ? proof.statProof.length : null,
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

  const path = proofPath(req.query);
  if (!path) {
    res.status(400).json({ error: "Invalid proof request." });
    return;
  }

  try {
    const proof = await txline(path, apiToken);
    const validation = validateProofPayload(req.query.type, proof);
    res.status(200).json({
      data: {
        available: true,
        endpoint: path,
        summary: proofSummary(req.query.type, proof),
        validation,
        proof,
      },
    });
  } catch (error) {
    res.status(200).json({
      data: {
        available: false,
        endpoint: path,
        reason: error.message,
      },
    });
  }
};
