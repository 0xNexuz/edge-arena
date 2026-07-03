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

function streamPath(type) {
  if (type === "odds") return "/api/odds/stream";
  if (type === "scores") return "/api/scores/stream";
  return "";
}

function parseSseBlock(block) {
  const message = { data: "" };

  block.split(/\r?\n/).forEach((rawLine) => {
    if (!rawLine || rawLine.startsWith(":")) return;
    const separatorIndex = rawLine.indexOf(":");
    const field = separatorIndex === -1 ? rawLine : rawLine.slice(0, separatorIndex);
    const value = separatorIndex === -1 ? "" : rawLine.slice(separatorIndex + 1).replace(/^ /, "");

    if (field === "data") message.data += `${value}\n`;
    if (field === "event") message.event = value;
    if (field === "id") message.id = value;
    if (field === "retry") message.retry = Number(value);
  });

  message.data = message.data.replace(/\n$/, "");
  return message.data || message.event || message.id ? message : null;
}

function hasFixtureId(value, fixtureId) {
  if (!fixtureId) return true;
  if (value === null || value === undefined) return false;
  if (String(value) === String(fixtureId)) return true;
  if (Array.isArray(value)) return value.some((item) => hasFixtureId(item, fixtureId));
  if (typeof value === "object") {
    return Object.entries(value).some(([key, item]) => {
      if (key.toLowerCase() === "fixtureid" && String(item) === String(fixtureId)) return true;
      return hasFixtureId(item, fixtureId);
    });
  }
  return false;
}

function writeEvent(res, event, data) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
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
  const path = streamPath(type);
  if (!path) {
    res.status(400).json({ error: "Use type=odds|scores." });
    return;
  }

  const controller = new AbortController();
  req.on("close", () => controller.abort());

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const heartbeat = setInterval(() => {
    res.write(`: edgearena heartbeat ${Date.now()}\n\n`);
  }, 15000);
  const maxDuration = setTimeout(() => {
    writeEvent(res, "close", { reason: "Reconnecting stream proxy.", type, fixtureId: fixtureId || null });
    controller.abort();
  }, 55000);

  try {
    const jwt = await getGuestJwt();
    const response = await fetch(`${TXLINE_ORIGIN}${path}`, {
      headers: {
        Authorization: `Bearer ${jwt}`,
        "X-Api-Token": apiToken,
        Accept: "text/event-stream",
        "Cache-Control": "no-cache",
      },
      signal: controller.signal,
    });

    if (!response.ok || !response.body) {
      writeEvent(res, "error", { status: response.status, type, fixtureId: fixtureId || null });
      return;
    }

    writeEvent(res, "open", { status: response.status, type, fixtureId: fixtureId || null });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      let separator = buffer.match(/\r?\n\r?\n/);

      while (separator?.index !== undefined) {
        const block = buffer.slice(0, separator.index);
        buffer = buffer.slice(separator.index + separator[0].length);
        const message = parseSseBlock(block);

        if (message) {
          let parsed = message.data;
          try {
            parsed = JSON.parse(message.data);
          } catch {
            parsed = message.data;
          }

          if (hasFixtureId(parsed, fixtureId)) {
            writeEvent(res, "message", {
              id: message.id || null,
              upstreamEvent: message.event || "message",
              type,
              fixtureId: fixtureId || null,
              payload: parsed,
            });
          }
        }

        separator = buffer.match(/\r?\n\r?\n/);
      }
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      writeEvent(res, "error", { type, fixtureId: fixtureId || null, reason: error.message });
    }
  } finally {
    clearInterval(heartbeat);
    clearTimeout(maxDuration);
    res.end();
  }
};
