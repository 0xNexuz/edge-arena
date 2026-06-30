const TXLINE_ORIGIN = "https://txline.txodds.com";

function snapshotPath(type, fixtureId) {
  if (!/^\d+$/.test(String(fixtureId))) return "";
  if (type === "odds") return `/api/odds/snapshot/${fixtureId}`;
  if (type === "scores") return `/api/scores/snapshot/${fixtureId}`;
  return "";
}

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

  const { type, fixtureId } = req.query;
  const path = snapshotPath(type, fixtureId);

  if (!path) {
    res.status(400).json({ error: "Use type=odds|scores and a numeric fixtureId." });
    return;
  }

  try {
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
      res.status(response.status).json({ error: data || "TxLINE request failed." });
      return;
    }

    res.status(200).json({ data });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
