const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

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
