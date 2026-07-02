const { neon } = require("@neondatabase/serverless");

let sqlClient = null;
let tableReady = false;

function getSql() {
  if (!process.env.DATABASE_URL) return null;
  if (!sqlClient) sqlClient = neon(process.env.DATABASE_URL);
  return sqlClient;
}

async function ensureTable(sql) {
  if (tableReady) return;

  await sql`
    CREATE TABLE IF NOT EXISTS edgearena_receipts (
      receipt_id TEXT PRIMARY KEY,
      fixture_id TEXT NOT NULL,
      fixture_name TEXT NOT NULL,
      competition TEXT,
      action TEXT NOT NULL,
      allowed BOOLEAN NOT NULL,
      odds_count INTEGER NOT NULL DEFAULT 0,
      score_count INTEGER NOT NULL DEFAULT 0,
      quote_band JSONB,
      reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
      receipt_json JSONB NOT NULL,
      checked_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS edgearena_receipts_created_at_idx
    ON edgearena_receipts (created_at DESC)
  `;

  tableReady = true;
}

async function saveReceipt(receipt) {
  const sql = getSql();
  if (!sql) return { persisted: false, reason: "DATABASE_URL is not configured." };

  await ensureTable(sql);

  const fixtureId = String(receipt.fixture?.fixtureId || "");
  const fixtureName = receipt.fixture?.name || "Unknown fixture";
  const competition = receipt.fixture?.competition || null;
  const decision = receipt.decision || {};
  const evidence = decision.evidence || {};
  const quoteBand = evidence.quoteBand || receipt.feed?.quoteBand || null;
  const reasons = Array.isArray(decision.reasons) ? decision.reasons : [];
  const checkedAt = decision.checkedAt || new Date().toISOString();

  await sql`
    INSERT INTO edgearena_receipts (
      receipt_id,
      fixture_id,
      fixture_name,
      competition,
      action,
      allowed,
      odds_count,
      score_count,
      quote_band,
      reasons,
      receipt_json,
      checked_at
    )
    VALUES (
      ${decision.receiptId},
      ${fixtureId},
      ${fixtureName},
      ${competition},
      ${decision.action || "UNKNOWN"},
      ${Boolean(decision.allowed)},
      ${Number(evidence.oddsCount ?? receipt.feed?.oddsCount ?? 0)},
      ${Number(evidence.scoreCount ?? receipt.feed?.scoreCount ?? 0)},
      ${JSON.stringify(quoteBand)}::jsonb,
      ${JSON.stringify(reasons)}::jsonb,
      ${JSON.stringify(receipt)}::jsonb,
      ${checkedAt}
    )
    ON CONFLICT (receipt_id) DO UPDATE SET
      action = EXCLUDED.action,
      allowed = EXCLUDED.allowed,
      odds_count = EXCLUDED.odds_count,
      score_count = EXCLUDED.score_count,
      quote_band = EXCLUDED.quote_band,
      reasons = EXCLUDED.reasons,
      receipt_json = EXCLUDED.receipt_json,
      checked_at = EXCLUDED.checked_at
  `;

  return { persisted: true };
}

async function listReceipts(limit = 10) {
  const sql = getSql();
  if (!sql) return { configured: false, receipts: [] };

  await ensureTable(sql);

  const rows = await sql`
    SELECT
      receipt_id,
      fixture_id,
      fixture_name,
      competition,
      action,
      allowed,
      odds_count,
      score_count,
      quote_band,
      reasons,
      checked_at,
      created_at
    FROM edgearena_receipts
    ORDER BY created_at DESC
    LIMIT ${Math.min(Math.max(Number(limit) || 10, 1), 50)}
  `;

  return { configured: true, receipts: rows };
}

module.exports = {
  listReceipts,
  saveReceipt,
};
