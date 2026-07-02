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

function streamPath(type, fixtureId) {
  if (!/^\d+$/.test(String(fixtureId))) return "";
  if (type === "odds") return `/api/odds/stream?fixtureId=${fixtureId}`;
  if (type === "scores") return `/api/scores/stream?fixtureId=${fixtureId}`;
  return "";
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
  const path = streamPath(type, fixtureId);

  if (!path) {
    res.status(400).json({ error: "Use type=odds|scores and a numeric fixtureId." });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const jwt = await getGuestJwt();
    const response = await fetch(`${TXLINE_ORIGIN}${path}`, {
      headers: {
        Authorization: `Bearer ${jwt}`,
        "X-Api-Token": apiToken,
      },
      signal: controller.signal,
    });

    res.status(response.ok ? 200 : response.status).json({
      data: {
        type,
        fixtureId,
        reachable: response.ok,
        status: response.status,
        contentType: response.headers.get("content-type") || "",
      },
    });
  } catch (error) {
    res.status(200).json({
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
};
