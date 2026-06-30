const TXLINE_ORIGIN = "https://txline.txodds.com";

async function txline(path) {
  const apiToken = process.env.TXLINE_API_TOKEN;

  if (!apiToken) {
    return {
      status: 503,
      body: {
        error: "TXLINE_API_TOKEN is not configured on the server.",
      },
    };
  }

  const authResponse = await fetch(`${TXLINE_ORIGIN}/auth/guest/start`, {
    method: "POST",
  });

  if (!authResponse.ok) {
    return {
      status: authResponse.status,
      body: {
        error: "TxLINE guest JWT request failed.",
      },
    };
  }

  const auth = await authResponse.json();
  const dataResponse = await fetch(`${TXLINE_ORIGIN}${path}`, {
    headers: {
      Authorization: `Bearer ${auth.token}`,
      "X-Api-Token": apiToken,
    },
  });

  const text = await dataResponse.text();
  let data = text;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  return {
    status: dataResponse.status,
    body: dataResponse.ok ? { data } : { error: data || "TxLINE request failed." },
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed." });
    return;
  }

  try {
    const result = await txline("/api/fixtures/snapshot");
    res.status(result.status).json(result.body);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
