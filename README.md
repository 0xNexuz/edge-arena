# EdgeArena Build Notes

EdgeArena is a responsive web app for an agent-vs-agent trading arena built around TxLINE sports data. The public landing page explains the product, shows the agent workflow, and loads real TxLINE fixtures through backend API routes.

## What Is Included

- `outputs/index.html` - main EdgeArena landing page and agent workspace.
- `outputs/styles.css` - full responsive styling.
- `outputs/script.js` - TxLINE fixture connector and agent interaction logic.
- `outputs/txline-token-helper.html` - local helper for activating a TxLINE API token.
- `outputs/txline-token-helper.js` - wallet/JWT/subscription/token activation helper logic.
- `outputs/favicon.ico` and `outputs/edgearena-logo.png` - EdgeArena branding.
- `api/_lib/receipts.js` - Neon/Postgres receipt persistence.
- Generated preview images used in the product preview section.

## Current Integration Status

The build now supports two modes:

- **Backend connected mode**: the browser calls `/api/txline/*`; the server attaches the TxLINE token and returns fixture/snapshot data.
- **Unavailable mode**: if `TXLINE_API_TOKEN` is not configured, the UI blocks trading states and explains the backend requirement.

The token is not hardcoded into the project and is no longer pasted into the main app. It belongs in the backend environment as:

```txt
TXLINE_API_TOKEN
DATABASE_URL
```

Do not commit or publish real TxLINE or database credentials. Configure them as environment variables on Vercel.

## TxLINE Endpoints Used

The main app uses:

```txt
POST https://txline.txodds.com/auth/guest/start
GET  /api/txline/fixtures
GET  /api/txline/snapshot?type=odds&fixtureId={fixtureId}
GET  /api/txline/snapshot?type=scores&fixtureId={fixtureId}
GET  /api/txline/agent?fixtureId={fixtureId}
GET  /api/txline/stream-status?type=odds|scores&fixtureId={fixtureId}
GET  /api/txline/stream?type=odds|scores&fixtureId={fixtureId}
GET  /api/txline/proof?type=fixture&fixtureId={fixtureId}
GET  /api/txline/proof?type=odds&messageId={messageId}&ts={ts}
GET  /api/txline/proof?type=score&fixtureId={fixtureId}&seq={seq}&statKey={statKey}
GET  /api/receipts?limit={limit}
```

Requests require:

```txt
Authorization: Bearer <guest JWT>
X-Api-Token: <activated TxLINE API token>
```

The backend then calls TxLINE with the required guest JWT and `X-Api-Token`. Odds/scores snapshots may return empty arrays for upcoming matches; the UI reports that honestly instead of inventing data.

The agent endpoint runs deterministic backend logic:

- `SharpScout` checks odds snapshot availability.
- `MarketMaker` computes a bounded quote band from live TxLINE odds price points when odds records are available.
- `RiskGuard` blocks action when odds, scores, or kickoff readiness are insufficient.
- The response includes a professional decision summary, reasons, evidence counts, quote-band data, and receipt ID.
- When `DATABASE_URL` is configured, every backend receipt is persisted and the UI shows the latest receipt history.
- `stream-status` checks whether TxLINE SSE endpoints are reachable without exposing credentials.
- `stream` proxies TxLINE odds/scores Server-Sent Events through the backend and filters events for the selected fixture.
- `proof` retrieves TxLINE Merkle validation payloads for fixtures, odds messages, and score stats when the selected evidence includes the required IDs.
- Proof responses include local payload checks for root shape and Merkle path node structure. Full Solana root comparison remains explicit when program simulation inputs are unavailable.

## Running Locally

From the project root:

```powershell
$env:TXLINE_API_TOKEN="your-token"
$env:DATABASE_URL="your-neon-postgres-url"
npm start
```

Open:

```txt
http://localhost:8787/index.html
```

Token helper:

```txt
http://localhost:8787/txline-token-helper.html
```

## Getting A TxLINE API Token

Open the helper page:

```txt
http://localhost:8787/txline-token-helper.html
```

Recommended flow:

1. Select `Mainnet`.
2. Choose service level `1` for World Cup + International Friendlies with 60-second delay.
3. Connect Phantom or Solflare.
4. Click `Get guest JWT`.
5. Click `Create free subscription tx`.
6. Approve the wallet transaction.
7. After `txSig` fills in, click `Sign and activate token`.
8. Approve the wallet message signature.
9. Copy the activated API token.
10. Add the token to the backend as `TXLINE_API_TOKEN`.

Notes:

- The free tier does not require TxL payment, but the wallet still needs a small amount of SOL for network fees and possible token-account rent.
- If the default public Solana RPC is blocked, paste a custom RPC in the helper page.
- Never share a seed phrase or private key. Only the activated API token is used by the app.

## Proof Points

The build demonstrates:

- Activated TxLINE API token flow via local helper.
- Guest JWT creation.
- TxLINE fixture snapshot retrieval.
- Real fixture IDs and covered match options loaded from TxLINE.
- Odds and scores snapshot checks per selected fixture.
- MarketMaker quote-band computation from actual odds price points when available.
- Persistent receipt history through Neon/Postgres when `DATABASE_URL` is configured.
- Backend-proxied live SSE status and EventSource streams for odds and scores.
- TxLINE Merkle proof retrieval plus local proof-payload integrity checks for fixture, odds, and score-stat evidence.
- Strategy leaderboard that ranks Cautious, Balanced, and Aggressive market-making approaches.
- Demo fixture ranking that prioritizes matches with odds, scores, and proof-ready odds messages.
- Clear live/backend state labeling.
- No false claim that empty odds/scores are live market movement.

## Known Limits

- The main page uses backend API routes for token and database handling.
- Long-running SSE connections are proxied through serverless functions and may reconnect periodically.
- Score-stat Merkle proof checks require a score event with a populated stat key; scheduled fixtures often have no stat key yet.
- Full on-chain program execution is not performed in the browser; the app retrieves and structurally validates Merkle proof payloads, then reports when Solana root comparison is not performed.
- The token helper may display a token during activation. Use it only locally.

## Production Next Steps

1. Add read-only Solana program simulation for proof payloads where TxLINE IDL/root-account coverage is available.
2. Add browser-level tests for SSE reconnects, proof unavailable states, database failures, and token failure states.
