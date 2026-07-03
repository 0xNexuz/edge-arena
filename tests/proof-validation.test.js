const test = require("node:test");
const assert = require("node:assert/strict");
const { isByteArray32, validateProofPayload } = require("../api/_lib/proof-validation");

const hash = Array.from({ length: 32 }, (_, index) => index);

test("byte-array validator accepts only 32 byte values", () => {
  assert.equal(isByteArray32(hash), true);
  assert.equal(isByteArray32(hash.slice(0, 31)), false);
  assert.equal(isByteArray32([...hash.slice(0, 31), 300]), false);
});

test("proof payload validator accepts complete fixture proof shape", () => {
  const result = validateProofPayload("fixture", {
    snapshot: { FixtureId: 1 },
    summary: { updateSubTreeRoot: hash },
    subTreeProof: [],
    mainTreeProof: [{ hash, isRightSibling: true }],
  });

  assert.equal(result.payloadComplete, true);
  assert.equal(result.rootValid, true);
  assert.equal(result.merklePathShapeValid, true);
  assert.equal(result.onChainRootComparison, "not_performed");
});

test("proof payload validator rejects malformed proof nodes", () => {
  const result = validateProofPayload("odds", {
    odds: { FixtureId: 1 },
    summary: { oddsSubTreeRoot: hash },
    subTreeProof: [{ hash: [1, 2, 3], isRightSibling: true }],
    mainTreeProof: [],
  });

  assert.equal(result.payloadComplete, true);
  assert.equal(result.rootValid, true);
  assert.equal(result.merklePathShapeValid, false);
});
